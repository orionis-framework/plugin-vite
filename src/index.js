import { dirname, join, relative, resolve, sep } from 'node:path'
import picomatch from 'picomatch'
import { emitAssets, serveAssets } from './assets.js'
import { checkOutput, containsPath, publicAssetPath, reactorPaths, relativePath } from './paths.js'
import { pageRefresh } from './refresh.js'
import { registerMarker } from './shared.js'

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

/** Join the public URL and build directory with one slash, preserving the scheme. */
function buildBase({ publicUrl, buildDirectory }) {
  let end = publicUrl.length
  while (end > 0 && publicUrl[end - 1] === '/') end--
  return publicUrl.slice(0, end) + '/' + buildDirectory + '/'
}

/** Resolve the HTTP origin from the actual listening address. */
function browserOrigin(server, address) {
  let hostname = address.address
  if (hostname === '0.0.0.0') hostname = '127.0.0.1'
  if (hostname === '::') hostname = '::1'
  if (hostname.includes(':')) hostname = '[' + hostname + ']'
  const scheme = server.config.server.https ? 'https' : 'http'
  return scheme + '://' + hostname + ':' + address.port
}

/** Validate the proxy origin before starting a listener or publishing a marker. */
function proxyOrigin(value) {
  if (value === undefined) return
  const url = URL.canParse(value) ? new URL(value) : undefined
  if (!url || !/^https?:\/\/[^\s/?#@\\]+\/?$/i.test(value) ||
      ['0.0.0.0', '[::]'].includes(url.hostname) || url.port === '0') {
    throw new Error('server.origin must be an HTTP(S) browser origin')
  }
  return url.origin
}

/**
 * Configure Vite for Jinja templates served by Orionis.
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
  const refresh = pageRefresh()
  let clientBuild
  let outDir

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
      refresh.schedule(file, this.environment.hot)
      return []
    },
    async config(config, { command }) {
      paths = await reactorPaths(resolve(config.root ?? '.'), options.python)
      addSourceAlias(config, paths.root)
      const ssrBuild = command === 'build' && !!config.build?.ssr
      clientBuild = command === 'build' && !ssrBuild
      const sources = entries.map(entry => entry.includes('/') ? dirname(entry) : entry)
      const allow = [...new Set([...sources, 'resources/js', 'resources/css', 'node_modules'].map(dir => resolve(paths.root, dir)))]
      outDir = ssrBuild ? join(paths.root, 'bootstrap/ssr') : join(paths.publicPath, paths.buildDirectory)
      if (ssrBuild && (containsPath(paths.publicPath, outDir) || containsPath(outDir, paths.publicPath))) {
        throw new Error('The private bootstrap/ssr directory must be separate from the Orionis public disk')
      }
      if (command === 'build') checkOutput(paths.root, outDir)
      if (clientBuild) checkOutput(paths.root, join(outDir, paths.manifestFilename), true)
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
    generateBundle: {
      order: 'post',
      handler(options, bundle) {
        if (!options.dir || relative(outDir, options.dir)) throw new Error('Unexpected Orionis output directory')
        for (const [name, output] of Object.entries(bundle)) {
          const manifest = clientBuild && name === paths.manifestFilename
          const path = clientBuild && !manifest ? publicAssetPath(name) : relativePath(name)
          checkOutput(paths.root, join(outDir, path), true)
          if (manifest && Buffer.byteLength(output.source) > 8 * 1024 * 1024) {
            throw new Error('Orionis manifest exceeds 8 MiB')
          }
        }
      },
    },
    configureServer(server) {
      const originOverride = proxyOrigin(server.config.server.origin)
      const base = server.config.base
      if (base !== '/' && (!base.startsWith('/') || !base.endsWith('/') || /\s/.test(base)
        || relativePath(base.slice(1, -1)) !== base.slice(1, -1))) {
        throw new Error('Expected a root-relative Orionis development base')
      }
      if (options.assets) serveAssets(server, options.assets)
      const http = server.httpServer
      if (!http) throw new Error('The Orionis hot file requires a listening Vite HTTP server')
      http.once('close', refresh.dispose)
      registerMarker(http, paths.hotFile, entries, address => {
        const origin = originOverride ?? browserOrigin(server, address)
        server.config.server.origin ??= origin
        return origin + base
      }, paths.root)
    },
  }
}
