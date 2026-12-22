import { randomUUID } from 'node:crypto'
import {
  closeSync, futimesSync, linkSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { dirname } from 'node:path'

/** Normalize an asset path and reject absolute paths, traversal and URL delimiters. */
export function relativePath(value) {
  if (typeof value !== 'string' || !value || /[?#:\0]/.test(value)) {
    throw new Error('Expected a relative Orionis asset path')
  }
  const path = value.replaceAll('\\', '/').replace(/^\.\//, '')
  if (path.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Expected an asset path inside its configured directory')
  }
  return path
}

/**
 * Publish a server marker atomically and optionally refresh its modification time.
 *
 * @param {string} path Destination within the application's storage directory.
 * @param {string} content Serialized marker owned by this server.
 * @param {{heartbeat?: boolean}} [options] Enable periodic updates for the Python provider.
 * @returns {() => void} Stop updates and remove the marker if it still belongs to this server.
 */
export function publishMarker(path, content, { heartbeat = false } = {}) {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = path + '.' + randomUUID() + '.tmp'
  writeFileSync(temporary, content, { flag: 'wx', mode: 0o600 })
  try {
    renameSync(temporary, path)
  } catch (error) {
    unlinkSync(temporary)
    throw error
  }
  function ifOwner(action) {
    let descriptor
    try {
      descriptor = openSync(path, 'r+')
      if (readFileSync(descriptor, 'utf8') === content) action(descriptor)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    } finally {
      if (descriptor !== undefined) closeSync(descriptor)
    }
  }
  const timer = heartbeat && setInterval(() => ifOwner(descriptor => {
    const now = new Date()
    futimesSync(descriptor, now, now)
  }), 5_000)
  if (timer) timer.unref()
  return () => {
    clearInterval(timer)
    // A competing server may replace the marker before the rename.
    // Restore its file only if the destination is still empty.
    try {
      if (readFileSync(path, 'utf8') !== content) return
      renameSync(path, temporary)
    } catch (error) {
      if (error.code === 'ENOENT') return
      throw error
    }
    try {
      if (readFileSync(temporary, 'utf8') !== content) {
        try {
          linkSync(temporary, path)
        } catch (error) {
          if (error.code !== 'EEXIST') throw error
        }
      }
    } finally {
      unlinkSync(temporary)
    }
  }
}
