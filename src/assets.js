import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve } from 'node:path'
import picomatch from 'picomatch'
import { glob } from 'tinyglobby'
import { normalizePath } from 'vite'
import { checkOutput, publicAssetPath } from './paths.js'

/** Normalize include and exclude patterns relative to the project directory. */
function assetPatterns(input) {
  const patterns = Array.isArray(input) ? input : [input]
  return patterns.map(pattern => {
    if (typeof pattern !== 'string' || !pattern.length) {
      throw new TypeError('Each Orionis asset pattern must be a non-empty string')
    }
    const negative = /^!(?!\()/.test(pattern)
    const path = (negative ? pattern.slice(1) : pattern).replace(/^\.\//, '')
    if (!path || isAbsolute(path) || /^[a-z]:/i.test(path) || path.includes('\\') || path.split('/').includes('..')) {
      throw new Error('Orionis assets must use paths relative to the project with forward slashes: ' + pattern)
    }
    return negative ? '!' + path : path
  })
}

/** Collect matching assets in a stable order without following symbolic links. */
async function assetFiles(input, root) {
  const patterns = assetPatterns(input)
  if (!patterns.length) return []
  const files = await glob(patterns, {
    cwd: root, onlyFiles: true, expandDirectories: false, followSymbolicLinks: false,
    ignore: ['**/node_modules/**', '**/.git/**'],
  })
  return files.sort().map(file => {
    const source = resolve(root, publicAssetPath(normalizePath(file)))
    checkOutput(root, source, true)
    return normalizePath(source)
  })
}

/** Emit template assets under their project-relative manifest keys. */
export async function emitAssets(context, input, root) {
  for (const file of await assetFiles(input, root)) {
    context.addWatchFile(file)
    context.emitFile({
      type: 'asset',
      name: basename(file),
      originalFileName: normalizePath(relative(root, file)),
      source: await readFile(file),
    })
  }
}

/** Delegate matching development requests to Vite's file server. */
export function serveAssets(server, input) {
  const patterns = assetPatterns(input)
  const excluded = patterns.filter(pattern => /^!(?!\()/.test(pattern)).map(pattern => pattern.slice(1))
  const included = patterns.filter(pattern => !/^!(?!\()/.test(pattern))
  const matches = picomatch(included, { ignore: [...excluded, '**/node_modules/**', '**/.git/**'] })
  const { root, base, server: { fs: { allow } } } = server.config
  const canonicalRoot = realpath(root)
  const active = new Map()
  // Vite serves each matching file with its own transforms, MIME types and deny
  // rules. Release the temporary file permission after its last concurrent request.
  function permit(file, response) {
    if (response.destroyed || (!active.has(file) && allow.includes(file))) return
    if (!active.has(file)) allow.push(file)
    active.set(file, (active.get(file) ?? 0) + 1)
    response.once('close', () => {
      const remaining = active.get(file) - 1
      if (remaining) active.set(file, remaining)
      else {
        active.delete(file)
        const index = allow.indexOf(file)
        if (index >= 0) allow.splice(index, 1)
      }
    })
  }
  server.middlewares.use(async (request, response, next) => {
    const pathname = request.url?.split('?', 1)[0]
    if (!pathname?.startsWith(base) || !['GET', 'HEAD'].includes(request.method)) return next()
    try {
      const path = decodeURIComponent(pathname.slice(base.length))
      if (path.includes('\\') || path.includes('\0') || path.split('/').some(part => !part || part === '.' || part === '..') || !matches(path)) return next()
      const file = resolve(root, path)
      const canonical = await realpath(file)
      if (normalizePath(relative(await canonicalRoot, canonical)) === path && (await stat(canonical)).isFile()) {
        permit(normalizePath(file), response)
      }
    } catch (error) {
      if (!(error instanceof URIError) && !['ENOENT', 'ENOTDIR'].includes(error.code)) return next(error)
    }
    next()
  })
}
