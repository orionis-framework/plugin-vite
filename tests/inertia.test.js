import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import orionis from '@orionis-framework/vite-plugin/inertia'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import react from '@vitejs/plugin-react'
import vue from '@vitejs/plugin-vue'
import { build, createServer, resolveConfig } from 'vite'

const defaultEntry = 'resources/js/app.ts'
const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const vueClient = {
  adapter: 'vue3', plugin: vue, page: 'Home.vue',
  component: '<template><main>Orionis</main></template>',
}
const clients = [
  vueClient,
  { ...vueClient, nested: true },
  {
    adapter: 'react', plugin: react, page: 'Home.tsx', entry: 'resources/js/app.tsx',
    component: 'export default function Home({ title = "Orionis" }: { title?: string }) { return <main>{title}</main> }',
  },
  {
    adapter: 'svelte', plugin: svelte, page: 'Home.svelte',
    component: '<main>Orionis</main>',
  },
]

/** Create a disposable Inertia client with a discoverable page. */
async function fixture(t, client = vueClient) {
  const app = await mkdtemp(join(packageRoot, '.native-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  const root = client.nested ? join(app, 'frontend') : app
  const entry = client.entry ?? defaultEntry
  const page = 'resources/js/Pages/' + client.page
  await mkdir(join(root, 'resources/js/Pages'), { recursive: true })
  await writeFile(join(root, 'private.txt'), 'excluded')
  await mkdir(join(app, 'resources/lang/es'), { recursive: true })
  await writeFile(join(app, 'resources/lang/es/ui.json'), '{"title":"Hola"}')
  await writeFile(join(root, entry), [
    `import { createInertiaApp } from '@inertiajs/${client.adapter}'`,
    "createInertiaApp({ pages: './Pages' })",
  ].join('\n'))
  await writeFile(join(root, page), client.component)
  return {
    app, root, entry, page, marker: join(app, 'storage/framework/vite.hot'),
    config: (options = {}) => ({
      configFile: false, root, logLevel: 'silent',
      plugins: [orionis({ appRoot: client.nested ? '..' : '.', entry: client.entry, ...options }), client.plugin()],
    }),
  }
}

/** Supply the path contract from a local Reactor stand-in. */
async function publicDisk(app, overrides = {}) {
  const paths = {
    root: app, publicPath: join(app, 'storage/app/public'), buildDirectory: 'build',
    publicUrl: '/static', hotFile: join(app, 'storage/framework/vite.hot'), ...overrides,
  }
  await writeFile(join(app, 'reactor'), [
    'const assert = require("node:assert/strict")',
    'assert.deepEqual(process.argv.slice(2), ["vite:paths", "--json"])',
    'assert.equal(process.cwd(), ' + JSON.stringify(app) + ')',
    'console.log(' + JSON.stringify(JSON.stringify(paths)) + ')',
  ].join('\n'))
  await writeFile(join(app, 'package.json'), '{"type":"commonjs"}')
  return { python: process.execPath }
}

/** Override a build setting until the test completes. */
function environment(t, name, value) {
  const prior = process.env[name]
  process.env[name] = value
  t.after(() => {
    if (prior === undefined) delete process.env[name]
    else process.env[name] = prior
  })
}

for (const client of clients) {
  const name = client.nested ? 'nested ' + client.adapter : client.adapter
  test(`build the ${name} client on the public disk with a private manifest`, async t => {
    const { root, app, entry, page, config } = await fixture(t, client)
    const options = await publicDisk(app)
    const directory = join(app, 'storage/app/public/build')
    const manifestPath = join(app, 'storage/inertia/client/manifest.json')
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'keep.txt'), 'existing content')
    const built = await build(config(options))
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    assert.equal(manifest[entry].isEntry, true)
    assert.deepEqual(manifest[entry].dynamicImports, [page])
    assert.ok(existsSync(join(directory, manifest[entry].file)))
    assert.ok(existsSync(join(directory, manifest[page].file)))
    assert.ok(built.output.every(chunk => chunk.fileName.startsWith('assets/')))
    assert.equal(existsSync(join(directory, '.vite')), false)
    assert.equal(existsSync(join(app, 'public')), false)
    assert.equal(await readFile(join(directory, 'keep.txt'), 'utf8'), 'existing content')
    await build({ ...config(options), build: { ssr: entry } })
    assert.ok(existsSync(join(root, 'storage/inertia/ssr/server.mjs')))
    assert.deepEqual(JSON.parse(await readFile(manifestPath, 'utf8')), manifest)
  })
  test(`build the ${name} client and private renderer without Python`, async t => {
    const { root, app, entry, page, marker, config } = await fixture(t, client)
    environment(t, 'VITE_PORT', 'unused')
    environment(t, 'SSR_PORT', '13808')
    await build(config())
    const out = join(app, 'storage/app/public/build')
    const manifest = JSON.parse(await readFile(join(app, 'storage/inertia/client/manifest.json'), 'utf8'))
    assert.equal(manifest[entry].isEntry, true)
    assert.deepEqual(manifest[entry].dynamicImports, [page])
    assert.equal(manifest[page].isDynamicEntry, true)
    assert.match(await readFile(join(out, manifest[page].file), 'utf8'), /Orionis/)
    assert.ok(existsSync(join(out, manifest[entry].file)))
    assert.equal(existsSync(join(out, 'private.txt')), false)
    assert.equal(existsSync(marker), false)
    await build({ ...config(), build: { ssr: entry } })
    const privateDir = join(root, 'storage/inertia/ssr')
    const bundle = await readFile(join(privateDir, 'server.mjs'), 'utf8')
    assert.match(bundle, /127\.0\.0\.1/)
    assert.match(bundle, /13808/)
    assert.equal(existsSync(join(privateDir, '.vite/manifest.json')), false)
    assert.equal(existsSync(join(privateDir, 'server.mjs.map')), false)
    assert.equal(existsSync(join(out, 'server.mjs')), false)
    assert.ok(existsSync(join(out, manifest[entry].file)))
  })
}

