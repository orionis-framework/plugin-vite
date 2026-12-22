import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { build, createServer } from 'vite'
import orionis from '@orionis-framework/vite-plugin'

test('template-only images are served in development and emitted under their source keys', async t => {
  const root = await mkdtemp(join(tmpdir(), 'orionis template assets '))
  t.after(() => rm(root, { recursive: true, force: true }))
  const publicPath = join(root, 'public')
  const imageDir = join(root, 'resources/images')
  await mkdir(join(root, 'resources/js'), { recursive: true })
  await mkdir(imageDir, { recursive: true })
  const paths = { root, publicPath, publicUrl: '/static', hotFile: join(root, 'vite.hot'), buildDirectory: 'build' }
  await writeFile(join(root, 'reactor'), 'console.log(' + JSON.stringify(JSON.stringify(paths)) + ')')
  await writeFile(join(root, 'resources/js/app.js'), 'console.log("app")')
  const logo = '<svg xmlns="http://www.w3.org/2000/svg"><title>logo</title></svg>'
  await writeFile(join(imageDir, 'my logo.svg'), logo)
  await writeFile(join(imageDir, 'draft.svg'), 'excluded')
  const config = () => ({
    root, configFile: false, logLevel: 'silent',
    plugins: [orionis({ python: process.execPath, assets: ['./resources/images/**/*.svg', '!resources/images/draft.svg'] })],
  })

  const server = await createServer({ ...config(), server: { port: 0 }, optimizeDeps: { noDiscovery: true } })
  try {
    await server.listen()
    const { baseUrl } = JSON.parse(await readFile(paths.hotFile, 'utf8'))
    const asset = file => fetch(new URL('resources/images/' + file, baseUrl))
    assert.equal(await (await asset('my%20logo.svg')).text(), logo)
    assert.equal((await asset('draft.svg')).status, 403)
    await writeFile(join(imageDir, 'new.svg'), logo)
    const response = await asset('new.svg')
    assert.equal(response.status, 200)
    assert.equal(await response.text(), logo)
  } finally {
    await server.close()
  }

  await build(config())
  const output = join(publicPath, 'build')
  const manifest = JSON.parse(await readFile(join(output, '.vite/manifest.json'), 'utf8'))
  assert.equal(manifest['resources/js/app.js'].isEntry, true)
  for (const name of ['my logo.svg', 'new.svg']) {
    const source = 'resources/images/' + name
    assert.ok(manifest[source].file)
    assert.notEqual(manifest[source].isEntry, true)
    assert.equal(await readFile(join(output, manifest[source].file), 'utf8'), logo)
  }
  assert.equal(manifest['resources/images/draft.svg'], undefined)
})
