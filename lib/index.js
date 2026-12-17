import os from 'node:os'
import path from 'node:path'

import { mimeFor, scanLibrary, signatureOf } from './library.js'
import { registerPlayerRoutes } from './routes.js'

export const name = 'dsh-yunqi'

const DEFAULT_CONFIG = {
  /** Absolute library root; every first-level subdirectory is one 音源. */
  root:
    process.platform === 'win32'
      ? 'D:\\DSHWorkspace\\ws03\\music'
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
  const root = path.resolve(String(config.root))

  let cached = null
  let scanning = null

  async function scan() {
    let library
    try {
      library = await scanLibrary(root)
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
      `dsh-yunqi: scanned ${root} (${library.sources.length} 音源, ${count} tracks${library.missing ? ', missing' : ''})`,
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
        const { signature } = await signatureOf(root)
        if (signature === cached.signature) return cached
      } catch {
        return cached
      }
      return rescan()
    }
    try {
      const { signature } = await signatureOf(root)
      if (signature === cached.signature) return cached
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      return rescan()
    }
    return rescan()
  }

  const runtime = {
    root,
    mimeFor,
    ensureIndex,
    rescan,
    ready: Promise.resolve(),
  }

  void rescan().catch((error) => {
    logger?.warn?.(`dsh-yunqi: initial scan failed: ${error?.message ?? error}`)
  })

  registerPlayerRoutes(ctx, () => runtime)
}
