/** Flat catalog shared by Orionis for the current page. */
export interface TranslationProps {
  locale: string
  locales: readonly string[]
  messages: Readonly<Record<string, string>>
}

type Replacements = Readonly<Record<string, unknown>>

/** Supply a string union to check translation keys, or omit it for dynamic catalogs. */
export interface Translator<Key extends string = string> {
  /** Translate a key, using the supplied fallback or the key itself if missing. */
  trans(key: Key, replacements?: Replacements, fallback?: string): string
  __: Translator<Key>['trans']
  /** Select a plural segment and interpolate its placeholders, including :count. */
  choice(key: Key, count: number, replacements?: Replacements): string
  /** The active locale, or an empty string when the page has no catalog. */
  locale(): string
  locales(): readonly string[]
}

/** Read the latest catalog on each call, including after Inertia navigation. */
export function createTranslator<Key extends string = string>(
  resolve: () => TranslationProps | null | undefined,
): Translator<Key>
