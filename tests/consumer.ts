/** Verify all published TypeScript declarations from an isolated package consumer. */
import { defineConfig } from 'vite'
import orionis, { type OrionisOptions } from '@orionis-framework/vite-plugin'
import inertia, { type InertiaOptions } from '@orionis-framework/vite-plugin/inertia'
import inertiaVue from '@orionis-framework/vite-plugin/inertia-vue'
import 'virtual:orionis-inertia-vue'

const templates: OrionisOptions = {
  input: ['resources/css/app.css', 'resources/js/app.js'],
  refresh: true,
  assets: ['resources/images/**'],
}
const native: InertiaOptions = { entry: 'resources/js/app.tsx', appRoot: '..', python: 'python', languagePath: 'resources/lang' }

defineConfig({ plugins: [orionis(templates)] })
defineConfig({ plugins: [orionis(), inertiaVue()] })
defineConfig({ plugins: [inertia(native)] })
