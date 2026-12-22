import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import picomatch from 'picomatch'
import { emitAssets, serveAssets } from './assets.js'
import { publishMarker, relativePath } from './shared.js'

const execute = promisify(execFile)
const defaultEntry = 'resources/js/app.js'

const defaultRefresh = [
  'resources/views/**/*.{html,htm,j2,jinja,jinja2}',
  'resources/lang/**/*.json',
  'routes/**/*.py',
]

/** Compile project-relative globs for full-page reloads after backend edits. */
function refreshMatcher(refresh) {
  if (refresh === undefined || refresh === false) return
  const patterns = refresh === true ? defaultRefresh : refresh
  if (!Array.isArray(patterns)) throw new Error('Expected refresh to be a boolean or an array of globs')
  const include = []
  const ignore = ['**/__pycache__/**']
  for (const pattern of patterns) {
    if (typeof pattern !== 'string' || !pattern) throw new Error('Expected a non-empty refresh glob')
    const exclude = pattern.startsWith('!') && !pattern.startsWith('!(')
    const normalized = (exclude ? pattern.slice(1) : pattern).replaceAll('\\', '/').replace(/^\.\//, '')
    if (!normalized || normalized.startsWith('/') || /^[a-z]:/i.test(normalized) || normalized.split('/').includes('..')) {
      throw new Error('Expected a refresh glob relative to the Orionis project root')
    }
    const target = exclude ? ignore : include
    target.push(normalized)
  }
  return picomatch(include, { ignore, windows: false, nocase: refresh === true })
}

/** Add the default JavaScript directory after any user-defined aliases. */
function addSourceAlias(config, root) {
  const resolveOptions = config.resolve ??= {}
  const aliases = resolveOptions.alias ?? {}
  const replacement = resolve(root, 'resources/js').split(sep).join('/')
  // Append the fallback to the existing ordered aliases, including regex/custom resolvers.
  if (Array.isArray(aliases)) {
    resolveOptions.alias = [...aliases, { find: '@', replacement }]
  } else {
    resolveOptions.alias = { ...aliases, '@': aliases['@'] ?? replacement }
  }
}

/** Prefer the project interpreter, then the active environment and the system Python. */
function pythonExecutable(root) {
  const binary = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'
  const environments = [join(root, '.venv'), process.env.VIRTUAL_ENV].filter(Boolean)
  for (const environment of environments) {
    const executable = join(environment, binary)
    if (existsSync(executable)) return executable
  }
  return process.platform === 'win32' ? 'python' : 'python3'
}

/** Query Reactor for the public disk and validate its build and marker paths. */
async function reactorPaths(root, python) {
  const { stdout } = await execute(python ?? pythonExecutable(root), [
    join(root, 'reactor'), 'vite:paths', '--json',
  ], { cwd: root, windowsHide: true, timeout: 30_000 })
  let paths
  try {
    paths = JSON.parse(stdout.trim())
  } catch (cause) {
    throw new Error('Expected JSON from reactor vite:paths --json', { cause })
  }
  for (const field of ['root', 'publicPath', 'hotFile']) {
    if (typeof paths?.[field] !== 'string' || !isAbsolute(paths[field])) {
      throw new Error('Expected an absolute ' + field + ' from reactor vite:paths')
    }
  }
  const publicUrl = paths.publicUrl
  if (typeof publicUrl !== 'string' || !/^(?:\/(?!\/)|https?:\/\/)/i.test(publicUrl) || /[?#\\]/.test(publicUrl)) {
    throw new Error('Expected a root-relative or HTTP(S) publicUrl from reactor vite:paths')
  }
  return {
    ...paths,
    buildDirectory: relativePath(paths.buildDirectory ?? 'build'),
    manifestFilename: relativePath(paths.manifestFilename ?? '.vite/manifest.json'),
  }
}

/** Check whether a path is the directory itself or one of its descendants. */
function containsPath(directory, file) {
  const path = relative(directory, file)
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path))
}

