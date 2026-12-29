import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import orionis from '@orionis-framework/vite-plugin'
import { createTranslator } from '@orionis-framework/vite-plugin/i18n'
import inertia from '@orionis-framework/vite-plugin/inertia'
import vue from '@vitejs/plugin-vue'
import { build, createServer } from 'vite'

const run = promisify(execFile)
const fixtures = fileURLToPath(new URL('./', import.meta.url))
const framework = resolve(process.env.ORIONIS_FRAMEWORK_PATH ?? join(fixtures, '../../../framework'))
const python = process.env.ORIONIS_PYTHON ?? join(framework, '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const entry = 'resources/js/app.ts'
const page = 'resources/js/Pages/Home.vue'

/** Set the same paths for the Reactor subprocess and the application rendering its output. */
function environment(t, root) {
  const source = process.env.ORIONIS_PYTHON && !process.env.ORIONIS_FRAMEWORK_PATH ? undefined : framework
  const settings = {
    PYTHONPATH: [root, source].filter(Boolean).join(delimiter),
    PYTHONUTF8: '1',
    PYTHONDONTWRITEBYTECODE: '1',
    ORIONIS_FRAMEWORK_PATH: source,
    ORIONIS_FRAMEWORK_VERSION: process.env.ORIONIS_FRAMEWORK_VERSION ?? '1.24.0',
    APP_ENV: 'DEVELOPMENT',
    APP_DEBUG: 'true',
    PUBLIC_PATH: 'custom/public',
    PUBLIC_URL: '/media',
    APP_FALLBACK_LOCALE: 'en',
    ORIONIS_VITE_BUILD_DIRECTORY: 'nested/client',
    ORIONIS_VITE_HOT_FILE: 'storage/framework/vite.hot',
    ORIONIS_VITE_MANIFEST_FILENAME: 'metadata/assets.json',
    ORIONIS_VITE_DEV_ORIGIN: undefined,
    ORIONIS_SERVE_VITE_ORIGIN: undefined,
    INERTIA_DEV_ORIGIN: undefined,
    INERTIA_ENTRY: entry,
  }
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
    t.after(() => {
      if (previous === undefined) delete process.env[key]
      else process.env[key] = previous
    })
  }
}

/** Start from the same Python entry point as a generated Orionis application. */
async function application(t) {
  const root = await mkdtemp(join(fixtures, '.fixture-'))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }))
  environment(t, root)
  await mkdir(join(root, 'bootstrap'))
  await copyFile(join(fixtures, 'app.py'), join(root, 'bootstrap/app.py'))
  await writeFile(join(root, 'reactor'), 'from orionis.console.cli import main\nraise SystemExit(main())\n')
  return root
}

/** Run the real application in a fresh interpreter to avoid cross-request caches. */
async function render(root, mode, debug) {
  const { stdout } = await run(python, ['-B', 'bootstrap/app.py', mode], {
    cwd: root, windowsHide: true, timeout: 45_000,
    env: { ...process.env, APP_DEBUG: String(debug) },
  })
  return JSON.parse(stdout)
}

test('translate the public Orionis catalog with the same substitutions and plural forms as Python', async t => {
  const root = await application(t)
  const languages = join(root, 'resources/lang')
  for (const locale of ['en', 'es']) await mkdir(join(languages, locale), { recursive: true })
  await writeFile(join(languages, 'en/ui.json'), '{"save":"Save"}')
  await writeFile(join(languages, 'es/admin.json'), '{"internal":"Private"}')
  await writeFile(join(languages, 'es/ui.json'), JSON.stringify({
    greeting: 'Hola, :Name',
    count: '{0} Sin mensajes|{1} Un mensaje|[2,*] :count mensajes',
  }))
  const { catalog, greeting, counts } = await render(root, 'i18n', false)
  const translator = createTranslator(() => catalog)
  assert.equal(translator.locale(), 'es')
  assert.deepEqual(translator.locales(), ['en', 'es'])
  assert.equal(translator.trans('ui.save'), 'Save')
  assert.equal(translator.trans('admin.internal'), 'admin.internal')
  assert.equal(translator.trans('ui.greeting', { name: 'élena' }), greeting)
  assert.deepEqual([0, 1, 15].map(n => translator.choice('ui.count', n)), counts)
})

/** Exercise native Inertia page discovery alongside an ordinary template entry. */
async function client(root, native) {
  await mkdir(join(root, 'resources/js/Pages'), { recursive: true })
  await writeFile(join(root, 'resources/js/style.css'), 'body { color: green }')
  const main = native
    ? "import { createInertiaApp } from '@inertiajs/vue3'\ncreateInertiaApp({ pages: './Pages' })"
    : "console.log('Orionis')"
  await writeFile(join(root, entry), "import './style.css'\n" + main)
  if (native) await writeFile(join(root, page), '<template><main>Orionis</main></template>')
}

for (const mode of ['jinja', 'inertia']) {
  test(`Orionis renders the ${mode} build and discovers the live Vite server`, async t => {
    const native = mode === 'inertia'
    const root = await application(t)
    await client(root, native)
    const config = () => ({
      root, configFile: false, logLevel: 'silent', cacheDir: join(root, '.vite'),
      plugins: native ? [inertia({ python }), vue()] : [orionis({ input: entry, python })],
    })
    await build(config())
    const output = join(root, 'custom/public/nested/client')
    const manifestPath = native
      ? join(root, 'storage/inertia/client/manifest.json')
      : join(output, 'metadata/assets.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const marker = join(root, 'storage/framework/vite.hot')
    const server = await createServer({ ...config(), server: { port: 0 } })
    try {
      await server.listen()
      const origin = 'http://127.0.0.1:' + server.httpServer.address().port
      assert.ok(existsSync(marker))
      await t.test('discover the marker and serve the entry in debug mode', async () => {
        const live = await render(root, mode, true)
        assert.ok(live.tags.includes(`src="${origin}/@vite/client"`))
        assert.ok(live.tags.includes(`src="${origin}/${entry}"`))
        assert.equal(live.version, native ? '' : null)
        const response = await fetch(`${origin}/${entry}`, { signal: AbortSignal.timeout(10_000) })
        assert.equal(response.status, 200)
        assert.match(response.headers.get('content-type'), /javascript/)
        await response.text()
      })
      await t.test('ignore the live marker and validate the release when debug is disabled', async () => {
        const release = await render(root, mode, false)
        const base = native ? '/build/' : '/media/nested/client/'
        const chunk = manifest[entry]
        assert.ok(release.tags.includes(`src="${base}${chunk.file}"`))
        assert.ok(release.tags.includes(`href="${base}${chunk.css[0]}"`))
        assert.ok(!release.tags.includes(origin))
        assert.match(release.version, /^[a-f0-9]{64}$/)
        assert.ok(existsSync(join(output, chunk.file)))
        assert.ok(existsSync(join(output, chunk.css[0])))
        if (native) assert.ok(release.files.includes(manifest[page].file))
      })
    } finally {
      await server.close()
    }
    assert.equal(existsSync(marker), false)
  })
}
