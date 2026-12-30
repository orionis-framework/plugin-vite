import type { Translator } from './i18n.js'

export type { TranslationProps, Translator } from './i18n.js'

/** Read translations from the current Inertia page inside a component. */
export function useTranslations<Key extends string = string>(): Translator<Key>
