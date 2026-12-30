import { useTranslations } from '@orionis-framework/vite-plugin/i18n/react'

type MessageKey = 'ui.title' | 'ui.messages'

/** Render a translated Inertia page using the installed React adapter. */
export function Inbox({ count }: { count: number }) {
  const { __, choice, locale } = useTranslations<MessageKey>()
  const label = __('ui.title') + ': ' + choice('ui.messages', count)
  return <output lang={locale()}>{label}</output>
}

// @ts-expect-error The page receives a numeric count.
export const invalidCount = <Inbox count="three" />
