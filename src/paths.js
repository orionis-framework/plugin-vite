import { execFile } from 'node:child_process'
import { existsSync, lstatSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)

/** Normalize project paths before applying the framework's POSIX path rules. */
export function relativePath(value) {
  if (typeof value !== 'string' || !value || /[\0-\x1f\x7f\ud800-\udfff%?#:]/u.test(value)) {
    throw new Error('Expected a relative Orionis asset path')
  }
  const path = value.replaceAll('\\', '/').replace(/^\.\//, '')
  if (path.split('/').some(part => !part || /[. ]$/.test(part))) {
    throw new Error('Expected an asset path inside its configured directory')
  }
  return path
}

/** Keep hidden outputs out of the public asset list that Orionis validates. */
export function publicAssetPath(name) {
  const path = relativePath(name)
  if (path !== name || path.startsWith('.') || path.includes('/.')) {
    throw new Error('Expected a public Orionis asset path without hidden segments')
  }
  return path
}

/** Refuse redirected parents, linked files and outputs outside the application. */
export function checkOutput(application, destination, file = false) {
  const path = relative(application, destination)
  if (!path || !containsPath(application, destination)) {
    throw new Error('Orionis output must stay inside the application')
  }
  let current = application
  for (const part of path.split(sep)) {
    current = join(current, part)
    const info = lstatSync(current, { throwIfNoEntry: false })
    if (!info) return
    const leaf = file && !relative(current, destination)
    if (leaf ? !info.isFile() || info.nlink !== 1 : !info.isDirectory()) {
      throw new Error('Orionis output must use regular files and directories without links')
    }
  }
}

/** Match the public disk URL accepted by Orionis without normalizing away traversal. */
function publicPrefix(value) {
  const error = new Error('Expected a root-relative or HTTP(S) publicUrl from reactor vite:paths')
  if (typeof value !== 'string' || /[\s\0-\x1f\x7f?#\\%]/.test(value)) throw error
  const origin = /^https?:\/\/[^/]+/i.exec(value)?.[0]
  if (origin && (origin.includes('@') || !URL.canParse(origin))) throw error
  const suffix = origin ? value.slice(origin.length) : value
  if ((!origin && !suffix.startsWith('/')) || suffix.startsWith('//')) throw error
  const path = suffix.slice(1).replace(/\/+$/, '')
  if (path && relativePath(path) !== path) throw error
  return value
}

/** Prefer the project interpreter, then the active environment and the system Python. */
function pythonExecutable(root) {
  const binary = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'
  const environments = [join(root, '.venv'), process.env.VIRTUAL_ENV].filter(Boolean)
  for (const environment of environments) {
    const executable = join(environment, binary)
    if (existsSync(executable)) return executable
  }
  return process.platform === 'win32' ? 'python' : 'python3'
}

/** Query Reactor for the public disk and validate its build and marker paths. */
export async function reactorPaths(root, python) {
  const { stdout } = await execute(python ?? pythonExecutable(root), [
    join(root, 'reactor'), 'vite:paths', '--json',
  ], { cwd: root, windowsHide: true, timeout: 30_000 })
  let paths
  try {
    paths = JSON.parse(stdout.trim())
  } catch (cause) {
    throw new Error('Expected JSON from reactor vite:paths --json', { cause })
  }
  for (const field of ['root', 'publicPath', 'hotFile']) {
    if (typeof paths?.[field] !== 'string' || !isAbsolute(paths[field]) ||
        paths[field].includes('\0') || paths[field].split(sep).includes('..')) {
      throw new Error('Expected an absolute ' + field + ' from reactor vite:paths')
    }
  }
  if (relative(root, paths.root) && relative(realpathSync(root), paths.root)) {
    throw new Error('Reactor must report the same application root, separate from the public disk')
  }
  if (containsPath(paths.publicPath, paths.hotFile) || containsPath(paths.hotFile, paths.publicPath)) {
    throw new Error('Keep the Orionis hot file separate from the public disk')
  }
  checkOutput(paths.root, paths.publicPath)
  checkOutput(paths.root, paths.hotFile, true)
  return {
    ...paths,
    publicUrl: publicPrefix(paths.publicUrl),
    buildDirectory: relativePath(paths.buildDirectory ?? 'build'),
    manifestFilename: relativePath(paths.manifestFilename ?? '.vite/manifest.json'),
  }
}

/** Check whether a path is the directory itself or one of its descendants. */
export function containsPath(directory, file) {
  const path = relative(directory, file)
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path))
}
