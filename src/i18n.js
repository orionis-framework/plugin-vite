// Python str.capitalize() uses Unicode title case for the first code point.
const digraphs = new Map([['Ǆ', 'ǅ'], ['Ǉ', 'ǈ'], ['Ǌ', 'ǋ'], ['Ǳ', 'ǲ']])

function titleCase(first) {
  const upper = first.toUpperCase()
  if (/[\u10d0-\u10ff]/u.test(first)) return first // Georgian Mkhedruli has no title case.
  if (upper.length === 1) return digraphs.get(upper) ?? upper
  if (upper.codePointAt(0) > 0xffff || first === 'ŉ') return upper
  // Preserve the Greek iota subscript. Other expansions such as ß become Ss.
  if (upper.endsWith('Ι')) {
    const title = upper.slice(0, -1) + '\u0345'
    return title.length === 2 ? title.normalize() : title
  }
  return upper[0] + upper.slice(1).toLowerCase()
}

/** Lowercase in context so Greek final sigma and expanding initials stay correct. */
function capitalize(text) {
  if (!text) return text
  const first = String.fromCodePoint(text.codePointAt(0))
  return titleCase(first) + text.toLowerCase().slice(first.toLowerCase().length)
}

/** Match Orionis' complete Unicode word tokens in the original line only. */
function interpolate(line, replacements) {
  if (!replacements || !line.includes(':')) return line
  const tokens = Object.create(null)
  for (const [name, raw] of Object.entries(replacements)) {
    const value = String(raw)
    tokens[name.toUpperCase()] ??= value.toUpperCase()
    tokens[capitalize(name)] ??= capitalize(value)
    tokens[name] ??= value
  }
  // Unlike JavaScript's \w, Python's \w includes Unicode letters and numbers.
  return line.replace(/:([\p{L}\p{N}_]+)/gu, (token, name) => tokens[name] ?? token)
}

/** Convert Unicode decimal digits, which occur in consecutive sets of ten. */
function asciiDigit(digit) {
  const code = digit.codePointAt(0)
  let start = code
  while (/\p{Nd}/u.test(String.fromCodePoint(start - 1))) start--
  return String((code - start) % 10)
}

/** Accept Python float selectors while rejecting empty and hexadecimal tokens. */
function numeric(token) {
  if (/^[+-]?inf(?:inity)?$/i.test(token)) return token.startsWith('-') ? -Infinity : Infinity
  if (/\P{ASCII}/u.test(token)) token = token.replace(/\p{Nd}/gu, asciiDigit)
  if (token.includes('_')) token = token.replace(/(\d)_(?=\d)/g, '$1')
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(token) ? Number(token) : NaN
}

/** Prefer the first matching {n} or [min,max] condition over positional forms. */
function select(line, count) {
  const segments = line.split('|')
  for (const [index, segment] of segments.entries()) {
    const match = /^(?:\{([^}]*)\}|\[([^\],]*),([^\]]*)\])/.exec(segment)
    if (!match) continue
    segments[index] = segment.slice(match[0].length)
    const [, exact, lower, upper] = match.map(part => part?.trim())
    const matches = exact !== undefined
      ? exact === '*' || count === numeric(exact)
      : (lower === '*' || count >= numeric(lower)) && (upper === '*' || count <= numeric(upper))
    if (matches) return segments[index].trim()
  }
  return segments[count === 1 || segments.length === 1 ? 0 : 1].trim()
}

/** Read the current page catalog lazily, keeping SSR requests and client visits independent. */
export function createTranslator(resolve) {
  function trans(key, replacements, fallback = key) {
    const messages = resolve()?.messages
    const line = messages && Object.hasOwn(messages, key) ? messages[key] : undefined
    return interpolate(typeof line === 'string' ? line : fallback, replacements)
  }

  return {
    __: trans,
    trans,
    choice(key, count, replacements) {
      return interpolate(select(trans(key), count), { count, ...replacements })
    },
    locale: () => resolve()?.locale ?? '',
    locales: () => resolve()?.locales ?? [],
  }
}
