/** Verify the public types without installing any UI framework declarations. */
import { createTranslator, type TranslationProps, type Translator } from '@orionis-framework/vite-plugin/i18n'
import { useTranslations as useReactTranslations } from '@orionis-framework/vite-plugin/i18n/react'
import { useTranslations as useSvelteTranslations } from '@orionis-framework/vite-plugin/i18n/svelte'
import { useTranslations as useVueTranslations } from '@orionis-framework/vite-plugin/i18n/vue'

const i18n: TranslationProps = {
  locale: 'en',
  locales: ['en', 'es'] as const,
  messages: { 'ui.hello': 'Hello :name', 'ui.apples': 'one apple|:count apples' },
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

// @ts-expect-error Catalogs are read-only.
i18n.messages['ui.hello'] = 'Hi'
// @ts-expect-error Locale arrays are read-only.
locales().push('fr')
// @ts-expect-error Counts are numeric.
choice('ui.apples', 'two')
