import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const consumer = await mkdtemp(join(tmpdir(), 'orionis-vite-consumer-'))
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))

/** Use the same npm CLI as the caller, including on Windows. */
function npm(cwd, ...args) {
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args, '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd, encoding: 'utf8', windowsHide: true, timeout: 180_000,
  })
}

/** Run imports and compilers outside the source tree and its development dependencies. */
function run(...args) {
  execFileSync(process.execPath, args, { cwd: consumer, stdio: 'inherit', timeout: 60_000, windowsHide: true })
}

try {
  // npm 12 keys the report by package name. Earlier CLIs return an array.
  const report = JSON.parse(npm(root, 'pack', '--json', '--pack-destination', consumer))
  const archive = Array.isArray(report) ? report[0] : report[pkg.name]
  assert.equal(archive.name, '@orionis-framework/vite-plugin')
  assert.equal(archive.version, pkg.version)
  const files = ['package.json', 'README.md', 'README.es.md', 'LICENSE', 'CHANGELOG.md']
  for (const file of await readdir(join(root, 'src'))) {
    if (file.endsWith('.js') || file.endsWith('.d.ts')) files.push('src/' + file)
  }
  assert.deepEqual(archive.files.map(file => file.path).sort(), files.sort())
  const path = join(consumer, archive.filename)
  const bytes = await readFile(path)
  assert.equal(archive.integrity, 'sha512-' + createHash('sha512').update(bytes).digest('base64'))

  await writeFile(join(consumer, 'package.json'), '{"private":true,"type":"module"}')
  npm(consumer, 'install', './' + archive.filename, 'vite@8.4.1')
  for (const file of files) {
    const installed = join(consumer, 'node_modules', pkg.name, file)
    assert.deepEqual(await readFile(installed), await readFile(join(root, file)), file)
  }
  run('--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    import orionis from '@orionis-framework/vite-plugin'
    import { createTranslator } from '@orionis-framework/vite-plugin/i18n'
    assert.equal(orionis().name, 'orionis')
    assert.equal(createTranslator(() => null).trans('ui.title'), 'ui.title')
    await assert.rejects(import('@inertiajs/vite'), { code: 'ERR_MODULE_NOT_FOUND' })
  `)
  const typescript = Number(process.versions.node.split('.')[0]) >= 24 ? '7.1.2' : '5.9.3'
  npm(consumer, 'install', '@inertiajs/vite@3.12.0', 'typescript@' + typescript, '@types/node@22')
  run('--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    import inertia from '@orionis-framework/vite-plugin/inertia'
    import vue from '@orionis-framework/vite-plugin/inertia-vue'
    assert.ok(vue().some(plugin => plugin.name === 'orionis:inertia-vue'))
    assert.ok(inertia().some(plugin => plugin.name === 'orionis:inertia'))
  `)
  const inputs = ['consumer.ts', 'i18n-consumer.ts']
  for (const input of inputs) await copyFile(join(root, 'tests', input), join(consumer, input))
  for (const [module, resolution] of [['NodeNext', 'NodeNext'], ['ESNext', 'Bundler']]) {
    run('node_modules/typescript/bin/tsc', '--strict', '--noEmit', '--target', 'esnext', '--module', module,
      '--moduleResolution', resolution, '--noUncheckedSideEffectImports', ...inputs)
  }

  const digest = createHash('sha256').update(bytes).digest('hex')
  if (process.argv[2]) {
    const output = resolve(process.argv[2])
    await mkdir(output, { recursive: true })
    await copyFile(path, join(output, archive.filename))
    await writeFile(join(output, 'SHA256SUMS.txt'), digest + '  ' + archive.filename + '\n')
  }
  console.log('Verified', archive.filename, files.length, 'files, TypeScript', typescript, 'SHA-256', digest)
} finally {
  await rm(consumer, { recursive: true, force: true, maxRetries: 3 })
}
