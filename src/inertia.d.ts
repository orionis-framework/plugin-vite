import type { Plugin } from 'vite'

/** Configure the native Inertia integration. */
export interface InertiaOptions {
  /** Select the browser and renderer entry relative to Vite. Default to resources/js/app.ts. */
  entry?: string
  /** Locate the application root. Use '..' when Vite lives one directory below it. */
  appRoot?: string
}

/** Configure native Inertia pages in Orionis 1.19 with the official Inertia Vite plugin. */
export default function orionis(options?: InertiaOptions): Plugin[]
