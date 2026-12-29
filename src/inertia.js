import { lstatSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import inertia from '@inertiajs/vite'
import { checkOutput, containsPath, publicAssetPath, reactorPaths, relativePath } from './paths.js'
import { pageRefresh } from './refresh.js'
import { publishFile, registerMarker } from './shared.js'

const host = '127.0.0.1'
const maxManifestBytes = 8 * 1024 * 1024

/** Read a TCP port from the environment or use its default when unset. */
function port(name, fallback) {
  const value = process.env[name]
  if (value === undefined) return fallback
  if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) {
    throw new Error(`${name} must be a TCP port from 1 to 65535`)
  }
  return Number(value)
}

/** Resolve the Orionis application directory that contains the Vite project. */
function applicationRoot(root, appRoot) {
  const application = resolve(root, appRoot)
  if (!containsPath(application, root)) {
    throw new Error('appRoot must contain the Vite project')
  }
  return application
}

/** Configure local module discovery, file access and the backend origin. */
function development(config, entry) {
  const server = config.server ?? {}
  const listener = server.host ?? host
  const selectedPort = server.port ?? port('VITE_PORT', 5173)
  const fixedOrigin = listener === host && !server.https && selectedPort && server.strictPort !== false
  // A custom entry must work without warmup, even at the application root.
  const allow = ['resources/js', 'resources/css', 'node_modules', entry]
  return {
    base: config.base ?? '/',
    optimizeDeps: config.optimizeDeps?.entries ? {} : {
      entries: [entry, 'resources/js/Pages/**/*.{vue,tsx,svelte}'],
    },
    server: {
      host: listener,
      port: selectedPort,
      ...(fixedOrigin && !server.origin && { origin: `http://${host}:${selectedPort}` }),
      strictPort: server.strictPort ?? true,
      ...(!server.warmup?.clientFiles && { warmup: { clientFiles: [entry] } }),
      ...(!server.fs?.allow && { fs: { allow } }),
      ...(server.cors === undefined && {
        cors: { origin: process.env.BACKEND_ORIGIN ?? 'http://127.0.0.1:8000' },
      }),
    },
  }
}

/** Isolate the public build from private state, including a nested Node renderer. */
async function diskLayout(root, application, python, ssr) {
  // A frontend-only checkout can build the standard layout without installing Python.
  const { root: app, publicPath, buildDirectory } = lstatSync(join(application, 'reactor'), { throwIfNoEntry: false })
    ? await reactorPaths(application, python)
    : { root: application, publicPath: join(application, 'storage/app/public'), buildDirectory: 'build' }
  const publicRoot = resolve(publicPath)
  const privateDir = join(application, 'storage/inertia')
  const renderer = join(root, 'storage/inertia/ssr')
  const reserved = [privateDir, renderer, join(application, 'storage/framework')]
  if (relative(application, app) || containsPath(publicRoot, root)
    || reserved.some(path => containsPath(publicRoot, path) || containsPath(path, publicRoot))) {
    throw new Error('The Inertia public disk must be separate from the application root and private storage')
  }
  const browser = join(publicRoot, buildDirectory)
  const manifest = join(privateDir, 'client/manifest.json')
  checkOutput(application, browser)
  checkOutput(application, renderer)
  checkOutput(application, manifest, true)
  return { application, outDir: ssr ? renderer : browser, manifest: ssr ? undefined : manifest }
}

/** Direct browser assets to the application and keep the renderer in the client project. */
function production(config, root, entry, disk) {
  return {
    base: config.base ?? '/build/',
    // Include browser-safe helpers even when production omits development dependencies.
    ...(!disk.manifest && { ssr: { noExternal: ['@orionis-framework/vite-plugin'] } }),
    build: {
      outDir: disk.outDir,
      manifest: false,
      ssrManifest: false,
      emptyOutDir: false,
      sourcemap: false,
      rolldownOptions: {
        input: resolve(root, entry),
        ...(!disk.manifest && { output: { entryFileNames: 'server.mjs' } }),
      },
    },
  }
}

