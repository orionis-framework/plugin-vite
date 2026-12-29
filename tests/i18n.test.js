import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTranslator } from '@orionis-framework/vite-plugin/i18n'

test('read the current flat catalog on demand without retaining shared state', () => {
  const english = { locale: 'en', locales: ['en'], messages: { 'ui.hello': 'Hello', empty: '' } }
  let page = english
  const { __, trans, choice, locale, locales } = createTranslator(() => page)
  const other = createTranslator(() => english)
  assert.equal(__, trans)
  assert.equal(__('ui.hello'), 'Hello')
  assert.equal(__('empty', {}, 'fallback'), '')
  assert.equal(locale(), 'en')
  assert.deepEqual(locales(), ['en'])
  page = {
    locale: 'es', locales: ['en', 'es'],
    messages: { 'ui.hello': 'Hola', 'ui.fruit': 'una manzana|:count manzanas' },
  }
  assert.equal(trans('ui.hello'), 'Hola')
  assert.equal(choice('ui.fruit', 3), '3 manzanas')
  assert.equal(locale(), 'es')
  assert.deepEqual(locales(), ['en', 'es'])
  assert.equal(other.locale(), 'en')
  assert.equal(other.__('ui.hello'), 'Hello')
})

test('missing catalogs and keys use the key or the supplied fallback', () => {
  const { __, trans, locale, locales } = createTranslator(() => undefined)
  assert.equal(__('ui.hello'), 'ui.hello')
  assert.equal(trans('Hi :name', { name: 'Ada' }), 'Hi Ada')
  assert.equal(__('ui.error', { status: 404 }, 'Error :status'), 'Error 404')
  assert.equal(locale(), '')
  assert.deepEqual(locales(), [])
  assert.equal(createTranslator(() => ({ messages: {} })).__('ui.error', {}, 'Request failed'), 'Request failed')
})

test('only own keys participate in lookups and interpolation', () => {
  const messages = Object.create({ inherited: 'ignored' })
  const { __ } = createTranslator(() => ({ messages }))
  for (const key of ['inherited', 'constructor', '__proto__', 'toString']) {
    assert.equal(__(key), key)
  }
  assert.equal(__(':name', Object.create({ name: 'ignored' })), ':name')
  assert.equal(__(':__proto__', { ['__proto__']: 'Ada' }), 'Ada')
  Object.defineProperty(messages, '__proto__', { value: 'own line' })
  assert.equal(__('__proto__'), 'own line')
})

test('interpolate raw, capitalized and uppercase names without expanding inserted values', () => {
  const { __ } = createTranslator(() => null)
  assert.equal(__(':name :Name :NAME', { name: 'aDA' }), 'aDA Ada ADA')
  assert.equal(__(':name / :name_full / :name', { name: 'Ana', name_full: 'Ana Cruz' }), 'Ana / Ana Cruz / Ana')
  assert.equal(__(':first :second', { first: ':second', second: '$&' }), ':second $&')
  assert.equal(__(':unbound'), ':unbound')
})

test('use Python-style Unicode title case for capitalized placeholders', () => {
  const { __ } = createTranslator(() => null)
  for (const [name, expected] of [
    ['ßerta', 'Sserta'], ['ǆungla', 'ǅungla'], ['ΟΣ', 'Ος'], ['İNCi', 'İnci'],
    ['ᾅ', 'ᾍ'], ['ᾷ', 'Α\u0342\u0345'], ['ŉ', 'ʼN'], ['აა', 'აა'], ['𐐨ABC', '𐐀abc'],
  ]) {
    assert.equal(__(':Name', { name }), expected)
  }
})

test('match only complete Unicode placeholder names as in Orionis Translator', () => {
  const { __, choice } = createTranslator(() => null)
  assert.equal(__(':name_full :name2 :nameé :name!', { name: 'Ada' }), ':name_full :name2 :nameé Ada!')
  assert.equal(__(':NAME_FULL :Name, :NAME.', { name: 'ada' }), ':NAME_FULL Ada, ADA.')
  assert.equal(__(':a.* :a.b :a[b :a', { 'a.*': 'x', 'a[b': 'y' }), ':a.* :a.b :a[b :a')
  assert.equal(__(':a.* :a[b', { a: 'Ada' }), 'Ada.* Ada[b')
  assert.equal(__(':niño :東京 :niño²', { niño: 'Juan', 東京: 'Tokyo' }), 'Juan TOKYO :niño²')
  assert.equal(__('::long', { long: 'x', x: 'changed' }), ':x')
  assert.equal(__(':a:long', { long: 'x', ax: 'changed' }), ':ax')
  assert.equal(__(':name :NAME', { name: 'Ada', NAME: 'ignored' }), 'Ada ADA')
  assert.equal(choice(':name_full|:count :name_full', 2, { name: 'Ada' }), '2 :name_full')
  assert.equal(choice(':name_long|:name_long :count', 2, { name_long: ':count' }), ':count 2')
})

test('choose the first explicit match, including inclusive bounds and wildcards', () => {
  const { choice } = createTranslator(() => null)
  const line = '{0} ninguna|{1} una|[2, 4] varias|[5,*] :count manzanas'
  assert.equal(choice(line, 0), 'ninguna')
  assert.equal(choice(line, 1), 'una')
  assert.equal(choice(line, 2), 'varias')
  assert.equal(choice(line, 4), 'varias')
  assert.equal(choice(line, 5), '5 manzanas')
  assert.equal(choice('[*, -1] below|{*} any', -2), 'below')
  assert.equal(choice('one|many|{0} none', 0), 'none')
  assert.equal(choice('{*} any|{1} one', 1), 'any')
  assert.equal(choice('{2} |fallback', 2), '')
})

test('parse localized decimal quantities and range bounds like Orionis', () => {
  const { choice } = createTranslator(() => null)
  assert.equal(choice('{١} single|{*} other', 1), 'single')
  assert.equal(choice('[२,４] several|{*} other', 4), 'several')
  assert.equal(choice('{1_000} thousand|{*} other', 1000), 'thousand')
  assert.equal(choice('[10,inf] many|{*} other', 12), 'many')
  assert.equal(choice('{1__0} ten|{*} other', 10), 'other')
  assert.equal(choice('{0x10} sixteen|{*} other', 16), 'other')
})

test('fall back to stripped positional segments and expose count without mutating inputs', () => {
  const { choice } = createTranslator(() => null)
  assert.equal(choice(' one | :count apples ', 1), 'one')
  assert.equal(choice(' one | :count apples ', 0), '0 apples')
  assert.equal(choice('only one segment', 23), 'only one segment')
  assert.equal(choice('{x} first|[a,*] second', 1), 'first')
  assert.equal(choice('{} first|[,3] second|{*} last', 0), 'last')
  assert.equal(choice('{9} first|[3,4] second', 2), 'second')
  const replacements = Object.freeze({ owner: 'Ana' })
  assert.equal(choice(':count apples for :owner', 5, replacements), '5 apples for Ana')
  assert.equal(choice('one|:count apples', 5, { count: 'five' }), 'five apples')
})
