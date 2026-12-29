import { usePage } from '@inertiajs/svelte'
import { createTranslator } from './i18n.js'

/** Read translations from the current Inertia page inside a component. */
export function useTranslations() {
  const page = usePage()
  return createTranslator(() => page.props.i18n)
}
