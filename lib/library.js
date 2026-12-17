import { open, readdir, stat } from 'node:fs/promises'
import path from 'node:path'

export const AUDIO_MIME = new Map([
  ['.mp3', 'audio/mpeg'],
  ['.m4a', 'audio/mp4'],
  ['.wav', 'audio/wav'],
  ['.flac', 'audio/flac'],
  ['.ogg', 'audio/ogg'],
])

const DURATION_PREFIX_BYTES = 512 * 1024

const MPEG_BITRATES = {
  '1-1': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '1-2': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  '1-3': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2-1': [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  '2-2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
}

const MPEG_RATES = {
  1: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  25: [11025, 12000, 8000],
}

export function mimeFor(fileName) {
  return AUDIO_MIME.get(path.extname(String(fileName)).toLowerCase())
}

function compareNames(a, b) {
  return a.localeCompare(b, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' })
}

function id3v2Size(buffer) {
  if (buffer.length < 10) return 0
  if (buffer[0] !== 0x49 || buffer[1] !== 0x44 || buffer[2] !== 0x33) return 0
  const size =
    ((buffer[6] & 0x7f) << 21) | ((buffer[7] & 0x7f) << 14) | ((buffer[8] & 0x7f) << 7) | (buffer[9] & 0x7f)
  const footer = (buffer[5] & 0x10) !== 0 ? 10 : 0
  return Math.min(buffer.length, 10 + size + footer)
}

function mp3FrameAt(buffer, offset) {
  if (offset + 4 > buffer.length) return null
  if (buffer[offset] !== 0xff || (buffer[offset + 1] & 0xe0) !== 0xe0) return null
  const versionBits = (buffer[offset + 1] >> 3) & 0x03
  const layerBits = (buffer[offset + 1] >> 1) & 0x03
  const bitrateIndex = (buffer[offset + 2] >> 4) & 0x0f
  const rateIndex = (buffer[offset + 2] >> 2) & 0x03
  const padding = (buffer[offset + 2] >> 1) & 0x01
  if (versionBits === 1 || layerBits === 0 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null
  const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 25
  const layer = 4 - layerBits
  const tableKey = version === 1 ? `1-${layer}` : `2-${layer === 1 ? 1 : 2}`
  const bitrate = MPEG_BITRATES[tableKey][bitrateIndex] * 1000
  const sampleRate = MPEG_RATES[version][rateIndex]
  if (!bitrate || !sampleRate) return null
  const samples = layer === 1 ? 384 : layer === 2 ? 1152 : version === 1 ? 1152 : 576
  const frameBytes =
    layer === 1
      ? (Math.floor((12 * bitrate) / sampleRate) + padding) * 4
      : Math.floor((samples / 8 * bitrate) / sampleRate) + padding
  if (frameBytes < 8) return null
  return { frameBytes, sampleRate, samples, bitrate }
}

function xingFrames(buffer, start, end) {
  for (let cursor = start; cursor + 12 <= end; cursor += 1) {
    const tag = buffer.toString('latin1', cursor, cursor + 4)
    if (tag !== 'Xing' && tag !== 'Info') continue
    const flags = buffer.readUInt32BE(cursor + 4)
    if ((flags & 0x0001) === 0) return null
    const frames = buffer.readUInt32BE(cursor + 8)
    return frames > 0 ? frames : null
  }
  return null
}

/**
 * Chromium reports Infinity for a CBR MP3 without a Xing/Info header, so the
 * host measures each file. Frames are walked inside a prefix window; a uniform
 * bitrate then extrapolates from the real file size instead of the window.
 */
function mp3Duration(buffer, size) {
  let offset = id3v2Size(buffer)
  while (offset + 4 <= buffer.length && !mp3FrameAt(buffer, offset)) offset += 1
  const first = mp3FrameAt(buffer, offset)
  if (!first) return null

  let cursor = offset
  let frames = 0
  let seconds = 0
  let uniform = true
  while (cursor + 4 <= buffer.length) {
    const frame = mp3FrameAt(buffer, cursor)
    if (!frame) {
      if (frames === 0) {
        cursor += 1
        continue
      }
      break
    }
    if (frame.bitrate !== first.bitrate || frame.sampleRate !== first.sampleRate) uniform = false
    seconds += frame.samples / frame.sampleRate
    cursor += frame.frameBytes
    frames += 1
  }
  if (frames === 0) return null

  const tagged = xingFrames(buffer, offset, Math.min(buffer.length, offset + first.frameBytes * 2))
  if (tagged) return (tagged * first.samples) / first.sampleRate

  const audioBytes = Math.max(0, size - offset)
  if (uniform && first.bitrate > 0) return (audioBytes * 8) / first.bitrate
  return (seconds * audioBytes) / (cursor - offset)
}

function wavDuration(buffer) {
  if (buffer.length < 12) return null
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') return null
  let byteRate = 0
  let dataSize = 0
  let cursor = 12
  while (cursor + 8 <= buffer.length) {
    const id = buffer.toString('ascii', cursor, cursor + 4)
    const chunkSize = buffer.readUInt32LE(cursor + 4)
    if (id === 'fmt ' && cursor + 16 <= buffer.length) byteRate = buffer.readUInt32LE(cursor + 16)
    if (id === 'data') {
      dataSize = chunkSize
      break
    }
    cursor += 8 + chunkSize + (chunkSize % 2)
  }
  if (!byteRate || !dataSize) return null
  return dataSize / byteRate
}

function flacDuration(buffer) {
  if (buffer.length < 26) return null
  if (buffer.toString('ascii', 0, 4) !== 'fLaC') return null
  const sampleRate = (buffer[18] << 12) | (buffer[19] << 4) | (buffer[20] >> 4)
  const totalSamples = ((buffer[21] & 0x0f) * 0x100000000) + buffer.readUInt32BE(22)
  if (!sampleRate || !totalSamples) return null
  return totalSamples / sampleRate
}

/**
 * Reads only a prefix, so a large recitation stays cheap to index; the MP3 path
 * extrapolates from the frame geometry it saw plus the real file size.
 */
async function durationOf(absolutePath, ext, size) {
  if (ext !== 'mp3' && ext !== 'wav' && ext !== 'flac') return null
  let handle
  try {
    handle = await open(absolutePath, 'r')
    const length = Math.min(size, DURATION_PREFIX_BYTES)
    const buffer = Buffer.allocUnsafe(length)
    const { bytesRead } = await handle.read(buffer, 0, length, 0)
    const head = bytesRead === length ? buffer : buffer.subarray(0, bytesRead)
    let seconds = null
    if (ext === 'mp3') seconds = mp3Duration(head, size)
    else if (ext === 'wav') seconds = wavDuration(head)
    else seconds = flacDuration(head)
    if (!Number.isFinite(seconds) || seconds <= 0) return null
    return Math.round(seconds * 1000) / 1000
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => {})
  }
}

async function listSourceNames(root) {
  const entries = await readdir(root, { withFileTypes: true })
  const names = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('.')) continue
    names.push(entry.name)
  }
  names.sort(compareNames)
  return names
}

