# Orionis Vite integration

This repository contains the Orionis Vite plugin for Node.js and the optional
Python provider for Jinja templates. The server-side rendering model determines
which export to use.

| Application | Vite export | Python integration |
| --- | --- | --- |
| Native Inertia pages in Orionis 1.19 | `@orionis-framework/vite-plugin/inertia` | Built into Orionis |
| Jinja templates | `@orionis-framework/vite-plugin` | `orionis-vite` with `ViteServiceProvider` |
| Client-rendered Inertia with the provider's Vue preset | Default export plus `@orionis-framework/vite-plugin/inertia-vue` | `orionis-vite` and an application that serves Inertia pages |

Choose one integration per Vite project. Both use
`storage/framework/vite.hot` by default, but the native integration writes
a loopback origin and the Python provider expects a JSON document. Each
integration also uses a different browser build directory.

## Native Inertia

The native starter includes Vite, the official Inertia transforms and the
selected client adapter. For Vue, the complete `vite.config.ts` is as follows.

```ts
import { defineConfig } from 'vite'
import orionis from '@orionis-framework/vite-plugin/inertia'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [orionis(), vue()],
})
```

Run `uv run orionis serve` from the configured starter's application root.
In local development, Orionis can prepare the locked client before starting
the HTTP workers. To enable hot module replacement, run `npm run dev` in a
second terminal after installing the client dependencies.

The native browser build writes assets to `public/build/assets/` and a
manifest to `public/build/.vite/manifest.json`. Build the optional private
renderer with `npm run build:ssr`. Both builds run with Node.js alone.
See the [native Inertia guide](node/README.md#native-inertia) for the Vue,
React and Svelte dependencies, nested clients and deployment settings.

## Jinja templates

Install the [Python provider](python/README.md) in the application's Python
environment. Register it in the bootstrap before calling `app.create()`.

```python
from orionis_vite import ViteServiceProvider

app.withProviders(ViteServiceProvider)
```

Use the default export in `vite.config.js` to select template entries.

```js
import { defineConfig } from 'vite'
import orionis from '@orionis-framework/vite-plugin'

export default defineConfig({
  plugins: [
    orionis({
      input: ['resources/css/app.css', 'resources/js/app.js'],
      refresh: true,
    }),
  ],
})
```

Render the corresponding tags in the Jinja document head.

```jinja
{{ vite(['resources/css/app.css', 'resources/js/app.js']) }}
```

The plugin invokes `python reactor vite:paths --json` with the selected
interpreter to locate the application's public disk, manifest and development
marker. The default build directory is `storage/app/public/build/`. See the
[provider configuration](python/README.md#configure-paths) and the
[Node plugin options](node/README.md#jinja-templates-with-the-python-provider)
for custom paths, static assets, template reloads and the Vue preset.

## Verify a checkout

Use Node.js 22.12 or later for the native starter and Python 3.14 or later for
the provider. From the repository root, install the dependencies and run the
two test suites in their respective environments.

```sh
npm --prefix node ci --ignore-scripts
npm --prefix node test
python -m venv .venv
```

Activate the environment with `.venv\Scripts\Activate.ps1` in PowerShell or
`source .venv/bin/activate` in a POSIX shell. Install the provider in editable
mode and run the same checks as the continuous integration workflow.

```sh
python -m pip install -e ./python ruff==0.15.16
ruff check python
ruff format --check python
npx --yes pyright@1.1.414
python -B -m unittest discover -s python/tests -v
```

Open the repository root in Visual Studio Code. The workspace uses `.venv`
as its default Python environment. If the editor already has a different
interpreter selected, use **Python: Select Interpreter** to select the
repository's environment. Pyright resolves the provider from `python/src`
and the test application from `python/tests`.

### Verify the Node archive

From `node/`, run `npm pack --ignore-scripts`. Use the resulting archive to
verify a coordinated release of the native starter and installer. With the
`plugin-vite`, `skeleton` and `installer` repositories checked out under the
same parent directory, run the following command from `installer/`.

```sh
uv run python -B scripts/verify_inertia_preview.py ../skeleton/skeleton-inertia-native --plugin-tarball ../plugin-vite/node/orionis-framework-vite-plugin-0.4.0.tgz
```

Use the archive filename reported by `npm pack` for the version under test.
The verification script checks the archive's SHA-512 integrity value against
the Vue, React and Svelte lockfiles, then builds and verifies each client
and renderer. Supply a local Orionis wheel as the second positional argument
after the template path to run the application tests and verify the initial
production HTML response.

When the archive contents change, regenerate the corresponding lockfile
integrity values and repeat the checks. Use the validated archive for the
npm release and verify installation from a clean cache before distributing
the starter and installer. The [GitHub Actions workflow](.github/workflows/test.yml)
runs verification jobs without publishing packages.

## License

The Node plugin and Python provider are distributed under the
[MIT License](LICENSE).
