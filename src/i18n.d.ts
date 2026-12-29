/** Flat catalog shared by Orionis for the current page. */
export interface TranslationProps {
  locale: string
  locales: readonly string[]
  messages: Readonly<Record<string, string>>
}

type Replacements = Readonly<Record<string, unknown>>

export interface Translator {
  /** Translate a key, using the supplied fallback or the key itself if missing. */
  trans(key: string, replacements?: Replacements, fallback?: string): string
  __: Translator['trans']
  /** Select a plural segment and interpolate its placeholders, including :count. */
  choice(key: string, count: number, replacements?: Replacements): string
  /** The active locale, or an empty string when the page has no catalog. */
  locale(): string
  locales(): readonly string[]
}

/** Read the latest catalog on each call, including after Inertia navigation. */
export function createTranslator(resolve: () => TranslationProps | null | undefined): Translator
