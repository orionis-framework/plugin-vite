# Changelog

## 1.0.0

First stable release of `@orionis-framework/vite-plugin`, tested with [Orionis Framework 1.24.0](https://github.com/orionis-framework/framework/tree/v1.24.0).

### TypeScript

- Bundle declarations for the plugin, Inertia presets and translation adapters. Accept read-only entry lists and optional translation key unions with `createTranslator<Key>()` and `useTranslations<Key>()`.
- Verify `.ts` and React `.tsx` consumers of the installed package with NodeNext and Bundler resolution. Exercise typed entries in Jinja and Inertia builds, including React server rendering.

### Jinja

- Read the public disk, build directory, manifest name and private development marker from Reactor. Validate paths before writing outputs.
- Serve template assets, preserve application aliases and refresh backend pages after template, route or translation changes.

### Inertia

- Build native React, Vue and Svelte clients and private SSR bundles. Use the application’s public disk even when the Vite project lives in a subdirectory.
- Publish the private client manifest atomically after a successful build. Prevent redirected outputs and preserve previously deployed hashed files.
- Serve custom entries without warmup and avoid duplicate Vue pages on case-insensitive filesystems.
- Add framework-independent translations and adapter hooks for public Orionis catalogs, including Unicode interpolation and conditional plural forms.

### Upgrading from 0.4.0

Install `@orionis-framework/vite-plugin@1.0.0` from npm and update the lockfile. Keep the native development base at `/` and the production URL at `/build/`. Check that the Vite entry matches `INERTIA_ENTRY`. Rebuild both bundles if you use SSR. See the [English](README.md) or [Spanish](README.es.md) guide.