/**
 * Cheap change detector: the root listing plus each source directory's mtime.
 * Adding, removing or renaming a file inside a source bumps that directory.
 */
export async function signatureOf(root) {
  const names = await listSourceNames(root)
  const parts = [root]
  for (const name of names) {
    const info = await stat(path.join(root, name))
    parts.push(`${name}:${info.mtimeMs}`)
  }
  return { names, signature: parts.join('|') }
}

export async function scanLibrary(root) {
  const startedAt = Date.now()
  const { names, signature } = await signatureOf(root)
  const sources = []

  for (const name of names) {
    const dir = path.join(root, name)
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }

    const tracks = []
    for (const entry of entries) {
      if (!entry.isFile()) continue
      if (entry.name.startsWith('.')) continue
      if (!mimeFor(entry.name)) continue
      let info
      try {
        info = await stat(path.join(dir, entry.name))
      } catch {
        continue
      }
      tracks.push({
        id: `${name}/${entry.name}`,
        file: entry.name,
        title: path.basename(entry.name, path.extname(entry.name)),
        source: name,
        ext: path.extname(entry.name).slice(1).toLowerCase(),
        size: info.size,
        mtime: info.mtimeMs,
        duration: await durationOf(path.join(dir, entry.name), path.extname(entry.name).slice(1).toLowerCase(), info.size),
      })
    }

    tracks.sort((a, b) => compareNames(a.title, b.title))
    sources.push({ name, count: tracks.length, tracks })
  }

  return {
    root,
    missing: false,
    scannedAt: Date.now(),
    tookMs: Date.now() - startedAt,
    signature,
    sources,
  }
}
