import os from 'node:os'
import path from 'node:path'

import { mimeFor, scanLibrary, signatureOf } from './library.js'
import { registerPlayerRoutes } from './routes.js'

export const name = 'dsh-yunqi'

const DEFAULT_CONFIG = {
  /** Absolute library root; every first-level subdirectory is one 音源. */
  root:
    process.platform === 'win32'
      ? path.join(os.homedir(), 'Music')
      : path.join(os.homedir(), 'Music', 'dsh-mp3'),
}

function readConfig(rawConfig) {
  const config = { ...DEFAULT_CONFIG }
  if (rawConfig && typeof rawConfig === 'object') {
    for (const [key, value] of Object.entries(rawConfig)) {
      if (value === undefined || value === null) continue
      config[key] = value
    }
  }
  return config
}

export async function apply(ctx, rawConfig) {
  const logger = ctx.logger
  const config = readConfig(rawConfig)
  let currentRoot = path.resolve(String(config.root))

  let cached = null
  let scanning = null

  async function scan() {
    let library
    try {
      library = await scanLibrary(currentRoot)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      library = {
        root,
        missing: true,
        scannedAt: Date.now(),
        tookMs: 0,
        signature: '',
        sources: [],
      }
    }
    cached = library
    const count = library.sources.reduce((total, source) => total + source.count, 0)
    logger?.info?.(
      `dsh-yunqi: scanned ${currentRoot} (${library.sources.length} 音源, ${count} tracks${library.missing ? ', missing' : ''})`,
    )
    return library
  }

  async function rescan() {
    if (!scanning) {
      scanning = scan().finally(() => {
        scanning = null
      })
    }
    return scanning
  }

  async function ensureIndex() {
    if (!cached) return rescan()
    if (cached.missing) {
      try {
        const { signature } = await signatureOf(currentRoot)
        if (signature === cached.signature) return cached
      } catch {
        return cached
      }
      return rescan()
    }
    try {
      const { signature } = await signatureOf(currentRoot)
      if (signature === cached.signature) return cached
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      return rescan()
    }
    return rescan()
  }

  const runtime = {
    root: currentRoot,
    mimeFor,
    ensureIndex,
    rescan,
    ready: Promise.resolve(),
  }

  async function setRoot(nextRoot) {
    const resolved = path.resolve(nextRoot)
    const entry = ctx.fiber?.entry
    const editor = ctx.get?.('configEditor')
    if (entry === undefined || editor === undefined) {
      throw Object.assign(new Error('当前配置不可修改'), { code: 'NO_CONFIG' })
    }
    let library
    try {
      library = await scanLibrary(resolved)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      library = {
        root: resolved,
        missing: true,
        scannedAt: Date.now(),
        tookMs: 0,
        signature: '',
        sources: [],
      }
    }
    await editor.edit(entry, (current) => ({ ...current, root: resolved }))
    currentRoot = resolved
    runtime.root = resolved
    cached = library
    scanning = null
    return library
  }

  async function resetDefaultRoot() {
    return setRoot(DEFAULT_CONFIG.root)
  }

  void rescan().catch((error) => {
    logger?.warn?.(`dsh-yunqi: initial scan failed: ${error?.message ?? error}`)
  })

  registerPlayerRoutes(ctx, () => runtime, setRoot, resetDefaultRoot)
}
