import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { link, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { runInNewContext } from 'node:vm'
import { build, createServer } from 'vite'
import orionis from '@orionis-framework/vite-plugin'

const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const entry = 'resources/js/app.js'

/** Create an isolated template project with a local Reactor stand-in. */
async function fixture(t, overrides = {}) {
  const root = await mkdtemp(join(packageRoot, '.fixture-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const paths = {
    root, publicPath: join(root, 'web public'), publicUrl: '/site/media',
    hotFile: join(root, 'runtime', 'vite.hot'), buildDirectory: 'build', ...overrides,
  }
  // Use Node as a stand-in for Python to check the actual subprocess argv and cwd.
  await writeFile(join(root, 'reactor'), [
    'const assert = require("node:assert/strict")',
    'assert.deepEqual(process.argv.slice(2), ["vite:paths", "--json"])',
    'assert.equal(process.cwd(), ' + JSON.stringify(root) + ')',
    'console.log(' + JSON.stringify(JSON.stringify(paths)) + ')',
  ].join('\n'))
  await writeFile(join(root, 'package.json'), '{"type":"commonjs"}')
  await mkdir(dirname(join(root, entry)), { recursive: true })
  await writeFile(join(root, entry), 'import "./style.css"; console.log("hello Vite")')
  await writeFile(join(root, 'resources/js/second.js'), 'console.log("second entry")')
  await writeFile(join(root, 'resources/js/style.css'), 'body {color: red}')
  await writeFile(join(root, 'resources/js/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
  return paths
}

test('build emits both entries and CSS to the configured Orionis public disk', async t => {
  const paths = await fixture(t)
  const plugin = orionis({ input: [entry, 'resources/js/second.js'], python: process.execPath })
  await build({ root: paths.root, configFile: false, plugins: [plugin], logLevel: 'silent' })
  const output = join(paths.publicPath, 'build')
  const manifest = JSON.parse(await readFile(join(output, '.vite/manifest.json'), 'utf8'))
  assert.equal(manifest[entry].isEntry, true)
  assert.equal(manifest['resources/js/second.js'].isEntry, true)
  assert.ok(existsSync(join(output, manifest[entry].file)))
  assert.ok(existsSync(join(output, manifest[entry].css[0])))
  assert.equal(existsSync(paths.hotFile), false)
})

test('build a React TSX template entry from vite.config.ts with a typed source alias', async t => {
  const paths = await fixture(t)
  const input = 'resources/js/app.tsx'
  await writeFile(join(paths.root, 'vite.config.ts'), [
    "import { defineConfig } from 'vite'",
    "import react from '@vitejs/plugin-react'",
    "import orionis, { type OrionisOptions } from '../src/index.js'",
    `const options: OrionisOptions = { input: '${input}', python: process.execPath, refresh: true }`,
    'export default defineConfig({ plugins: [orionis(options), react()] })',
  ].join('\n'))
  await writeFile(join(paths.root, 'resources/js/title.ts'), 'export const title: string = "Orionis TSX"')
  await writeFile(join(paths.root, input), [
    "import { title } from '@/title'",
    'const label: string = title',
    'console.log(<h1>{label}</h1>)',
  ].join('\n'))
  await build({
    root: paths.root, logLevel: 'silent',
    build: { rolldownOptions: { output: { format: 'iife' } } },
  })
  const output = join(paths.publicPath, 'build')
  const manifest = JSON.parse(await readFile(join(output, '.vite/manifest.json'), 'utf8'))
  assert.equal(manifest[input].isEntry, true)
  const code = await readFile(join(output, manifest[input].file), 'utf8')
  const elements = []
  runInNewContext(code, { console: { log: value => elements.push(value) } })
  assert.equal(elements[0].type, 'h1')
  assert.equal(elements[0].props.children, 'Orionis TSX')
})

test('join build paths without duplicating separators or altering the URL scheme', async t => {
  for (const [publicUrl, expected] of [
    ['/', '/build/'],
    ['/media///', '/media/build/'],
    ['https://static.example.org/files/', 'https://static.example.org/files/build/'],
  ]) {
    const { root } = await fixture(t, { publicUrl })
    const plugin = orionis({ python: process.execPath })
    const config = await plugin.config({ root }, { command: 'build' })
    assert.equal(config.base, expected)
  }
})

test('Reactor supplies the build and manifest paths used by the client', async t => {
  const paths = await fixture(t, { buildDirectory: 'web/assets', manifestFilename: 'metadata/vite.json' })
  const vite = await build({
    root: paths.root, configFile: false, logLevel: 'silent',
    plugins: [orionis({ python: process.execPath })],
  })
  const output = join(paths.publicPath, paths.buildDirectory)
  const manifest = JSON.parse(await readFile(join(output, 'metadata/vite.json'), 'utf8'))
  assert.equal(manifest[entry].isEntry, true)
  assert.ok(vite.output.some(chunk => chunk.fileName === manifest[entry].file))
  assert.equal(existsSync(join(output, '.vite/manifest.json')), false)
})

test('vite build --ssr uses a private output and an explicit CLI entry takes precedence', async t => {
  const paths = await fixture(t)
  const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
  const run = (...args) => promisify(execFile)(process.execPath, [vite, 'build', ...args], {
    cwd: paths.root, windowsHide: true, timeout: 45_000,
  })
  await writeFile(join(paths.root, 'vite.config.mjs'), [
    "import orionis from '../src/index.js'",
    "export default { plugins: [orionis({ ssr: 'resources/js/ssr.js', python: process.execPath })] }",
  ].join('\n'))
  for (const name of ['ssr', 'alternate']) {
    await writeFile(join(paths.root, 'resources/js/' + name + '.js'), 'export const render = () => "' + name + '-only"')
  }
  await run()
  const output = join(paths.publicPath, 'build')
  const manifestPath = join(output, '.vite/manifest.json')
  const clientManifest = await readFile(manifestPath, 'utf8')
  const clientAsset = join(output, JSON.parse(clientManifest)[entry].file)
  const clientBytes = await readFile(clientAsset)
  const ssrOut = join(paths.root, 'bootstrap/ssr')
  assert.equal(existsSync(ssrOut), false)
  for (const name of ['ssr', 'alternate']) {
    await run('--ssr', ...(name === 'alternate' ? ['resources/js/alternate.js'] : []))
    const [bundle] = await readdir(ssrOut)
    assert.match(bundle, new RegExp('^' + name + '\\.'))
    assert.ok((await readFile(join(ssrOut, bundle), 'utf8')).includes(name + '-only'))
    assert.equal(await readFile(manifestPath, 'utf8'), clientManifest)
    assert.deepEqual(await readFile(clientAsset), clientBytes)
  }
})

test('the source alias supports @ui and preserves object or ordered regex aliases', async t => {
  const paths = await fixture(t)
  const js = join(paths.root, 'resources/js')
  const ui = join(paths.root, 'ui')
  await mkdir(ui)
  for (const [root, value] of [[js, 'default source'], [ui, 'custom source']]) {
    await writeFile(join(root, 'source.js'), 'export default "' + value + '"')
  }
  await writeFile(join(js, 'app.js'), "import a from '@/source.js'; import b from '@ui/source.js'; console.log(a, b)")
  for (const [alias, expected] of [
    [{ '@ui': ui }, 'default source'],
    [{ '@': ui, '@ui': js }, 'custom source'],
    [[{ find: /^@\/source\.js$/, replacement: join(ui, 'source.js') }, { find: '@ui', replacement: js }], 'custom source'],
  ]) {
    const result = await build({
      root: paths.root, configFile: false, logLevel: 'silent', resolve: { alias },
      plugins: [orionis({ python: process.execPath })],
      build: { write: false, minify: false, rolldownOptions: { output: { format: 'iife' } } },
    })
    const { code } = result.output.find(chunk => chunk.type === 'chunk' && chunk.isEntry)
    const calls = []
    runInNewContext(code, { console: { log: (...args) => calls.push(args) } })
    assert.deepEqual(calls, [[expected, expected === 'custom source' ? 'default source' : 'custom source']])
  }
})

test('dev advertises its listening port and base, refreshes the marker and cleans up', async t => {
  const paths = await fixture(t)
  const vite = await createServer({
    root: paths.root, base: '/ui/', configFile: false, logLevel: 'silent',
    plugins: [orionis({ python: process.execPath })],
    server: { host: '0.0.0.0', port: 0 },
  })
  try {
    await vite.listen()
    const marker = JSON.parse(await readFile(paths.hotFile, 'utf8'))
    assert.equal(marker.schema, 1)
    assert.equal(marker.baseUrl, 'http://127.0.0.1:' + vite.httpServer.address().port + '/ui/')
    assert.deepEqual(marker.entries, [entry])
    assert.equal((await fetch(new URL('@vite/client', marker.baseUrl))).status, 200)
    assert.equal((await fetch(new URL(entry, marker.baseUrl))).status, 200)
    const imageModule = await fetch(new URL('resources/js/logo.svg?import&no-inline', marker.baseUrl))
    assert.equal(imageModule.status, 200)
    const imageSource = await imageModule.text()
    assert.ok(imageSource.includes(marker.baseUrl + 'resources/js/logo.svg'), imageSource)
    assert.ok(vite.config.server.fs.strict)
    assert.ok(!vite.config.server.fs.allow.includes(paths.root.replaceAll('\\', '/')))
    const start = (await stat(paths.hotFile)).mtimeMs
    const until = Date.now() + 8_000
    while ((await stat(paths.hotFile)).mtimeMs <= start && Date.now() < until) {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok((await stat(paths.hotFile)).mtimeMs > start)
  } finally {
    await vite.close()
  }
  assert.equal(existsSync(paths.hotFile), false)
})

test('a closing server leaves the marker published by its replacement', async t => {
  const paths = await fixture(t)
  const start = async () => {
    const vite = await createServer({
      root: paths.root, configFile: false, logLevel: 'silent',
      plugins: [orionis({ python: process.execPath })],
      server: { port: 0 }, optimizeDeps: { noDiscovery: true },
    })
    await vite.listen()
    return vite
  }
  const first = await start()
  let second
  try {
    const previous = JSON.parse(await readFile(paths.hotFile, 'utf8'))
    second = await start()
    await first.close()
    const current = JSON.parse(await readFile(paths.hotFile, 'utf8'))
    assert.notEqual(current.instance, previous.instance)
    assert.equal(new URL(current.baseUrl).port, String(second.httpServer.address().port))
  } finally {
    await first.close()
    await second?.close()
  }
  assert.equal(existsSync(paths.hotFile), false)
})

test('invalid input paths are rejected before starting Vite', () => {
  assert.throws(() => orionis([]))
  assert.throws(() => orionis('../config/secrets.js'))
  assert.throws(() => orionis('/absolute/app.js'))
  assert.doesNotThrow(() => orionis('resources/js/main.js'))
  assert.doesNotThrow(() => orionis(['resources/js/app.js', 'resources/js/admin.js']))
  for (const path of ['app%20.js', 'app\n.js', 'dir./app.js', 'dir /app.js', 'app.js ', 'dir/\ud800.js']) {
    assert.throws(() => orionis(path))
    assert.throws(() => orionis({ ssr: path }))
  }
  assert.doesNotThrow(() => orionis('resources\\js\\mi página 🌌.js'))
})

test('reject inconsistent Reactor URLs and output paths before Vite writes files', async t => {
  for (const overrides of [
    { publicPath: packageRoot }, { hotFile: join(packageRoot, 'vite.hot') },
    { buildDirectory: '../outside' }, { manifestFilename: 'file%20name.json' },
    ...['//static.test', 'https://user@static.test', '/public/../private', '/a b', '/build?x'].map(publicUrl => ({ publicUrl })),
  ]) {
    const { root } = await fixture(t, overrides)
    const plugin = orionis({ python: process.execPath })
    await assert.rejects(plugin.config({ root }, { command: 'build' }), /inside|relative|separate/)
  }
})

test('keep development markers private and reject redirected output paths', async t => {
  const paths = await fixture(t)
  const { root, publicPath, hotFile } = paths
  const configure = () => orionis({ python: process.execPath }).config({ root }, { command: 'build' })
  await mkdir(publicPath)
  await symlink(publicPath, dirname(hotFile), 'junction')
  await assert.rejects(configure(), /without links/)
  await rm(dirname(hotFile), { recursive: true })
  await mkdir(dirname(hotFile))
  await link(join(root, entry), hotFile)
  await assert.rejects(configure(), /without links/)
  await rm(hotFile)
  await symlink(dirname(hotFile), join(publicPath, 'build'), 'junction')
  await assert.rejects(configure(), /without links/)
  assert.equal(existsSync(hotFile), false)
})

test('reject public assets hidden from the framework and oversized manifests', async t => {
  const { root } = await fixture(t)
  const plugin = orionis({ python: process.execPath })
  const { build: { outDir: dir } } = await plugin.config({ root }, { command: 'build' })
  const verify = bundle => plugin.generateBundle.handler({ dir }, bundle)
  assert.throws(() => verify({ 'assets/.private/app.js': {} }), /hidden/)
  assert.throws(() => verify({ '.vite/manifest.json': { source: Buffer.alloc(8 * 1024 * 1024 + 1) } }), /8 MiB/)
  assert.doesNotThrow(() => verify({ '.vite/manifest.json': { source: '{}' } }))
})

test('validate the dev origin and path before registering the listening event', async t => {
  const { root } = await fixture(t)
  const plugin = orionis({ python: process.execPath })
  await plugin.config({ root }, { command: 'serve' })
  const configure = (origin, base = '/') => plugin.configureServer({ config: { base, server: { origin } } })
  for (const origin of ['http://0.0.0.0:5173', 'http://user@localhost', 'https://localhost?', 'ftp://localhost']) {
    assert.throws(() => configure(origin), /server\.origin/)
  }
  assert.throws(() => configure(undefined, '//other.test/'))
  assert.throws(() => configure(undefined, '/foo%20bar/'))
})

test('reject an oversized UTF-8 hot file without replacing the active marker', async t => {
  const { root, hotFile } = await fixture(t)
  await mkdir(dirname(hotFile))
  await writeFile(hotFile, 'current')
  const input = Array.from({ length: 500 }, (_, i) => 'resources/js/' + 'é'.repeat(70) + i + '.js')
  const server = await createServer({
    root, configFile: false, logLevel: 'silent', server: { port: 0 },
    plugins: [orionis({ python: process.execPath, input })], optimizeDeps: { noDiscovery: true },
  })
  try {
    await assert.rejects(server.listen(), /64 KiB/)
    assert.equal(await readFile(hotFile, 'utf8'), 'current')
  } finally {
    await server.close()
  }
})

/** Wait up to five seconds for an asynchronous watcher event. */
async function waitFor(check, description) {
  const deadline = Date.now() + 5_000
  while (!check()) {
    assert.ok(Date.now() < deadline, 'Timed out waiting for ' + description)
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

const customRefresh = ['resources\\views\\nested\\**', 'routes/admin/u?er*.{py,stub}', '!routes/admin/users.py']

for (const refresh of [true, false, undefined, customRefresh]) {
  test('backend file changes with refresh ' + String(refresh), async t => {
    const paths = await fixture(t)
    const files = ['resources/views/nested/form.html', 'resources/lang/es/messages.json', 'routes/admin/users.py']
    const unrelated = [
      'routes/__pycache__/users.py', 'runtime/cache/compiled.jinja', 'resources/js/Page.vue',
      'resources/js/theme.css', 'resources/js/helpers.js', 'resources/views-other/form.j2',
    ]
    const watchedFiles = refresh ? [...files, ...unrelated] : files
    for (const file of watchedFiles) {
      await mkdir(dirname(join(paths.root, file)), { recursive: true })
    }
    const seen = []
    const payloads = []
    const options = { python: process.execPath }
    if (refresh !== undefined) options.refresh = refresh
    const probe = {
      name: 'observe-vite-file-events',
      hotUpdate({ type, file }) {
        if (this.environment.name === 'client') seen.push({ type, file: resolve(file) })
      },
    }
    const vite = await createServer({
      root: paths.root, configFile: false, logLevel: 'silent', plugins: [orionis(options), probe],
      server: { port: 0 }, optimizeDeps: { noDiscovery: true },
    })
    try {
      await vite.listen()
      const hot = vite.environments.client.hot
      const send = hot.send.bind(hot)
      t.mock.method(hot, 'send', (...args) => {
        payloads.push(args[0])
        return send(...args)
      })
      await waitFor(() => {
        const watched = new Set(Object.keys(vite.watcher.getWatched()).map(path => resolve(path)))
        return watchedFiles.every(file => watched.has(dirname(join(paths.root, file))))
      }, 'the Vite watcher to finish scanning backend source directories')

      /** Apply a filesystem edit and verify the resulting backend reload count. */
      async function change(file, event, operation, expected) {
        const before = seen.length
        const start = payloads.length
        const absolute = join(paths.root, file)
        await operation(absolute)
        await waitFor(() => seen.slice(before).some(hit => hit.type === event && hit.file === absolute), file + ' ' + event)
        // An HTML notification scoped to /resources/views/... does not reload /formulario.
        const pageReload = message => message.type === 'full-reload'
          && (!message.path || message.path === '*' || message.path === '/formulario')
        if (expected) {
          await waitFor(() => payloads.slice(start).some(pageReload), file + ' page reload')
        }
        // Observe a full debounce interval to catch duplicate or unexpected reloads.
        await new Promise(resolve => setTimeout(resolve, 100))
        const reloads = payloads.slice(start).filter(message => message.type === 'full-reload')
        const backendReloads = reloads.filter(pageReload)
        assert.equal(backendReloads.length, expected, JSON.stringify({ file, event, seen: seen.slice(before), reloads }))
        if (expected) assert.equal(backendReloads[0].path, '*')
      }
      for (const file of files) {
        const expected = refresh === true || (refresh === customRefresh && file === files[0]) ? 1 : 0
        await change(file, 'create', path => writeFile(path, 'first'), expected)
        await change(file, 'update', path => writeFile(path, 'second'), expected)
        if (file === files[0] && expected) {
          // A delayed OS notification for the saved version arrives after the first reload.
          await change(file, 'update', path => vite.watcher.emit('change', path), 0)
        }
        await change(file, 'delete', path => rm(path), expected)
      }
      if (refresh) {
        for (const file of unrelated) {
          await change(file, 'create', path => writeFile(path, 'source'), 0)
        }
        await change('resources/views/nested/partial.jinja2', 'create', path => writeFile(path, '{{ title }}'), 1)
      }
      if (refresh === customRefresh) {
        await change('resources/views/nested/partial.tmpl', 'create', path => writeFile(path, 'new template'), 1)
        await change('routes/admin/user_new.stub', 'create', path => writeFile(path, 'custom route'), 1)
      }
    } finally {
      await vite.close()
    }
  })
}
