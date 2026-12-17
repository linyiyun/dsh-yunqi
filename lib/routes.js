import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'

export const API_PREFIX = '/dsh-yunqi/api'
export const AUDIO_PREFIX = '/dsh-yunqi/audio'

const MAX_REQUEST_BYTES = 64 * 1024

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

function methodNotAllowed(res, allow) {
  res.statusCode = 405
  res.setHeader('allow', allow)
  res.end()
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_REQUEST_BYTES) throw Object.assign(new Error('请求体过大'), { code: 'TOO_LARGE' })
    chunks.push(chunk)
  }
  if (!chunks.length) return {}
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    throw Object.assign(new Error('请求体不是合法 JSON'), { code: 'BAD_JSON' })
  }
}

function payloadOf(library) {
  const tracks = []
  const sources = library.sources.map((source) => {
    for (const track of source.tracks) tracks.push(track)
    return { name: source.name, count: source.count, tracks: source.tracks }
  })
  return {
    ok: true,
    root: library.root,
    missing: library.missing === true,
    scannedAt: library.scannedAt,
    tookMs: library.tookMs,
    total: tracks.length,
    sources,
  }
}

/**
 * Resolve one audio request to a path inside the library root, or null when the
 * request names anything the scanner would not have indexed.
 */
function resolveAudio(root, pathname) {
  let tail = pathname.slice(AUDIO_PREFIX.length)
  if (!tail.startsWith('/')) return null
  tail = tail.slice(1)
  if (!tail) return null

  let segments
  try {
    segments = tail.split('/').map((part) => decodeURIComponent(part))
  } catch {
    return null
  }
  if (segments.length !== 2) return null
  const [source, file] = segments
  if (!source || !file) return null
  for (const part of segments) {
    if (part === '.' || part === '..') return null
    if (part.includes('/') || part.includes('\\')) return null
    if (part.includes('\0')) return null
  }
  if (source.startsWith('.') || file.startsWith('.')) return null

  const absolute = path.resolve(root, source, file)
  const rootResolved = path.resolve(root)
  if (absolute !== path.join(rootResolved, source, file)) return null
  return { absolute, source, file }
}

function parseRange(header, size) {
  if (typeof header !== 'string') return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return null
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return null

  let start
  let end
  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isFinite(suffix) || suffix <= 0) return null
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === '' ? size - 1 : Number(rawEnd)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  if (start > end || start >= size) return { unsatisfiable: true }
  return { start, end: Math.min(end, size - 1) }
}

async function serveAudio(req, res, runtime, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed(res, 'GET, HEAD')

  const target = resolveAudio(runtime.root, pathname)
  if (!target) {
    res.statusCode = 404
    res.end()
    return
  }

  const mime = runtime.mimeFor(target.file)
  if (!mime) {
    res.statusCode = 403
    res.end()
    return
  }

  let info
  try {
    info = await stat(target.absolute)
  } catch {
    res.statusCode = 404
    res.end()
    return
  }
  if (!info.isFile()) {
    res.statusCode = 404
    res.end()
    return
  }

  const size = info.size
  res.setHeader('content-type', mime)
  res.setHeader('accept-ranges', 'bytes')
  res.setHeader('cache-control', 'no-cache')

  const range = parseRange(req.headers.range, size)
  if (range?.unsatisfiable) {
    res.statusCode = 416
    res.setHeader('content-range', `bytes */${size}`)
    res.end()
    return
  }

  if (!range) {
    res.statusCode = 200
    res.setHeader('content-length', String(size))
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    createReadStream(target.absolute).on('error', () => res.destroy()).pipe(res)
    return
  }

  const length = range.end - range.start + 1
  res.statusCode = 206
  res.setHeader('content-range', `bytes ${range.start}-${range.end}/${size}`)
  res.setHeader('content-length', String(length))
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(target.absolute, { start: range.start, end: range.end })
    .on('error', () => res.destroy())
    .pipe(res)
}

export function registerPlayerRoutes(ctx, getRuntime, setRoot, resetRoot) {
  ctx.inject(['webServer'], (child) => {
    const guard = (handler) => async (req, res) => {
      try {
        const runtime = getRuntime()
        if (!runtime) {
          sendJson(res, 503, { ok: false, code: 'NOT_READY', message: '播放器尚未就绪' })
          return
        }
        await runtime.ready
        await handler(runtime, req, res)
      } catch (error) {
        const code = error?.code === 'TOO_LARGE' || error?.code === 'BAD_JSON' ? error.code : 'INTERNAL'
        sendJson(res, code === 'INTERNAL' ? 500 : 400, {
          ok: false,
          code,
          message: String(error?.message ?? error).slice(0, 300) || '未知错误',
        })
      }
    }

    const indexHandler = guard(async (runtime, req, res) => {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      const library = await runtime.ensureIndex()
      sendJson(res, 200, payloadOf(library))
    })

    const rescanHandler = guard(async (runtime, req, res) => {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      await readJsonBody(req)
      const library = await runtime.rescan()
      sendJson(res, 200, payloadOf(library))
    })

    const rootHandler = guard(async (runtime, req, res) => {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      const body = await readJsonBody(req)
      const next = typeof body.root === 'string' ? body.root.trim() : ''
      if (!next) {
        sendJson(res, 400, { ok: false, code: 'BAD_ROOT', message: '目录不能为空' })
        return
      }
      if (next.length > 4096 || next.includes('\0')) {
        sendJson(res, 400, { ok: false, code: 'BAD_ROOT', message: '目录路径无效' })
        return
      }
      if (typeof setRoot !== 'function') {
        sendJson(res, 503, { ok: false, code: 'NO_CONFIG', message: '当前配置不可修改' })
        return
      }
      const info = await stat(next).catch(() => null)
      if (!info?.isDirectory()) {
        sendJson(res, 400, { ok: false, code: 'NOT_DIRECTORY', message: '目录不存在或不是文件夹' })
        return
      }
      const library = await setRoot(next)
      sendJson(res, 200, payloadOf(library))
    })

    const resetRootHandler = guard(async (runtime, req, res) => {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      await readJsonBody(req)
      if (typeof resetRoot !== 'function') {
        sendJson(res, 503, { ok: false, code: 'NO_CONFIG', message: '当前配置不可修改' })
        return
      }
      const library = await resetRoot()
      sendJson(res, 200, payloadOf(library))
    })

    const audioHandler = guard(async (runtime, req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
      await serveAudio(req, res, runtime, pathname)
    })

    child.effect(
      () => child.webServer.register({ kind: 'exact', path: `${API_PREFIX}/index`, handler: indexHandler }),
      'dsh-yunqi: GET /api/index',
    )
    child.effect(
      () => child.webServer.register({ kind: 'exact', path: `${API_PREFIX}/rescan`, handler: rescanHandler }),
      'dsh-yunqi: POST /api/rescan',
    )
    child.effect(
      () => child.webServer.register({ kind: 'exact', path: `${API_PREFIX}/root`, handler: rootHandler }),
      'dsh-yunqi: POST /api/root',
    )
    child.effect(
      () => child.webServer.register({ kind: 'exact', path: `${API_PREFIX}/reset-root`, handler: resetRootHandler }),
      'dsh-yunqi: POST /api/reset-root',
    )
    // `<audio>` cannot attach a credential, so the byte route alone is anonymous.
    child.effect(
      () =>
        child.webServer.register({
          kind: 'prefix',
          path: AUDIO_PREFIX,
          handler: audioHandler,
          auth: 'anonymous',
        }),
      'dsh-yunqi: GET /audio',
    )
  })
}