/** Identify a file revision to coalesce duplicate watcher events. */
function fileVersion(file) {
  try {
    const stats = statSync(file, { bigint: true, throwIfNoEntry: false })
    return stats ? [stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join(':') : 'missing'
  } catch {
    // Treat each unreadable revision as new so that a locked file still triggers a reload.
    return randomUUID()
  }
}

/** Join the public URL and build directory with one slash, preserving the scheme. */
function buildBase({ publicUrl, buildDirectory }) {
  let end = publicUrl.length
  while (end > 0 && publicUrl[end - 1] === '/') end--
  return publicUrl.slice(0, end) + '/' + buildDirectory + '/'
}

/** Resolve the HTTP origin from the configured override or listening address. */
function browserOrigin(server, address) {
  const override = server.config.server.origin
  if (override) {
    const url = new URL(override)
    if (!['https:', 'http:'].includes(url.protocol) || ['0.0.0.0', '[::]'].includes(url.hostname)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('server.origin must be an HTTP(S) browser origin')
    }
    return url.origin
  }
  let hostname = address.address
  if (hostname === '0.0.0.0') hostname = '127.0.0.1'
  if (hostname === '::') hostname = '::1'
  if (hostname.includes(':')) hostname = '[' + hostname + ']'
  const scheme = server.config.server.https ? 'https' : 'http'
  return scheme + '://' + hostname + ':' + address.port
}

/**
 * Configure Vite for templates that use the Orionis Python provider.
 *
 * @param {string|string[]|import('./index.js').OrionisOptions} [options] Entry paths or plugin options.
 * @returns {import('vite').Plugin} Vite hooks for assets, application paths and reloads.
 */
export default function orionis(options = {}) {
  if (typeof options === 'string' || Array.isArray(options)) options = { input: options }
  const input = options.input ?? defaultEntry
  const entries = [...new Set((Array.isArray(input) ? input : [input]).map(relativePath))]
  if (!entries.length) throw new Error('Configure at least one Orionis entry')
  const matchRefresh = refreshMatcher(options.refresh)
  const ssrEntry = options.ssr === undefined ? undefined : relativePath(options.ssr)
  let paths
  let refreshTimer
  const pendingFiles = new Set()
  let previousVersions = new Map()
  let clientBuild

  return {
    name: 'orionis',
    buildStart() {
      if (options.assets && clientBuild && this.environment.name === 'client') {
        return emitAssets(this, options.assets, paths.root)
      }
    },
    hotUpdate({ file }) {
      if (!matchRefresh || this.environment.name !== 'client') return
      const path = relative(paths.root, file).split(sep).join('/')
      if (!matchRefresh(path)) return
      // Editors and Windows watchers can report both create and update for one save.
      // Vite's HTML notification targets the template URL. Orionis needs a route reload.
      pendingFiles.add(file)
      clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        const versions = new Map()
        let changed = false
        for (const source of pendingFiles) {
          const version = fileVersion(source)
          if (previousVersions.get(source) !== version) changed = true
          versions.set(source, version)
        }
        pendingFiles.clear()
        previousVersions = versions
        if (changed) this.environment.hot.send({ type: 'full-reload', path: '*' })
      }, 50)
      refreshTimer.unref()
      return []
    },
    async config(config, { command }) {
      paths = await reactorPaths(resolve(config.root ?? '.'), options.python)
      addSourceAlias(config, paths.root)
      const ssrBuild = command === 'build' && !!config.build?.ssr
      clientBuild = command === 'build' && !ssrBuild
      const sources = entries.map(entry => entry.includes('/') ? dirname(entry) : entry)
      const allow = [...new Set([...sources, 'resources/js', 'resources/css', 'node_modules'].map(dir => resolve(paths.root, dir)))]
      const outDir = ssrBuild ? join(paths.root, 'bootstrap/ssr') : join(paths.publicPath, paths.buildDirectory)
      if (ssrBuild && (containsPath(paths.publicPath, outDir) || containsPath(outDir, paths.publicPath))) {
        throw new Error('The private bootstrap/ssr directory must be separate from the Orionis public disk')
      }
      // Vite gives an explicit --ssr <entry> precedence over its configured client input.
      const ssr = typeof config.build?.ssr === 'string' ? config.build.ssr : ssrEntry ?? true
      return {
        root: paths.root,
        base: command === 'build' ? buildBase(paths) : config.base ?? '/',
        appType: 'custom',
        publicDir: false,
        ...(ssrBuild ? {} : { input: entries }),
        server: { host: config.server?.host ?? '127.0.0.1', fs: { allow } },
        build: { outDir, manifest: ssrBuild ? false : paths.manifestFilename, ...(ssrBuild && { ssr }) },
      }
    },
    configureServer(server) {
      if (options.assets) serveAssets(server, options.assets)
      const http = server.httpServer
      if (!http) throw new Error('The Orionis hot file requires a listening Vite HTTP server')
      let release
      const close = () => {
        clearTimeout(refreshTimer)
        if (!release) return
        const cleanup = release
        release = undefined
        process.off('exit', close)
        cleanup()
      }
      http.once('listening', () => {
        const address = http.address()
        if (!address || typeof address === 'string') throw new Error('Expected a TCP address for Vite')
        const origin = browserOrigin(server, address)
        server.config.server.origin ??= origin
        const baseUrl = new URL(server.config.base, origin).href
        const marker = { schema: 1, instance: randomUUID(), baseUrl, entries }
        release = publishMarker(paths.hotFile, JSON.stringify(marker) + '\n', { heartbeat: true })
        process.once('exit', close)
      })
      http.once('close', close)
    },
  }
}
