<p align="center">
  <a href="https://orionis-framework.com/">
    <img src="https://raw.githubusercontent.com/orionis-framework/.github/main/profile/assets/orionis.jpg" width="100%" alt="Orionis Framework — Cosmo reaches for a shooting star" />
  </a>
</p>

<p align="center">
  <strong>Orionis Vite Plugin</strong><br />
  Build assets for Jinja templates and Inertia apps with React, Vue or Svelte.
</p>

<p align="center">
  <a href="#installation"><strong>Get started</strong></a> &nbsp;&nbsp;
  <a href="#typescript"><strong>TypeScript</strong></a> &nbsp;&nbsp;
  <a href="#native-inertia"><strong>Inertia</strong></a> &nbsp;&nbsp;
  <a href="#jinja-templates"><strong>Jinja</strong></a> &nbsp;&nbsp;
  <a href="https://docs.orionis-framework.com/en/views/vite/"><strong>Documentation</strong></a> &nbsp;&nbsp;
  <a href="https://github.com/orionis-framework/plugin-vite/blob/master/README.es.md"><strong>En español</strong></a> &nbsp;&nbsp;
  <a href="https://github.com/orionis-framework/framework"><strong>Framework</strong></a>
</p>

<p align="center">
  <a href="https://github.com/orionis-framework/plugin-vite/releases"><img src="https://img.shields.io/github/package-json/v/orionis-framework/plugin-vite?label=Plugin&amp;style=flat-square&amp;labelColor=152746&amp;color=007b91" alt="Plugin version" /></a>
  <a href="#typescript"><img src="https://img.shields.io/badge/TypeScript-TS%20%2F%20TSX-26659a?style=flat-square&amp;labelColor=152746&amp;logo=typescript&amp;logoColor=white" alt="TypeScript declarations included" /></a>
  <a href="https://github.com/orionis-framework/plugin-vite/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/orionis-framework/plugin-vite/test.yml?branch=master&amp;label=Tests&amp;style=flat-square&amp;labelColor=152746" alt="Test suite on master" /></a>
  <a href="https://github.com/orionis-framework/plugin-vite/blob/master/LICENSE"><img src="https://img.shields.io/badge/License-MIT-ffce54?style=flat-square&amp;labelColor=152746" alt="MIT license" /></a>
</p>

## Installation

Install the plugin and Vite from npm in the directory containing your frontend’s `package.json`.

```sh
npm install --save-dev vite@^8.4.1 @orionis-framework/vite-plugin@1.0.0
npm ls @orionis-framework/vite-plugin
```

