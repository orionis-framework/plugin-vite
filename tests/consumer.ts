/** Verify all published TypeScript declarations from an isolated package consumer. */
import { defineConfig } from 'vite'
import orionis, { type OrionisOptions } from '@orionis-framework/vite-plugin'
import inertia, { type InertiaOptions } from '@orionis-framework/vite-plugin/inertia'
import inertiaVue from '@orionis-framework/vite-plugin/inertia-vue'
import 'virtual:orionis-inertia-vue'

const templates = {
  input: ['resources/css/app.css', 'resources/js/app.ts'],
  refresh: ['resources/views/**', 'routes/**/*.py'],
  assets: ['resources/images/**'],
} as const satisfies OrionisOptions
const native: InertiaOptions = { entry: 'resources/js/app.tsx', appRoot: '..', python: 'python', languagePath: 'resources/lang' }

defineConfig({ plugins: [orionis(templates)] })
defineConfig({ plugins: [orionis(templates.input)] })
defineConfig({ plugins: [orionis({ input: 'resources/js/app.tsx', refresh: true })] })
defineConfig({ plugins: [orionis(), inertiaVue()] })
defineConfig({ plugins: [inertia(native)] })

// @ts-expect-error Entries must be file paths.
orionis(['resources/js/app.ts', false] as const)
// @ts-expect-error A custom refresh pattern belongs in a list.
orionis({ refresh: 'resources/views/**' })
// @ts-expect-error Inertia accepts a single entry.
inertia({ entry: templates.input })
// @ts-expect-error Only false or a path configures catalog reloads.
inertia({ languagePath: true })
