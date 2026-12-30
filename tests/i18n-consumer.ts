/** Verify the public types without installing any UI framework declarations. */
import { createTranslator, type TranslationProps, type Translator } from '@orionis-framework/vite-plugin/i18n'
import { useTranslations as useReactTranslations } from '@orionis-framework/vite-plugin/i18n/react'
import { useTranslations as useSvelteTranslations } from '@orionis-framework/vite-plugin/i18n/svelte'
import { useTranslations as useVueTranslations } from '@orionis-framework/vite-plugin/i18n/vue'

const messages = { 'ui.hello': 'Hello :name', 'ui.apples': 'one apple|:count apples' }
const i18n: TranslationProps = {
  locale: 'en',
  locales: ['en', 'es'] as const,
  messages,
}

export const hooks: Array<() => Translator> = [useReactTranslations, useSvelteTranslations, useVueTranslations]
const { __, trans, choice, locale, locales }: Translator = createTranslator(() => i18n)
export const lines: string[] = [
  __('ui.hello', { name: 'Ada' }),
  trans('ui.error', {}, 'Request failed'),
  choice('ui.apples', 5, { count: 'five' }),
  locale(),
  ...locales(),
]

type Key = keyof typeof messages
const typed = createTranslator<Key>(() => i18n)
typed.__('ui.hello', { name: 'Ada' })
typed.choice('ui.apples', 2)
// @ts-expect-error Explicit key unions catch misspellings.
typed.trans('ui.helo')
// @ts-expect-error The alias uses the same key union.
typed.__('ui.missing')
// @ts-expect-error Plural translations also check keys.
typed.choice('ui.apple', 1)

export function useTypedAdapters() {
  const react = useReactTranslations<Key>()
  const vue = useVueTranslations<Key>()
  const svelte = useSvelteTranslations<Key>()
  // @ts-expect-error React preserves the key union.
  react.trans('ui.missing')
  // @ts-expect-error Vue preserves the key union.
  vue.__('ui.missing')
  // @ts-expect-error Svelte preserves the key union.
  svelte.choice('ui.missing', 1)
  return [react, vue, svelte] satisfies Translator<Key>[]
}

// @ts-expect-error Catalogs are read-only.
i18n.messages['ui.hello'] = 'Hi'
// @ts-expect-error Locale arrays are read-only.
locales().push('fr')
// @ts-expect-error Counts are numeric.
choice('ui.apples', 'two')
