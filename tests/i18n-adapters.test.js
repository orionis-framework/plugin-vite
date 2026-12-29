import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createInertiaApp as createReactApp } from '@inertiajs/react'
import { createInertiaApp as createVueApp } from '@inertiajs/vue3'
import { useTranslations as useReactTranslations } from '@orionis-framework/vite-plugin/i18n/react'
import { useTranslations as useVueTranslations } from '@orionis-framework/vite-plugin/i18n/vue'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { renderToString as renderReact } from 'react-dom/server'
import { build } from 'vite'
import { renderToString as renderVue } from 'vue/server-renderer'

/** Render successive requests in one process, including an error page without shared props. */
async function verifyPages(render) {
  const page = { component: 'Home', url: '/', version: null }
  for (const [locale, line] of [['en', 'Hello'], ['es', 'Hola']]) {
    const i18n = { locale, locales: ['en', 'es'], messages: { 'ui.hello': line + ' :name' } }
    const { body } = await render({ ...page, props: { i18n } })
    assert.ok(body.includes(line + ' Ada'), body)
  }
  const { body } = await render({ ...page, props: {} })
  assert.ok(body.includes('ui.hello'), body)
}

test('React reads the Inertia context on each server render', async () => {
  function Home() {
    const { __ } = useReactTranslations()
    return __('ui.hello', { name: 'Ada' })
  }
  const app = await createReactApp({ resolve: () => Home })
  await verifyPages(page => app(page, renderReact))
})

test('Vue reads the Inertia page from setup on each server render', async () => {
  const Home = {
    setup() {
      const { __ } = useVueTranslations()
      return () => __('ui.hello', { name: 'Ada' })
    },
  }
  const app = await createVueApp({ resolve: () => Home })
  await verifyPages(page => app(page, renderVue))
})

test('Vite compiles the installed Svelte adapter with the Inertia page for SSR', async t => {
  const source = fileURLToPath(new URL('../', import.meta.url))
  const root = await mkdtemp(join(source, '.fixture-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  // A linked dependency masks SSR externalization errors in a published package.
  const plugin = join(root, 'node_modules/@orionis-framework/vite-plugin')
  await mkdir(plugin, { recursive: true })
  await cp(join(source, 'package.json'), join(plugin, 'package.json'))
  await cp(join(source, 'src'), join(plugin, 'src'), { recursive: true })
  await writeFile(join(root, 'package.json'), '{"type":"module"}')
  await writeFile(join(root, 'Home.svelte'), [
    '<script>',
    "import { useTranslations } from '@orionis-framework/vite-plugin/i18n/svelte'",
    'const { __ } = useTranslations()',
    '</script>',
    "{__('ui.hello', { name: 'Ada' })}",
  ].join('\n'))
  await writeFile(join(root, 'app.js'), [
    "import { createInertiaApp } from '@inertiajs/svelte'",
    "import { render } from 'svelte/server'",
    "import * as Home from './Home.svelte'",
    'const app = await createInertiaApp({ resolve: () => Home })',
    'export default page => app(page, render)',
  ].join('\n'))
  const built = await build({
    root, configFile: false, logLevel: 'silent', plugins: [svelte()],
    build: { ssr: 'app.js' },
  })
  const entry = built.output.find(chunk => chunk.isEntry)
  const { default: render } = await import(pathToFileURL(join(root, 'dist', entry.fileName)).href)
  await verifyPages(render)
})
