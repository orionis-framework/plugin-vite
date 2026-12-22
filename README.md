# @orionis-framework/vite-plugin

This ES module package integrates Vite with Orionis 1.19 and later. Orionis
provides the Jinja helpers and native Inertia runtime. Choose the export
that matches the application and register it in the Vite configuration.

| Export | Purpose | Server requirement |
| --- | --- | --- |
| `@orionis-framework/vite-plugin/inertia` | Build a Vue, React or Svelte browser client and optional server renderer. | Orionis 1.19 with native Inertia routes |
| `@orionis-framework/vite-plugin` | Build assets for server-rendered Jinja templates. | Orionis 1.19 with Jinja views |
| `@orionis-framework/vite-plugin/inertia-vue` | Add a Vue-only bootstrap to the default export for client-side rendering. | An application that serves Inertia pages through a Jinja template |

The package declares Node.js `^20.19.0 || >=22.12.0` and Vite `^8.4.1`.
The native starter requires Node.js 22.12 or later. Both Inertia exports
require the optional peer dependency `@inertiajs/vite` (`^3.11.0`).

Install the plugin and Vite from the project's frontend directory.

```sh
npm install --save-dev vite@^8.4.1 @orionis-framework/vite-plugin
```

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
The starter uses version 3.12.0 for the Inertia adapter and Vite plugin.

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
`plugins: [orionis({ entry: 'resources/js/app.tsx' }), react()]`.

The native export registers the official Inertia transforms. Register it
once and call `createInertiaApp` once in the application entry. The application
defines its pages and layouts.

| Option | Default | Convention |
| --- | --- | --- |
| `entry` | `resources/js/app.ts` | Relative path to the client entry. Set `INERTIA_ENTRY` in Orionis to match this path. |
| `appRoot` | `.` | Path from the Vite root to the Orionis root. The Orionis root must be the Vite root or an ancestor. |

For a Vite project in `frontend/`, set `INERTIA_CLIENT_PATH=frontend` in Orionis
and pass `appRoot: '..'` to `orionis`. Run npm commands in `frontend/` and
Orionis commands in the application root. The plugin writes browser assets
and the development marker under the application root. The server renderer
stays under the Vite root so Node.js can resolve its dependencies.

### Start the development server

In a trusted starter project with page routes, `APP_ENV=development` and
`APP_DEBUG=True`, run `uv run orionis serve`. With automatic builds enabled,
Orionis can prepare the browser assets before it starts HTTP workers.
This requires the standard manifest path, a `build` script equal to
`vite build`, and direct dependencies on `vite`, `@inertiajs/vite` and
`@orionis-framework/vite-plugin`. The npm lockfile must include integrity
metadata for each of these packages and resolve them without local links.
For custom build scripts or other package managers, set
`INERTIA_AUTO_BUILD=False` and prepare the assets before starting Orionis.

For hot module replacement (HMR), run `npm run dev` in a second terminal
after installing the client dependencies. The plugin uses an HTTP listener on
`127.0.0.1` and writes its origin to `storage/framework/vite.hot`. Orionis
checks `/@vite/client` before using that origin. Closing Vite removes its own
marker. Restart Orionis after switching modes if reload is disabled.

Set these variables in the Vite process environment before startup.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_PORT` | `5173` | Set the development listener port. |
| `BACKEND_ORIGIN` | `http://127.0.0.1:8000` | Allow the Orionis origin to request development modules through CORS. |
| `SSR_PORT` | `13714` | Set the private renderer port when building the SSR bundle. |

Explicit `server.port` and `server.cors` settings take precedence. Only an
HTTP listener bound to `127.0.0.1` publishes the native marker. For a local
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
| `npm run build` | `vite build` | Browser files in `public/build/assets/` and the manifest in `public/build/.vite/manifest.json` |
| `npm run build:ssr` | `vite build --ssr resources/js/app.ts` | Private renderer in `storage/inertia/ssr/server.mjs` |

Install the locked dependencies and build the browser assets before deployment.
The native build runs without Python or Reactor. Serve `/build/assets/` from
`public/build/assets/` through the production web server. Keep the manifest
readable by Orionis and restrict public access to the browser files.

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

The preset calls `createInertiaApp` and registers the official Inertia plugin
with SSR disabled. Vue pages load on demand from `resources/js/Pages/` or
`resources/js/pages/`. For example, `Admin/Users` resolves to
`resources/js/Pages/Admin/Users.vue`. Page titles use `VITE_APP_NAME` as a
suffix, with `Orionis` as the default.

## Migrate an existing application

Upgrade the application to Orionis 1.19 before removing the old
`orionis-vite` Python dependency and its explicit `ViteServiceProvider`
registration. Replace imports of configuration classes from `orionis_vite`
with their equivalents from `orionis.vite`. Existing Jinja calls to
`vite`, `vite.asset` and `vite.react_refresh` retain their signatures.
Restart the application and Vite after updating the configuration.

## Package verification

Run the following commands from this package's source directory.

```sh
npm ci --ignore-scripts
npm test
npm pack --ignore-scripts
```

`npm test` builds browser clients and private SSR bundles for Vue, React and
Svelte with their official Vite plugins and Inertia adapters. These packages
are development dependencies of the test suite. Applications install only
the dependencies required by their chosen client.

The CI workflow runs the suite on Ubuntu and Windows with Node.js 22 and 24.
It installs the generated archive in an isolated project, verifies the default
export without Inertia, then checks the Inertia exports and TypeScript
declarations.

## License

Copyright (c) Raúl Mauricio Uñate Castro. Distributed under the
[MIT License](LICENSE).
