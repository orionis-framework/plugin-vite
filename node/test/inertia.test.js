import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import orionis from '@orionis-framework/vite-plugin/inertia'
import vue from '@vitejs/plugin-vue'
import { build, createServer, resolveConfig } from 'vite'

const entry = 'resources/js/app.ts'
const packageRoot = fileURLToPath(new URL('../', import.meta.url))

/** Create a disposable Vue project at the application root or in a nested client. */
async function fixture(t, nested = false) {
  const app = await mkdtemp(join(packageRoot, '.native-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  const root = nested ? join(app, 'frontend') : app
  await mkdir(join(root, 'resources/js/Pages'), { recursive: true })
  await mkdir(join(root, 'public'), { recursive: true })
  await writeFile(join(root, 'public/private.txt'), 'excluded')
  await writeFile(join(root, entry), [
    "import { createInertiaApp } from '@inertiajs/vue3'",
    "createInertiaApp({ pages: './Pages' })",
  ].join('\n'))
  await writeFile(join(root, 'resources/js/Pages/Home.vue'), '<template><main>Orionis</main></template>')
  return {
    app, root, marker: join(app, 'storage/framework/vite.hot'),
    config: () => ({
      configFile: false, root, logLevel: 'silent',
      plugins: [orionis({ appRoot: nested ? '..' : '.' }), vue()],
    }),
  }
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

for (const nested of [false, true]) {
  test('build client and private renderer without Python, nested=' + nested, async t => {
    const { root, app, marker, config } = await fixture(t, nested)
    environment(t, 'VITE_PORT', 'unused')
    environment(t, 'SSR_PORT', '13808')
    await build(config())
    const out = join(app, 'public/build')
    const manifest = JSON.parse(await readFile(join(out, '.vite/manifest.json'), 'utf8'))
    assert.equal(manifest[entry].isEntry, true)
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

test('serve HMR with one active Inertia transform and a plain loopback marker', async t => {
  const { marker, config } = await fixture(t, true)
  const origin = 'http://127.0.0.1:8042'
  environment(t, 'BACKEND_ORIGIN', origin)
  environment(t, 'SSR_PORT', 'unused')
  const server = await createServer({ ...config(), server: { port: 0 } })
  try {
    await server.listen()
    const url = await readFile(marker, 'utf8')
    assert.equal(url, 'http://127.0.0.1:' + server.httpServer.address().port)
    assert.equal(server.config.plugins.filter(p => p.name === '@inertiajs/vite').length, 1)
    const response = await fetch(url + '/@vite/client', { headers: { Origin: origin } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    assert.equal((await fetch(url + '/' + entry)).status, 200)
    assert.equal((await fetch(url + '/__inertia_ssr', { method: 'POST' })).status, 404)
    assert.equal((await fetch(url + '/public/private.txt')).ok, false)
  } finally {
    await server.close()
  }
  assert.equal(existsSync(marker), false)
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
  assert.equal(settings.server.host, '127.0.0.1')
  assert.equal(settings.server.strictPort, true)
  const custom = await resolveConfig({
    ...config(), server: { port: 5200, cors: false },
  }, 'serve')
  assert.equal(custom.server.port, 5200)
  assert.equal(custom.server.cors, false)
  const client = await resolveConfig({
    ...config(), plugins: [orionis({ entry: 'resources/js/app.tsx' })],
  }, 'build')
  assert.equal(resolve(client.build.rolldownOptions.input), resolve(root, 'resources/js/app.tsx'))
  assert.equal(client.base, '/build/')
  assert.equal(client.publicDir, '')
  assert.equal(client.build.manifest, true)
  assert.equal(client.build.sourcemap, false)
  assert.notEqual(client.server.port, 5212)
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
