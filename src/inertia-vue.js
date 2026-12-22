import inertia from '@inertiajs/vite'
import { resolve } from 'node:path'
import { normalizePath } from 'vite'

const publicId = 'virtual:orionis-inertia-vue'
const bootstrap = [
  "import { createInertiaApp } from '@inertiajs/vue3'",
  "const appName = import.meta.env.VITE_APP_NAME || 'Orionis'",
  'createInertiaApp({ title: title => title ? title + " · " + appName : appName })',
].join('\n')

/** Resolve the Vue bootstrap relative to the application's JavaScript directory. */
export default function inertiaVue() {
  let bootstrapId
  return [
    {
      name: 'orionis:inertia-vue',
      enforce: 'pre',
      config() {
        // The dependency scanner cannot read the query-based bootstrap from disk.
        return { optimizeDeps: { exclude: [publicId], include: ['@inertiajs/vue3', 'vue'] } }
      },
      configResolved(config) {
        // A query variant has its own module identity, the application's directory
        // for relative page imports, and the .js suffix recognized by @inertiajs/vite.
        bootstrapId = normalizePath(resolve(config.root, 'resources/js/app.js')) + '?orionis-inertia-vue.js'
      },
      resolveId(id) {
        if (id === publicId) return bootstrapId
      },
      load(id) {
        if (id === bootstrapId) return bootstrap
      },
    },
    inertia({ ssr: false }),
  ]
}
