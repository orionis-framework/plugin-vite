import { randomUUID } from 'node:crypto'
import {
  closeSync, fstatSync, futimesSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { dirname } from 'node:path'
import { checkOutput } from './paths.js'

/** Match the exact marker before refreshing or removing a server's publication. */
function ownsMarker(path, content, refresh = false) {
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (!info?.isFile() || info.nlink !== 1 || info.size !== Buffer.byteLength(content)) return false
  let descriptor
  try {
    descriptor = openSync(path, refresh ? 'r+' : 'r')
    const current = fstatSync(descriptor)
    if (current.ino !== info.ino || current.dev !== info.dev || current.size !== info.size) return false
    if (readFileSync(descriptor, 'utf8') !== content) return false
    if (refresh) {
      const now = new Date()
      futimesSync(descriptor, now, now)
    }
    return true
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  } finally {
    if (descriptor !== undefined) closeSync(descriptor)
  }
}

/** Publish a complete private file in one rename on its destination filesystem. */
export function publishFile(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = path + '.' + randomUUID() + '.tmp'
  writeFileSync(temporary, content, { flag: 'wx', mode: 0o600 })
  try {
    renameSync(temporary, path)
  } catch (error) {
    unlinkSync(temporary)
    throw error
  }
  return temporary
}

/** Publish the framework's JSON marker and refresh it until Vite stops. */
function publishMarker(path, baseUrl, entries) {
  const content = JSON.stringify({ schema: 1, instance: randomUUID(), baseUrl, entries }) + '\n'
  if (Buffer.byteLength(content) > 64 * 1024) throw new Error('Orionis hot file exceeds 64 KiB')
  const temporary = publishFile(path, content)
  const timer = setInterval(() => ownsMarker(path, content, true), 5_000)
  timer.unref()
  return () => {
    clearInterval(timer)
    // A competing server may replace the marker before the rename.
    // Restore its file only if the destination is still empty.
    try {
      if (!ownsMarker(path, content)) return
      renameSync(path, temporary)
    } catch (error) {
      if (error.code === 'ENOENT') return
      throw error
    }
    try {
      if (!ownsMarker(temporary, content)) {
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

/**
 * Advertise the listening server and release its marker on close or exit.
 *
 * @param {import('node:http').Server} http Vite's HTTP server.
 * @param {string} path Private marker location.
 * @param {string[]} entries Browser entry paths relative to the Vite project.
 * @param {(address: import('node:net').AddressInfo) => string | undefined} baseUrlFor
 *   Resolve an approved browser URL or skip automatic discovery.
 * @param {string} root Absolute Orionis application directory.
 */
export function registerMarker(http, path, entries, baseUrlFor, root) {
  checkOutput(root, path, true)
  http.once('listening', () => {
    const address = http.address()
    if (!address || typeof address === 'string') return
    const baseUrl = baseUrlFor(address)
    if (!baseUrl) return
    let release
    try {
      checkOutput(root, path, true)
      release = publishMarker(path, baseUrl, entries)
    } catch (error) {
      // Vite listens for HTTP errors during startup. Reject listen() instead
      // of throwing an uncaught exception from the listening event.
      http.emit('error', error)
      return
    }
    const close = () => {
      process.off('exit', close)
      release()
    }
    http.once('close', close)
    process.once('exit', close)
  })
}