/**
 * Configure native Inertia pages for the Orionis application.
 *
 * @param {import('./inertia.js').InertiaOptions} [options] Client entry and application root.
 * @returns {import('vite').Plugin[]} Orionis hooks and mutually exclusive Inertia transforms.
 */
export default function orionis({
  entry = 'resources/js/app.ts',
  appRoot = '.',
  python,
  languagePath = 'resources/lang',
} = {}) {
  let disk
  let languages
  const refresh = pageRefresh()
  const input = relativePath(entry)
  const ssr = {
    entry: input,
    host,
    get port() { return port('SSR_PORT', 13714) },
    sourcemap: false,
    formatErrors: false,
  }
  // Vite filters plugins before config hooks run. Activate exactly one Inertia
  // transform, keeping its development SSR endpoint off the public dev server.
  return [
    {
      name: 'orionis:inertia',
      async config(config, env) {
        const root = resolve(config.root ?? '.')
        const application = applicationRoot(root, appRoot)
        disk = env.command === 'build'
          ? await diskLayout(root, application, python, env.isSsrBuild)
          : undefined
        const options = disk ? production(config, root, input, disk) : development(config, input)
        return { appType: 'custom', publicDir: false, ...options }
      },
      configResolved(config) {
        // Orionis probes /@vite/client and renders the entry relative to the same origin.
        if (config.command === 'serve' && !config.isPreview && config.base !== '/') {
          throw new Error('Native Inertia requires Vite base "/" in development')
        }
      },
      hotUpdate({ file }) {
        if (!languages || this.environment.name !== 'client') return
        const parts = relative(languages, file).split(sep)
        if (parts.length !== 2 || !/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/i.test(parts[0])) return
        // Match the group names accepted by orionis.localization.validators.
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]*\.json$/.test(parts[1])
          || parts[1] === 'constructor.json' || parts[1] === 'prototype.json') return
        // The browser must ask Orionis for its authorized catalog. Never import the file.
        refresh.schedule(file, this.environment.hot)
        return []
      },
      generateBundle: {
        order: 'post',
        handler(options, bundle) {
          if (!disk) return
          if (!options.dir || relative(disk.outDir, options.dir)) throw new Error('Unexpected Inertia output directory')
          for (const name of Object.keys(bundle)) {
            const path = disk.manifest ? publicAssetPath(name) : relativePath(name)
            checkOutput(disk.application, join(disk.outDir, path), true)
          }
        },
      },
      writeBundle() {
        if (!disk?.manifest || this.environment.name !== 'client') return
        // Vite 8 provides its full manifest in memory even with file emission disabled.
        const manifest = this.environment.manifest
        if (!manifest?.[input]?.isEntry) throw new Error('Missing Inertia entry in the Vite manifest')
        const content = JSON.stringify(manifest, null, 2) + '\n'
        if (Buffer.byteLength(content) > maxManifestBytes) {
          throw new Error('The Inertia manifest exceeds the Orionis limit of 8 MiB')
        }
        checkOutput(disk.application, disk.manifest, true)
        publishFile(disk.manifest, content)
      },
      configureServer(server) {
        const application = applicationRoot(server.config.root, appRoot)
        if (languagePath !== false) {
          languages = resolve(application, relativePath(languagePath.replace(/[/\\]$/, '')))
          if (!containsPath(server.config.root, languages)) server.watcher.add(languages)
          server.httpServer?.once('close', refresh.dispose)
        }
        if (!server.httpServer || server.config.server.https) return
        const marker = resolve(application, 'storage/framework/vite.hot')
        registerMarker(server.httpServer, marker, [input], address => {
          if (address.address !== host) return
          const origin = `http://${host}:${address.port}`
          server.config.server.origin ??= origin
          return origin + '/'
        }, application)
      },
    },
    { ...inertia({ ssr: false }), apply: (_, env) => !env.isSsrBuild },
    { ...inertia({ ssr }), apply: (_, env) => !!env.isSsrBuild },
  ]
}
