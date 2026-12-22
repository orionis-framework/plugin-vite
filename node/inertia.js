import { isAbsolute, relative, resolve, sep } from 'node:path'
import inertia from '@inertiajs/vite'
import { publishMarker, relativePath } from './shared.js'

const host = '127.0.0.1'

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
  const child = relative(application, root)
  if (isAbsolute(child) || child === '..' || child.startsWith('..' + sep)) {
    throw new Error('appRoot must contain the Vite project')
  }
  return application
}

/** Configure local module discovery, file access and the backend origin. */
function development(config, entry) {
  const server = config.server ?? {}
  const allow = ['resources/js', 'resources/css', 'node_modules']
  return {
    base: config.base ?? '/',
    optimizeDeps: config.optimizeDeps?.entries ? {} : {
      entries: [entry, 'resources/js/Pages/**/*.{vue,tsx,svelte}'],
    },
    server: {
      host: server.host ?? host,
      port: server.port ?? port('VITE_PORT', 5173),
      strictPort: server.strictPort ?? true,
      ...(!server.warmup?.clientFiles && { warmup: { clientFiles: [entry] } }),
      ...(!server.fs?.allow && { fs: { allow } }),
      ...(server.cors === undefined && {
        cors: { origin: process.env.BACKEND_ORIGIN ?? 'http://127.0.0.1:8000' },
      }),
    },
  }
}

/** Direct browser assets to the application and keep the renderer in the client project. */
function production(config, root, application, entry, ssr) {
  return {
    base: config.base ?? '/build/',
    build: {
      // Keep Node's renderer beside its dependencies in nested clients.
      outDir: ssr ? resolve(root, 'storage/inertia/ssr') : resolve(application, 'public/build'),
      manifest: !ssr,
      sourcemap: false,
      rolldownOptions: {
        input: resolve(root, entry),
        ...(ssr && { output: { entryFileNames: 'server.mjs' } }),
      },
    },
  }
}

/** Publish a loopback address while the local HTTP server is listening. */
function registerOrigin(server, marker) {
  const http = server.httpServer
  if (!http || server.config.server.https) return
  http.once('listening', () => {
    const address = http.address()
    if (!address || typeof address === 'string' || address.address !== host) return
    const release = publishMarker(marker, `http://${host}:${address.port}`)
    const cleanup = () => {
      process.off('exit', cleanup)
      release()
    }
    http.once('close', cleanup)
    process.once('exit', cleanup)
  })
}

/**
 * Configure native Inertia pages for the Orionis application.
 *
 * @param {import('./inertia.js').InertiaOptions} [options] Client entry and application root.
 * @returns {import('vite').Plugin[]} Orionis hooks and mutually exclusive Inertia transforms.
 */
export default function orionis({ entry = 'resources/js/app.ts', appRoot = '.' } = {}) {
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
      config(config, env) {
        const root = resolve(config.root ?? '.')
        const application = applicationRoot(root, appRoot)
        const options = env.command === 'serve'
          ? development(config, input)
          : production(config, root, application, input, env.isSsrBuild)
        return { appType: 'custom', publicDir: false, ...options }
      },
      configureServer(server) {
        const application = applicationRoot(server.config.root, appRoot)
        registerOrigin(server, resolve(application, 'storage/framework/vite.hot'))
      },
    },
    { ...inertia({ ssr: false }), apply: (_, env) => !env.isSsrBuild },
    { ...inertia({ ssr }), apply: (_, env) => !!env.isSsrBuild },
  ]
}
