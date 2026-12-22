import type { Plugin } from 'vite'

/** Configure the Vite integration for the Orionis Python provider. */
export interface OrionisOptions {
  /** Resolve entry paths from the Orionis root. Default to resources/js/app.js. */
  input?: string | string[]
  /** Reload on backend changes. An array replaces the default project-relative globs. */
  refresh?: boolean | string[]
  /** Include additional static assets by project-relative path or glob. */
  assets?: string | string[]
  /** Compile this entry into bootstrap/ssr when running vite build --ssr. */
  ssr?: string
  /** Choose the Python interpreter with the application's Orionis packages installed. */
  python?: string
}

/** Integrate Vite with the public disk and development server configured by Reactor. */
export default function orionis(options?: string | string[] | OrionisOptions): Plugin
