# Changelog

## 1.0.0

First stable release of `@orionis-framework/vite-plugin`, tested with [Orionis Framework 1.24.0](https://github.com/orionis-framework/framework/tree/v1.24.0).

### Jinja

- Read the public disk, build directory, manifest name and private development marker from Reactor. Validate paths before writing outputs.
- Serve template assets, preserve application aliases and refresh backend pages after template, route or translation changes.

### Inertia

- Build native React, Vue and Svelte clients and private SSR bundles. Use the application’s public disk even when the Vite project lives in a subdirectory.
- Publish the private client manifest atomically after a successful build. Prevent redirected outputs and preserve previously deployed hashed files.
- Serve custom entries without warmup and avoid duplicate Vue pages on case-insensitive filesystems.
- Add framework-independent translations and adapter hooks for public Orionis catalogs, including Unicode interpolation and conditional plural forms.

### Upgrading from 0.4.0

Replace the starter’s local tarball dependency with the 1.0.0 archive or registry version and update the npm lockfile. Keep the native development base at `/` and the production URL at `/build/`. Check that the Vite entry matches `INERTIA_ENTRY`. Rebuild both bundles if you use SSR. See the [English](README.md) or [Spanish](README.es.md) guide.
