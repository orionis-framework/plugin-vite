import type { Plugin } from 'vite'

/** Configure the Vite integration for Orionis templates. */
export interface OrionisOptions {
  /** Resolve entry paths from the Orionis root. Default to resources/js/app.js. */
  input?: string | readonly string[]
  /** Reload on backend changes. An array replaces the default project-relative globs. */
  refresh?: boolean | readonly string[]
  /** Include additional static assets by project-relative path or glob. */
  assets?: string | readonly string[]
  /** Compile this entry into bootstrap/ssr when running vite build --ssr. */
  ssr?: string
  /** Choose the Python interpreter with the application's Orionis packages installed. */
  python?: string
}

/** Integrate Vite with the public disk and development server configured by Reactor. */
export default function orionis(options?: string | readonly string[] | OrionisOptions): Plugin
