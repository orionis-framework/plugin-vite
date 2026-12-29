import type { Plugin } from 'vite'

/** Configure the native Inertia integration. */
export interface InertiaOptions {
  /** Select the browser and renderer entry relative to Vite. Default to resources/js/app.ts. */
  entry?: string
  /** Locate the application root. Use '..' when Vite lives one directory below it. */
  appRoot?: string
  /** Select the interpreter used to query the public disk in Orionis projects. */
  python?: string
  /** Watch grouped catalogs under this application-relative directory. Set false to disable reloads. */
  languagePath?: string | false
}

/** Configure native Inertia pages in Orionis with the official Inertia Vite plugin. */
export default function orionis(options?: InertiaOptions): Plugin[]
