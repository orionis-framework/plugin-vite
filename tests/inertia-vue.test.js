import assert from 'node:assert/strict'
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { build, createLogger, createServer } from 'vite'
import orionis from '@orionis-framework/vite-plugin'
import inertiaVue from '@orionis-framework/vite-plugin/inertia-vue'

const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const entry = 'resources/js/app.js'
const bootstrapImport = "import 'virtual:orionis-inertia-vue'"

/** Create a Vue application with a nested page and two imports of the virtual module. */
async function project(t, directory) {
  const root = await mkdtemp(join(packageRoot, '.fixture-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'resources/js')
  await mkdir(join(source, directory, 'Admin'), { recursive: true })
  await writeFile(join(source, 'app.js'), bootstrapImport + "\nimport './side.js'\n")
  await writeFile(join(source, 'side.js'), bootstrapImport + '\n')
  await writeFile(join(source, directory, 'Admin/Users.vue'), '<template><h1>Users</h1></template>')
  return root
}

test('both legacy exports build Vue pages on the public disk selected by Reactor', async t => {
  const root = await project(t, 'Pages')
  const paths = {
    root, publicPath: join(root, 'web'), publicUrl: '/static',
    hotFile: join(root, 'vite.hot'), buildDirectory: 'compiled',
  }
  await writeFile(join(root, 'reactor'), 'console.log(' + JSON.stringify(JSON.stringify(paths)) + ')')
  await build({
    root, configFile: false, logLevel: 'silent',
    plugins: [orionis({ python: process.execPath }), inertiaVue(), vue()],
  })

  const output = join(paths.publicPath, paths.buildDirectory)
  const manifest = JSON.parse(await readFile(join(output, '.vite/manifest.json'), 'utf8'))
  const page = 'resources/js/Pages/Admin/Users.vue'
  assert.equal(manifest[entry].isEntry, true)
  assert.deepEqual(manifest[entry].dynamicImports, [page])
  assert.equal(manifest[page].isDynamicEntry, true)
})

test('a forced cold dependency scan completes for a real app entry', async t => {
  const root = await project(t, 'Pages')
  // This dependency can appear in metadata only after Vite scans the entry.
  await appendFile(join(root, entry), "import '@vue/shared'\n")
  const diagnostics = []
  const logger = createLogger('warn')
  logger.error = logger.warn = message => diagnostics.push(message)
  const cacheDir = join(root, 'cache')
  const vite = await createServer({
    root, cacheDir, configFile: false, customLogger: logger, plugins: [inertiaVue(), vue()],
    appType: 'custom', input: entry, server: { port: 0 },
    optimizeDeps: { force: true, entries: [entry], holdUntilCrawlEnd: false },
  })
  try {
    await vite.listen()
    const deadline = Date.now() + 15_000
    let metadata
    while (!metadata) {
      assert.doesNotMatch(diagnostics.join('\n'), /UNLOADABLE_DEPENDENCY|Failed to run dependency scan|Could not load/i)
      try {
        metadata = JSON.parse(await readFile(join(cacheDir, 'deps/_metadata.json'), 'utf8'))
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
        assert.ok(Date.now() < deadline, 'Timed out waiting for optimizer metadata: ' + diagnostics)
        await new Promise(resolve => setTimeout(resolve, 30))
      }
    }
    for (const id of ['@vue/shared', '@inertiajs/vue3', 'vue']) assert.ok(metadata.optimized[id], id)
  } finally {
    await vite.close()
  }
})

for (const directory of ['Pages', 'pages']) {
  test('the preset builds a single bootstrap and discovers nested pages in ' + directory, async t => {
    const root = await project(t, directory)
    const renderedModules = []
    const capture = {
      name: 'inspect-compiled-modules',
      generateBundle(_, output) {
        for (const chunk of Object.values(output)) {
          if (chunk.type === 'chunk') renderedModules.push(...Object.keys(chunk.modules))
        }
      },
    }
    await build({
      root, configFile: false, logLevel: 'silent', input: entry,
      build: { manifest: true }, plugins: [inertiaVue(), vue(), capture],
    })
    const output = join(root, 'dist')
    const manifest = JSON.parse(await readFile(join(output, '.vite/manifest.json'), 'utf8'))
    const page = 'resources/js/' + directory + '/Admin/Users.vue'
    assert.deepEqual(manifest[entry].dynamicImports, [page])
    assert.equal(manifest[page].isDynamicEntry, true)
    assert.equal(renderedModules.filter(id => id.endsWith('?orionis-inertia-vue.js')).length, 1)
  })
}

test('the dev server serves the client bootstrap from the application and leaves SSR disabled', async t => {
  const root = await project(t, 'Pages')
  const vite = await createServer({
    root, configFile: false, logLevel: 'silent', plugins: [inertiaVue(), vue()], appType: 'custom',
    server: { host: '127.0.0.1', port: 0 }, optimizeDeps: { noDiscovery: true },
  })
  try {
    await vite.listen()
    const origin = 'http://127.0.0.1:' + vite.httpServer.address().port
    const response = await fetch(origin + '/' + entry)
    assert.equal(response.status, 200)
    const source = await response.text()
    const match = source.match(/["']([^"']+\?orionis-inertia-vue\.js)["']/)
    assert.ok(match, source)
    const bootstrap = await fetch(new URL(match[1], origin))
    assert.equal(bootstrap.status, 200)
    const code = await bootstrap.text()
    assert.ok(code.includes('/resources/js/Pages/Admin/Users.vue'), code.slice(0, 600))
    assert.ok(!code.includes('/resources/js/pages/Admin/Users.vue'))
    assert.ok(code.includes('Orionis'))
    assert.equal((await fetch(origin + '/__inertia_ssr', { method: 'POST' })).status, 404)
  } finally {
    await vite.close()
  }
})