The plugin uses ES modules and supports Node.js `^20.19.0 || >=22.12.0`. The native Inertia starter requires Node.js 22.12 or later. The test suite covers [Orionis Framework 1.24.0](https://github.com/orionis-framework/framework/tree/v1.24.0) with Vite 8.4.1 and 8.4.6.

[Vite with Jinja](https://docs.orionis-framework.com/en/views/vite/) · [Native Inertia](https://docs.orionis-framework.com/en/inertia/)

## TypeScript

The package includes declarations for each public entry point. Use the same imports in JavaScript, `.ts` and `.tsx` files. TypeScript can resolve them with `Bundler` or `NodeNext`.

For a Jinja page, create `resources/js/app.ts` and configure `vite.config.ts` at the Orionis project root. The `satisfies` check catches invalid options while `as const` keeps the entry paths read-only.

```ts
import { defineConfig } from 'vite'
import orionis, { type OrionisOptions } from '@orionis-framework/vite-plugin'

const options = {
  input: ['resources/js/app.ts'],
  refresh: true,
} as const satisfies OrionisOptions

export default defineConfig({ plugins: [orionis(options)] })
```

Reference the same entry with `{{ vite('resources/js/app.ts') }}` in your template. Run `npx vite` during development and `npx vite build` for production. Use `tsc --noEmit` in your TypeScript project to check types separately.

For React with Jinja, install `react` and `react-dom`, add `@vitejs/plugin-react` to the development dependencies and include `react()` alongside `orionis(options)`. Set `input` to `resources/js/app.tsx` and put `{{ vite.react_refresh() }}` before `{{ vite('resources/js/app.tsx') }}` in the template.

For [native Inertia](#native-inertia), use the `/inertia` export and its `InertiaOptions` type. The [React component](#translate-native-inertia-pages) below shows how to check translation keys in TSX.

## Choose an integration

| Export | Purpose | Server requirement |
| --- | --- | --- |
| `@orionis-framework/vite-plugin/inertia` | Build a Vue, React or Svelte browser client and optional server renderer. | Orionis with native Inertia routes and private client manifest support |
| `@orionis-framework/vite-plugin` | Build assets for server-rendered Jinja templates. | Orionis with Jinja views and the `vite:paths` command |
| `@orionis-framework/vite-plugin/inertia-vue` | Add a Vue-only bootstrap to the default export for client-side rendering. | An application that serves Inertia pages through a Jinja template |
| `@orionis-framework/vite-plugin/i18n` | Create a translator from a catalog getter. | Public Inertia translation groups or equivalent page data |
| `@orionis-framework/vite-plugin/i18n/{react,vue,svelte}` | Read translations from the active page. | The corresponding Inertia adapter and a public catalog |

Each integration writes a private `storage/framework/vite.hot` file by default.
Use one integration per Vite project. The marker contains the schema version,
a unique server instance ID, the browser base URL and the entry paths. The
plugin refreshes its modification time every five seconds and removes its own
marker on shutdown. Keep it outside the public disk and deployment artifacts.

## Native Inertia

The Orionis starter includes the client dependencies and build scripts.
For a custom client, install `@orionis-framework/vite-plugin`, `vite`,
`@inertiajs/vite` and the selected adapter's Vite plugin as development
dependencies. Install the corresponding runtime packages from the table below.
Both Inertia exports require `@inertiajs/vite` `^3.11.0`. The starter uses
version 3.12.0 for the Inertia adapter and Vite plugin.

| Client | Vite plugin import | Runtime dependencies | Entry relative to the Vite root |
| --- | --- | --- | --- |
| Vue | `import vue from '@vitejs/plugin-vue'` | `vue`, `@inertiajs/vue3` | `resources/js/app.ts` |
| React | `import react from '@vitejs/plugin-react'` | `react`, `react-dom`, `@inertiajs/react` | `resources/js/app.tsx` |
| Svelte | `import { svelte } from '@sveltejs/vite-plugin-svelte'` | `svelte`, `@inertiajs/svelte` | `resources/js/app.ts` |

### Configure the client

Use the following `vite.config.ts` for Vue.

```ts
import { defineConfig } from 'vite'
import orionis from '@orionis-framework/vite-plugin/inertia'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [orionis(), vue()],
})
```

For Svelte, replace the Vue import with the Svelte import and use
`plugins: [orionis(), svelte()]`. For React, use the React import and
`plugins: [orionis({ entry: 'resources/js/app.tsx' }), react()]` and set
`INERTIA_ENTRY=resources/js/app.tsx` in Orionis.

The native export registers the official Inertia transforms. Register it
once and call `createInertiaApp` once in the application entry. The application
defines its pages and layouts.

| Option | Default | Convention |
| --- | --- | --- |
| `entry` | `resources/js/app.ts` | Relative path to the client entry. Set `INERTIA_ENTRY` in Orionis to match this path. |
| `appRoot` | `.` | Path from the Vite root to the Orionis root. The Orionis root must be the Vite root or an ancestor. |
| `languagePath` | `resources/lang` | Watch grouped JSON catalogs relative to the Orionis root during development. Set `false` to disable catalog reloads. |
| `python` | Automatic | Select the interpreter that runs Reactor. The default lookup checks the application's virtual environment, the active environment and the system interpreter in that order. |

For a Vite project in `frontend/`, set `INERTIA_CLIENT_PATH=frontend` in Orionis
and pass `appRoot: '..'` to `orionis`. Run npm commands in `frontend/` and
Orionis commands in the application root. The plugin writes browser assets
and the development marker under the application root. The server renderer
stays under the Vite root so Node.js can resolve its dependencies.

### Translate native Inertia pages

Enable public Inertia translation groups in Orionis. The following settings
expose only the `ui` group.

```dotenv
INERTIA_TRANSLATIONS=True
INERTIA_TRANSLATION_GROUPS=list:["ui"]
APP_LOCALE=es
APP_FALLBACK_LOCALE=en
```

Place this JSON in `resources/lang/es/ui.json`. Use the same keys in
`resources/lang/en/ui.json` for the fallback messages.

```json
{
  "greeting": "Hola, :name",
  "files": "{0} Sin archivos|{1} Un archivo|[2,*] :count archivos"
}
```

Import `useTranslations` from the adapter matching the application.
Call it inside a React component, Vue setup function or Svelte component
script. Only the selected Inertia adapter is required.

```tsx
import { useTranslations } from '@orionis-framework/vite-plugin/i18n/react'

type MessageKey = 'ui.greeting' | 'ui.files'

export function Summary({ name, count }: { name: string, count: number }) {
  const { __, choice } = useTranslations<MessageKey>()
  return <p>{__('ui.greeting', { name })} · {choice('ui.files', count)}</p>
}
```

TypeScript checks `trans`, `__` and `choice` against `MessageKey`. For example, it flags `ui.greetng` before rendering. The same type parameter works with `createTranslator<MessageKey>(() => page.props.i18n)` and the Vue and Svelte adapters. Omit it for dynamic catalogs.

Use `@orionis-framework/vite-plugin/i18n/vue` with `<script setup>` or
`@orionis-framework/vite-plugin/i18n/svelte` with Svelte 5. Read translations
during rendering, in a Vue `computed` or in a Svelte `$derived` expression
so navigation updates the displayed language.

- `__` and `trans` resolve the same key. Missing keys return the key or the
  optional fallback in `__('ui.greeting', { name }, 'Hello')`. Interpolation supports
  `:name`, `:Name` and `:NAME`. Names match complete Unicode tokens, so
  `:name_full` stays intact when only `name` is supplied. Render the result as text.
- `choice` handles explicit quantities and inclusive ranges before selecting
  a singular or plural form. The count is available as `:count`.
- `locale()` reads the active locale. `locales()` lists locales with a public
  catalog. Without page data these functions return `''` and `[]`.
- For custom adapters, `createTranslator(() => page.props.i18n)` from
  `@orionis-framework/vite-plugin/i18n` provides the same functions. Keep the
  getter bound to the current page for both browser navigation and SSR.

Orionis supplies the resolved catalog through `props.i18n` on initial,
subsequent and partial visits. Every message in an enabled group is public.
Keep credentials, mail templates and internal messages out of these groups.
Avoid importing server catalogs into the browser bundle. The development
server reloads the page after saving a grouped JSON file so Orionis can
resolve the active and fallback translations again. For a custom language
directory, set `languagePath` to match the application-relative path.

### Start the development server

In a trusted starter project with page routes, `APP_ENV=development` and
`APP_DEBUG=True`, run `uv run orionis serve`. With automatic builds enabled,
Orionis can prepare the browser assets before it starts HTTP workers.
This requires the private manifest at `storage/inertia/client/manifest.json`,
a `build` script equal to
`vite build`, and direct dependencies on `vite`, `@inertiajs/vite` and
`@orionis-framework/vite-plugin`. The npm lockfile must include integrity
metadata for each of these packages and resolve them without local links.
For custom build scripts or other package managers, set
`INERTIA_AUTO_BUILD=False` and prepare the assets before starting Orionis.

For hot module replacement (HMR), run `uv run orionis serve --hot`.
To manage Vite separately, run `npm run dev` in a second terminal after
installing the client dependencies. The plugin uses an HTTP listener on
`127.0.0.1` and writes its origin to `storage/framework/vite.hot`. Orionis
checks `/@vite/client` before using that origin. Keep the native development
base at `/` so the probe and module requests reach Vite. Closing Vite removes its own
marker. Restart Orionis after switching modes if reload is disabled.

Set these variables in the Vite process environment before startup.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_PORT` | `5173` | Set the development listener port. |
| `BACKEND_ORIGIN` | `http://127.0.0.1:8000` | Allow the Orionis origin to request development modules through CORS. |
| `SSR_PORT` | `13714` | Set the private renderer port when building the SSR bundle. |

Explicit `server.port`, `server.origin` and `server.cors` settings take precedence.
The plugin uses Vite's local HTTP origin for images and other imported assets.
Only an HTTP listener bound to `127.0.0.1` publishes the native marker. For a local
HTTPS server, set an explicit loopback `INERTIA_DEV_ORIGIN` with its port in
Orionis. Clear that setting in production. Keep credentials out of `VITE_*`
variables. Vite evaluates project configuration and plugins with access to
local files.

### Build and deploy

Use the following scripts from the native starter. The React SSR script
selects `resources/js/app.tsx` in place of `resources/js/app.ts`.

| Script | Vue and Svelte command | Output |
| --- | --- | --- |
| `npm run dev` | `vite` | Local modules and HMR |
| `npm run build` | `vite build` | Browser files in `storage/app/public/build/assets/` by default and a private manifest in `storage/inertia/client/manifest.json` |
| `npm run build:ssr` | `vite build --ssr resources/js/app.ts` | Private renderer in `storage/inertia/ssr/server.mjs` |

Install the locked dependencies before building. When the application root
contains `reactor`, the plugin runs `reactor vite:paths --json` with Python
to resolve the public disk and build directory. Invalid or unavailable
configuration stops the build. A frontend-only checkout without `reactor`
uses the standard `storage/app/public/build/` layout. The public disk must
stay inside the application and separate from private storage.

Keep the native production base at `/build/` even if the disk directory is
customized. Serve `/build/assets/` from the `assets/` directory of that build. Deploy the
matching `storage/inertia/client/manifest.json` with the application and
make it readable only by the application. The plugin publishes the manifest
by atomic rename after writing the browser assets. It preserves existing
files so a deployment can retire old hashed assets after clients migrate.
Keep the entire `storage/inertia/` tree outside the web server's public roots.

For optional server-side rendering (SSR), build the renderer from the same
dependency tree and deploy its runtime dependencies. Set `INERTIA_SSR_URL`
to its loopback origin and include that origin in
`HTTP_CLIENT_ALLOWED_ORIGINS`, preserving any other approved destinations.
Start the foreground supervisor with `uv run orionis inertia:start-ssr`.
Keep the renderer private. The Vite development server provides browser
modules only and the renderer accepts page data on a separate listener.

## Jinja templates

Orionis registers the Jinja helpers automatically. Configure the default
export in `vite.config.js` at the application root.

```js
import { defineConfig } from 'vite'
import orionis from '@orionis-framework/vite-plugin'

export default defineConfig({
  plugins: [
    orionis({
      input: ['resources/css/app.css', 'resources/js/app.js'],
      assets: ['resources/images/**', 'resources/fonts/**/*.woff2'],
      refresh: true,
    }),
  ],
})
```

Select the corresponding source paths in the Jinja template.

```jinja
{{ vite(['resources/css/app.css', 'resources/js/app.js']) }}
<img src="{{ vite.asset('resources/images/logo.svg') }}" alt="Logo">
```

Run `npx vite` during development and `npx vite build` to compile the
production files. The application and its Python environment must be
available for both commands. Serve the public disk at its configured URL
and deny direct access to the manifest.

The default export accepts a single entry path, an array of entries or an
options object. Use forward slashes for paths relative to the application root.

| Option | Default | Purpose |
| --- | --- | --- |
| `input` | `resources/js/app.js` | Select one or more client entry points. |
| `assets` | None | Emit additional files referenced directly by templates, using a path or an array of patterns. |
| `refresh` | `false` | Trigger full-page reloads on backend edits with `true` or a custom array of globs. |
| `ssr` | None | Select a separate server entry for `vite build --ssr`. |
| `python` | Automatic | Select the Python executable used to query Reactor. |

### Resolve paths and public URLs

During configuration the plugin runs `reactor vite:paths --json` with the
selected Python interpreter. Automatic selection checks the project's
`.venv`, the active `VIRTUAL_ENV`, then the system search path. Run
`python reactor vite:paths --json` in the application root to inspect
the configuration with your active interpreter.

Orionis resolves the configured public disk path and URL. A browser build
defaults to `storage/app/public/build/` with the manifest at
`.vite/manifest.json` inside that directory. Configure `build_directory`,
`manifest_filename` and `hot_file` in `config/vite.py` to change these paths.

Automatic discovery requires local development with `APP_DEBUG=True`.
For a development proxy, set `server.origin` to its HTTP(S) origin and
authorize the same origin with `ORIONIS_VITE_DEV_ORIGIN` in Orionis.
Restrict `server.cors.origin` to the application origin. Leave
`ORIONIS_VITE_DEV_ORIGIN` unset in production.

Use relative paths with unambiguous segments. Orionis rejects traversal,
URL delimiters, percent escapes, control characters and segments ending in
a space or a dot. Keep outputs free of links. A hot marker can contain up to
64 KiB and expires after 20 seconds without a heartbeat. Orionis accepts
manifests up to 8 MiB.

The `@` alias resolves to `resources/js`. Existing aliases in `resolve.alias`
take precedence. The development server allows entry directories,
`resources/js`, `resources/css` and dependencies. Extend `server.fs.allow`
only for additional source directories required by the application.

### Refresh templates and emit assets

With `refresh: true`, adding, editing or deleting a matching file triggers a
full-page reload. The default patterns are `resources/views/**/*.{html,htm,j2,jinja,jinja2}`,
`resources/lang/**/*.json` and `routes/**/*.py`. Client components and styles
retain their normal HMR handlers.

An array replaces the default patterns. For example,
`refresh: ['resources/views/**', 'routes/**/*.py', '!routes/generated/**']`
excludes generated routes. Use `assets` for images and fonts required by
templates. The plugin serves matching files in development and records emitted
files under their source paths in the production manifest. Limit patterns to
files intended for public access.

### Build a custom server entry

Set `ssr: 'resources/js/ssr.js'` on the default export. Run `vite build` for
the browser and `vite build --ssr` for the server. An explicit CLI entry such
as `vite build --ssr resources/js/another-server.js` takes precedence.
The output directory is `bootstrap/ssr/`. Keep it separate from the public
disk and supply a runtime that invokes the server bundle.

### Add the Vue preset

For applications using a Jinja template with client-rendered Inertia
pages, add the `/inertia-vue` preset to the default export. Install the Vue
and Inertia dependencies listed above, including `@inertiajs/vite`.

```js
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import orionis from '@orionis-framework/vite-plugin'
import inertiaVue from '@orionis-framework/vite-plugin/inertia-vue'

export default defineConfig({
  plugins: [orionis(), inertiaVue(), vue()],
})
```

Import the virtual module in `resources/js/app.js`.

```js
import 'virtual:orionis-inertia-vue'
```

If the browser and Vite config use separate TypeScript projects, add `import type {} from '@orionis-framework/vite-plugin/inertia-vue'` to the browser’s `vite-env.d.ts` so it recognizes the virtual module.

The preset calls `createInertiaApp` and registers the official Inertia plugin
with SSR disabled. Vue pages load on demand from `resources/js/Pages/` or
`resources/js/pages/`. For example, `Admin/Users` resolves to
`resources/js/Pages/Admin/Users.vue`. Page titles use `VITE_APP_NAME` as a
suffix, with `Orionis` as the default.

## Migrate an existing application

For an Inertia starter on 0.4.0, run the [npm installation command](#installation) in your frontend directory. Commit the updated `package.json` and `package-lock.json` together. Check `INERTIA_ENTRY`, run `npm run build` and rebuild the SSR bundle if enabled.

For older Jinja projects, upgrade the application to Orionis 1.24.0 before removing the old
`orionis-vite` Python dependency and its explicit `ViteServiceProvider`
registration. Replace imports of configuration classes from `orionis_vite`
with their equivalents from `orionis.vite`. Existing Jinja calls to
`vite`, `vite.asset` and `vite.react_refresh` retain their signatures.
Restart the application and Vite after updating the configuration.

## Package verification

Run the following commands from this package's source directory.

```sh
npm ci --ignore-scripts
npm run check:release
```

`npm test` builds browser clients and private SSR bundles for Vue, React and
Svelte with their official Vite plugins and Inertia adapters. These packages
are development dependencies of the test suite. Applications install only
the dependencies required by their chosen client.

`npm run test:integration` exercises Reactor, Jinja, Inertia and translation
catalogs with real Orionis processes. It defaults to the checkout and Python
environment at `../framework` and `../framework/.venv`. To test the PyPI wheel,
set `ORIONIS_PYTHON` to the absolute path of a Python 3.14 interpreter with
`orionis==1.24.0` installed. Set `ORIONIS_FRAMEWORK_PATH` to force a specific
checkout. The suite checks `ORIONIS_FRAMEWORK_VERSION` (default `1.24.0`).

`npm run test:package` verifies the archive contents and integrity. It checks a TypeScript project without Inertia, then compiles and renders a React TSX page with Inertia. The installed types are checked with NodeNext and Bundler resolution.

Run `npm run test:package -- dist` to keep the verified package and `SHA256SUMS.txt` in `dist/`. Maintainers publish to npm manually.

Pushes and pull requests targeting `master` run five required checks on Ubuntu and Windows. To include macOS, open the [Vite workflow](https://github.com/orionis-framework/plugin-vite/actions/workflows/test.yml), choose **Run workflow** on `master` and select **Also test on macOS with Node.js 24**. This optional job does not block merges.

## Contributing

<a href="https://orionis-framework.com/en/cosmo/"><img align="right" width="78" src="https://raw.githubusercontent.com/orionis-framework/.github/main/profile/assets/cosmo-wave.webp" alt="Meet Cosmo, the Orionis mascot" /></a>

Share an idea in [Discussions](https://github.com/orgs/orionis-framework/discussions) or [report a bug](https://github.com/orionis-framework/plugin-vite/issues) with a minimal reproduction, the integration you use and your Orionis, Vite and Node.js versions.

[Changelog](https://github.com/orionis-framework/plugin-vite/blob/master/CHANGELOG.md) · [Framework](https://github.com/orionis-framework/framework) · [Documentation](https://docs.orionis-framework.com/en/views/vite/) · [Sponsor Orionis](https://github.com/sponsors/rmunate)

---

<p align="center">
  Created and maintained by <a href="https://github.com/rmunate">Raúl Mauricio Uñate Castro</a><br />
  Released under the <a href="https://github.com/orionis-framework/plugin-vite/blob/master/LICENSE">MIT license</a>.
</p>