test('honor custom public disk locations and publish one private manifest after successful builds', async t => {
  const { app, root, config, entry } = await fixture(t)
  const options = await publicDisk(app, { publicPath: join(app, 'web files'), buildDirectory: 'ui/prod' })
  const directory = join(app, 'web files/ui/prod')
  const path = join(app, 'storage/inertia/client/manifest.json')
  const settings = await resolveConfig(config(options), 'build')
  assert.equal(resolve(settings.build.outDir), directory)
  assert.equal(settings.base, '/build/')
  await build(config(options))
  const previous = await readFile(path, 'utf8')
  assert.ok(existsSync(join(directory, JSON.parse(previous)[entry].file)))
  assert.equal(existsSync(join(directory, '.vite/manifest.json')), false)
  assert.equal(existsSync(join(app, 'storage/app/public')), false)
  await writeFile(join(root, entry), 'export const bad =')
  await assert.rejects(build(config(options)))
  assert.equal(await readFile(path, 'utf8'), previous)
})

test('preserve the previous manifest if Orionis would reject the new release', async t => {
  const { app, config, entry } = await fixture(t)
  const path = join(app, 'storage/inertia/client/manifest.json')
  await mkdir(join(app, 'storage/inertia/client'), { recursive: true })
  await writeFile(path, 'previous')
  await assert.rejects(build({ ...config(), build: { assetsDir: '.hidden' } }), /hidden/i)
  const [plugin] = orionis({ entry })
  await plugin.config({ root: app }, { command: 'build' })
  // A multibyte manifest can exceed the runtime byte limit before its string length does.
  const manifest = { [entry]: { isEntry: true, file: 'é'.repeat(4 * 1024 * 1024) } }
  assert.throws(() => plugin.writeBundle.call({ environment: { name: 'client', manifest } }), /8 MiB/)
  assert.equal(await readFile(path, 'utf8'), 'previous')
})

test('fail on invalid Reactor output, unrelated roots and overlapping private storage', async t => {
  const { app, root, config } = await fixture(t, { ...vueClient, nested: true })
  for (const publicPath of [
    app, root, join(app, 'storage'), join(app, 'storage/inertia/client'), join(root, 'storage/inertia/ssr'),
    join(app, 'storage/framework'), resolve(app, '../outside'),
  ]) {
    const options = await publicDisk(app, { publicPath })
    await assert.rejects(resolveConfig(config(options), 'build'), /separate|inside/)
  }
  const options = await publicDisk(app, { root: join(app, 'other') })
  await assert.rejects(resolveConfig(config(options), 'build'), /separate/)
  await writeFile(join(app, 'reactor'), 'console.log("invalid paths")')
  await assert.rejects(resolveConfig(config(options), 'build'), /Expected JSON/)
})

test('refuse redirected build directories and manifest parents', async t => {
  const { app, config } = await fixture(t)
  const outside = join(app, 'unrelated')
  await mkdir(outside)
  await mkdir(join(app, 'storage/inertia'), { recursive: true })
  await symlink(outside, join(app, 'storage/inertia/client'), 'junction')
  await assert.rejects(resolveConfig(config(), 'build'), /without links/)
  await mkdir(join(app, 'storage/app'))
  await symlink(outside, join(app, 'storage/app/public'), 'junction')
  await assert.rejects(resolveConfig(config(), 'build'), /without links/)
})

