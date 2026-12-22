# orionis-vite

`orionis-vite` provides a request-scoped asset service, a Jinja helper and a
Reactor command for the default export of `@orionis-framework/vite-plugin`.
The package requires Python 3.14 or later, Orionis `>=1.10.3,<2` and
MarkupSafe `>=3.0.4,<4`.

For native Inertia pages in Orionis 1.19, use
`@orionis-framework/vite-plugin/inertia`. Orionis handles that integration
directly. It uses a separate development marker format and build layout.

## Register the provider

Install `orionis-vite` in the application's Python environment. To install
from a checkout of this repository, run the following from the repository root
with the target environment active.

```sh
python -m pip install ./python
```

Add the provider to the existing application bootstrap before `app.create()`.

```python
from orionis_vite import ViteServiceProvider

app.withProviders(ViteServiceProvider)
```

Run the following command from the application root with the interpreter
that loads the application.

```sh
python reactor vite:paths --json
```

Reactor returns `root`, `publicPath`, `publicUrl`, `hotFile`, `buildDirectory`
and `manifestFilename`. The Node plugin reads these values when it configures
Vite. Keep command output free of additional messages on standard output.

## Configure Vite

Install `vite` and `@orionis-framework/vite-plugin` as development dependencies.
Configure the default export in the application root. This configuration
assumes the project contains the specified stylesheet and JavaScript entry.

```js
import { defineConfig } from 'vite'
import orionis from '@orionis-framework/vite-plugin'

export default defineConfig({
  plugins: [
    orionis({
      input: ['resources/css/app.css', 'resources/js/app.js'],
      assets: ['resources/images/**', 'resources/fonts/**'],
      refresh: true,
    }),
  ],
})
```

Run the local Vite executable with `npm exec -- vite` for development or
`npm exec -- vite build` to produce a manifest and browser assets. The plugin
invokes Reactor in both modes. Its `python` option accepts a path to the
interpreter if automatic selection resolves a different environment.

## Render entries in Jinja

Pass source paths relative to the application root, using forward slashes.
Place the helper in the document head.

```jinja
{{ vite(['resources/css/app.css', 'resources/js/app.js']) }}
```

The helper also accepts separate arguments, as in
`{{ vite('resources/css/app.css', 'resources/js/app.js') }}`. It emits
stylesheets before module scripts and deduplicates shared files within
each call. The production output also preloads static module imports.

- `{{ vite() }}` selects the sole configured entry. Select entries explicitly
  when the application has more than one.
- `{{ vite('resources/js/app.js') }}` selects one entry by its source path.
- `{{ vite([]) }}` returns empty markup without reading the manifest or
  development marker.

### Resolve images and fonts

Use `vite.asset` when a template needs the URL of an emitted file.

```jinja
<img src="{{ vite.asset('resources/images/logo.svg') }}" alt="Logo">
```

For files used exclusively in templates, include the source paths in the
plugin's `assets` patterns. Restrict these patterns to public assets. In
development the helper builds a URL relative to the Vite server. In a
production build it resolves a manifest key or a unique matching `src`
and prefixes the output path with the configured public URL. The result
is a string, so Jinja can escape it in an HTML attribute.

### Enable React Refresh

For a React application, register `@vitejs/plugin-react` in Vite and include
the JSX or TSX module in `input`. Render the preamble before the entry script.

```jinja
{{ vite.react_refresh() }}
{{ vite('resources/js/app.jsx') }}
```

The preamble imports the React Refresh runtime in development. It returns
empty markup when the provider uses the production build.

## Use the Python service

Inject `orionis_vite.Vite` into a controller or resolve the scoped alias
`orionis.vite`. The following methods are asynchronous.

| Call | Result |
| --- | --- |
| `await vite.tags('resources/js/app.js')` | Return the selected HTML tags as `markupsafe.Markup`. The method accepts the same arguments as the Jinja helper. |
| `await vite.asset('resources/images/logo.svg')` | Return the browser URL as a string. |
| `await vite.react_refresh()` | Return the React development preamble or empty markup. |
| `await vite.version()` | Return the SHA-256 digest of the raw manifest bytes as hexadecimal text, or `None` for a development server. |

The first operation that requires asset data loads a snapshot. Subsequent
calls within the same request share its mode, paths and version. A later
request can observe a new build or a change in server availability.

The service raises `ViteError` for unknown entries, ambiguous source files
and missing or invalid manifests. Pass entry paths as individual strings
or a single flat list. Mixing these forms raises `TypeError`.

## Configure paths

Orionis supplies the public disk's filesystem path and URL. The provider
defaults to `storage/app/public` and `/static` when the disk configuration
omits them. Set the public URL to a root-relative path or an HTTP(S) base
URL for a CDN.

| Setting | Default | Relative to |
| --- | --- | --- |
| `build_directory` | `build` | Public disk root |
| `manifest_filename` | `.vite/manifest.json` | Build directory |
| `hot_file` | `storage/framework/vite.hot` | Application root, unless the path is absolute |

To change these values, define a local configuration class in
`config/vite.py`. Use relative paths with forward slashes for the build
directory and manifest filename.

```python
from dataclasses import dataclass
from orionis_vite import ViteConfig


@dataclass(frozen=True, kw_only=True)
class BootstrapVite(ViteConfig):
    build_directory: str = "frontend"
    hot_file: str = "storage/framework/frontend.hot"
    manifest_filename: str = "metadata/assets.json"
```

Recheck `python reactor vite:paths --json` after changing the configuration.
Restart Vite for development or rebuild the assets for deployment.

## Select the asset source

In the `development` environment, the plugin updates its JSON marker every
five seconds. The provider accepts a valid marker with an age of zero to
twenty seconds. Keep it in a private directory writable only by trusted
processes because it determines the origin of scripts in the HTML document.

When the marker is absent, expired or invalid, the provider reads the
manifest. Testing and production always use the manifest. With the default
paths, deploy `storage/app/public/build/.vite/manifest.json` for Orionis
and serve the emitted browser assets under `/static/build/`. Limit public
access to the files intended for browsers.

## Run the tests

After installing the package, run this command from the `python/` source
directory.

```sh
python -B -m unittest discover -s tests -v
```