test('serve HMR with one active Inertia transform and the shared JSON marker', async t => {
  const { root, marker, config, entry } = await fixture(t, { ...vueClient, nested: true })
  await mkdir(join(root, 'resources/css'))
  await writeFile(join(root, 'resources/css/mark.svg'), '<svg/>')
  const origin = 'http://127.0.0.1:8042'
  environment(t, 'BACKEND_ORIGIN', origin)
  environment(t, 'SSR_PORT', 'unused')
  const server = await createServer({ ...config(), server: { port: 0 } })
  try {
    await server.listen()
    const publication = JSON.parse(await readFile(marker, 'utf8'))
    const url = 'http://127.0.0.1:' + server.httpServer.address().port
    assert.equal(server.config.server.origin, url)
    assert.match(publication.instance, /^[\da-f-]{36}$/)
    assert.deepEqual(publication, {
      schema: 1,
      instance: publication.instance,
      baseUrl: url + '/',
      entries: [entry],
    })
    assert.equal(server.config.plugins.filter(p => p.name === '@inertiajs/vite').length, 1)
    const response = await fetch(url + '/@vite/client', { headers: { Origin: origin } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    assert.equal((await fetch(url + '/' + entry)).status, 200)
    assert.equal((await fetch(url + '/__inertia_ssr', { method: 'POST' })).status, 404)
    assert.equal((await fetch(url + '/private.txt')).ok, false)
    for (const suffix of ['', '?import', '?raw']) {
      assert.equal((await fetch(url + '/resources/lang/es/ui.json' + suffix)).ok, false)
    }
    const image = await fetch(url + '/resources/css/mark.svg?import&no-inline')
    assert.ok((await image.text()).includes(url + '/resources/css/mark.svg'))
  } finally {
    await server.close()
  }
  assert.equal(existsSync(marker), false)
})

test('serve a custom entry without warmup and keep its siblings private', async t => {
  const { root, config } = await fixture(t)
  await mkdir(join(root, 'src'))
  await writeFile(join(root, 'src/private.txt'), 'private')
  for (const entry of ['src/app.ts', 'app.ts']) {
    await writeFile(join(root, entry), 'export const title = "Orionis"')
    const server = await createServer({
      ...config({ entry }), server: { port: 0, warmup: { clientFiles: [] } },
    })
    try {
      await server.listen()
      const url = 'http://127.0.0.1:' + server.httpServer.address().port
      const response = await fetch(url + '/' + entry)
      assert.equal(response.status, 200)
      assert.match(await response.text(), /Orionis/)
      assert.equal((await fetch(url + '/src/private.txt')).ok, false)
      assert.equal((await fetch(url + '/private.txt')).ok, false)
    } finally {
      await server.close()
    }
  }
})

test('limit automatic Inertia discovery to loopback HTTP and publish the configured entry', async t => {
  const { marker, root } = await fixture(t)
  const [plugin] = orionis({ entry: './resources/js/app.tsx' })
  for (const [address, https] of [['0.0.0.0', false], ['::', false], ['127.0.0.1', true], ['127.0.0.1', false]]) {
    const httpServer = new EventEmitter()
    httpServer.address = () => ({ address, port: 5200 })
    plugin.configureServer({ httpServer, config: { root, server: { https } } })
    try {
      httpServer.emit('listening')
      if (address === '127.0.0.1' && !https) {
        const publication = JSON.parse(await readFile(marker, 'utf8'))
        assert.deepEqual(publication.entries, ['resources/js/app.tsx'])
        assert.equal(publication.baseUrl, 'http://127.0.0.1:5200/')
      } else {
        assert.equal(existsSync(marker), false)
      }
    } finally {
      httpServer.emit('close')
    }
    assert.equal(existsSync(marker), false)
  }
})

test('preserve the marker of a replacement server', async t => {
  const { marker, config } = await fixture(t)
  const server = await createServer({ ...config(), server: { port: 0 } })
  const replacement = 'http://127.0.0.1:5174'
  try {
    await server.listen()
    await writeFile(marker, replacement)
  } finally {
    await server.close()
  }
  assert.equal(await readFile(marker, 'utf8'), replacement)
})

test('honor Vite overrides and custom entries without exposing server options to builds', async t => {
  environment(t, 'VITE_PORT', '5212')
  const { root, config } = await fixture(t)
  const settings = await resolveConfig(config(), 'serve')
  assert.equal(settings.server.port, 5212)
  assert.equal(settings.server.origin, 'http://127.0.0.1:5212')
  assert.equal(settings.server.host, '127.0.0.1')
  assert.equal(settings.server.strictPort, true)
  const custom = await resolveConfig({
    ...config(), server: { port: 5200, origin: 'http://localhost:5211', cors: false },
  }, 'serve')
  assert.equal(custom.server.port, 5200)
  assert.equal(custom.server.origin, 'http://localhost:5211')
  assert.equal(custom.server.cors, false)
  const client = await resolveConfig({
    ...config(), plugins: [orionis({ entry: 'resources/js/app.tsx' })],
  }, 'build')
  assert.equal(resolve(client.build.rolldownOptions.input), resolve(root, 'resources/js/app.tsx'))
  assert.equal(client.base, '/build/')
  assert.equal(client.publicDir, '')
  assert.equal(client.build.manifest, false)
  assert.equal(client.build.emptyOutDir, false)
  assert.equal(client.build.sourcemap, false)
  assert.notEqual(client.server.port, 5212)
})

test('require a root base for the Inertia dev probe while preserving build overrides', async t => {
  const { config } = await fixture(t)
  await assert.rejects(resolveConfig({ ...config(), base: '/app/' }, 'serve'), /Vite base/)
  assert.equal((await resolveConfig({ ...config(), base: './' }, 'serve')).base, '/')
  assert.equal((await resolveConfig({ ...config(), base: '/app/' }, 'build')).base, '/app/')
})

test('reject invalid entry paths, unrelated roots and invalid ports', async t => {
  for (const entry of ['', '/app.js', 'C:\\tmp\\app.ts', '../x', 'pages/../app.ts', 'app.ts?x']) {
    assert.throws(() => orionis({ entry }), /relative|inside/)
  }
  const { config } = await fixture(t)
  await assert.rejects(
    resolveConfig({ ...config(), plugins: [orionis({ appRoot: '../other' })] }, 'build'),
    /appRoot/,
  )
  environment(t, 'VITE_PORT', '65536')
  await assert.rejects(resolveConfig(config(), 'serve'), /VITE_PORT/)
})

test('reload the document once for grouped catalogs without sending their contents to Vite', async t => {
  const { root, app } = await fixture(t, { ...vueClient, nested: true })
  const [plugin] = orionis({ appRoot: '..' })
  const httpServer = new EventEmitter()
  const watched = []
  const server = { httpServer, config: { root, server: { https: true } }, watcher: { add: path => watched.push(path) } }
  plugin.configureServer(server)
  assert.deepEqual(watched, [join(app, 'resources/lang')])
  const sent = []
  const environment = { name: 'client', hot: { send: payload => sent.push(payload) } }
  const file = join(app, 'resources/lang/es/ui.json')
  for (const name of [
    'resources/lang/es.json', 'resources/lang/es/admin/hidden.json', 'other/es/ui.json',
    'resources/lang/es/.draft.json', 'resources/lang/es/ui.tmp.json', 'resources/lang/es/ui.JSON',
    'resources/lang/es/constructor.json', 'resources/lang/es/prototype.json', 'resources/lang/es--CO/ui.json',
  ]) {
    assert.equal(plugin.hotUpdate.call({ environment }, { file: join(app, name) }), undefined)
  }
  assert.equal(plugin.hotUpdate.call({ environment: { name: 'ssr' } }, { file }), undefined)
  assert.deepEqual(plugin.hotUpdate.call({ environment }, { file }), [])
  assert.deepEqual(plugin.hotUpdate.call({ environment }, { file }), [])
  await new Promise(resolve => setTimeout(resolve, 100))
  assert.deepEqual(sent, [{ type: 'full-reload', path: '*' }])
  httpServer.emit('close')

  const [disabled] = orionis({ languagePath: false })
  disabled.configureServer(server)
  assert.equal(disabled.hotUpdate.call({ environment }, { file }), undefined)
  const [custom] = orionis({ appRoot: '..', languagePath: 'messages/' })
  custom.configureServer(server)
  assert.deepEqual(watched, [join(app, 'resources/lang'), join(app, 'messages')])
  assert.equal(custom.hotUpdate.call({ environment }, { file }), undefined)
  assert.deepEqual(custom.hotUpdate.call({ environment }, { file: join(app, 'messages/es-CO/app-ui_2.json') }), [])
  httpServer.emit('close')
  assert.throws(() => orionis({ languagePath: '../private' })[0].configureServer(server), /inside/)
})
