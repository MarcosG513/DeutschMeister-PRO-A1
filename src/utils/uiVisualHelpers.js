/**
 * Pure UI visual and typography helpers for SVG clocks and curriculum slides.
 * Zero React or DOM dependencies for fast Node unit testing.
 */

export const EXACT_CLOCK_CONFIGS = Object.freeze({
  'ein uhr': Object.freeze({ hr: 1, min: 0 }),
  'halb zwei': Object.freeze({ hr: 1, min: 30 }),
  'viertel vor drei': Object.freeze({ hr: 2, min: 45 }),
  'kurz vor 4': Object.freeze({ hr: 3, min: 55 }),
  'gleich 4': Object.freeze({ hr: 3, min: 58 }),
  'genau 4 uhr': Object.freeze({ hr: 4, min: 0 }),
  'fünf nach 4': Object.freeze({ hr: 4, min: 5 }),
  'um 3 uhr': Object.freeze({ hr: 3, min: 0 }),
  'von 2 bis 3 uhr': Object.freeze({ hr: 2, min: 0, rangeTo: 3 }),
  'ab 3 uhr': Object.freeze({ hr: 3, min: 0, startFrom: true }),
});

export const SHORT_INLINE_CODE_MAX_CHARS = 26;
export const SHORT_ITALIC_NOTE_MAX_CHARS = 28;

const NON_BREAKING_HYPHEN = '\u2011';

/**
 * Returns true if the German time phrase maps to a concrete clock reading.
 * Conceptual cards ("die Uhrzeit", "Wann?", "Wie spät ist es?", "Wie viel Uhr ist es?") return false.
 *
 * @param {string} deWord
 * @returns {boolean}
 */
export function hasExactClockTime(deWord) {
  if (typeof deWord !== 'string') return false;
  const cleanWord = deWord.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(EXACT_CLOCK_CONFIGS, cleanWord);
}

/**
 * Resolves the SVG clock configuration for a given German word or defaults to clean question mode.
 *
 * @param {string} deWord
 * @returns {{ hr: number, min: number, rangeTo?: number, startFrom?: boolean, isQuestion: boolean }}
 */
export function getClockConfig(deWord) {
  if (typeof deWord === 'string') {
    const cleanWord = deWord.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(EXACT_CLOCK_CONFIGS, cleanWord)) {
      return { ...EXACT_CLOCK_CONFIGS[cleanWord], isQuestion: false };
    }
  }
  return { hr: 10, min: 10, isQuestion: true };
}

/**
 * Replaces breakable ASCII hyphens in grammatical affixes, infixes, and syllable markers
 * with Unicode non-breaking hyphen (\u2011) so single letters never wrap onto an orphan line.
 * Preserves markdown bullet prefixes ("- ") and spaced dashes (" - ").
 *
 * @param {string} text
 * @returns {string}
 */
export function protectGrammarHyphens(text) {
  if (typeof text !== 'string' || !text.includes('-')) return text || '';

  return text
    .replace(
      /(^|[\s(*>_¡¿«"'/])-([a-zA-Zäöüß]{1,7})(-)?(?=$|[\s)*_<.,;:!?»"'/])/g,
      (_, pre, core, trail) => `${pre}${NON_BREAKING_HYPHEN}${core}${trail ? NON_BREAKING_HYPHEN : ''}`
    )
    .replace(
      /-\*\*([a-zA-Zäöüß]{1,3})\*\*-(?=[a-zA-Zäöüß])/gi,
      `${NON_BREAKING_HYPHEN}**$1**${NON_BREAKING_HYPHEN}`
    )
    .replace(
      /\b(be|ver|er|ge|zer|ent|arbeit|find|bad|öffn|mein|dein|gut|schön|klein|alt|ké|mü|shpi|hoi)-([a-zA-Zäöüß]{1,6}|\*|<|:)/gi,
      (_, stem, next) => `${stem}${NON_BREAKING_HYPHEN}${next}`
    );
}

/**
 * Splits inline markdown text into text chunks and inline code tokens,
 * binding contiguous trailing punctuation (removing any accidental space before ".", ",", ";", ":")
 * so short highlighted chips and their closing punctuation stay visually unified.
 *
 * @param {string} text
 * @returns {Array<{ type: 'text', value: string } | { type: 'code', content: string, trailingPunct: string, isShort: boolean }>}
 */
export function tokenizeInlineCodeWithPunctuation(text) {
  if (typeof text !== 'string' || !text) return [];

  const tokens = [];
  const codePattern = /`([^`\n]+)`/g;
  let cursor = 0;
  let match;

  while ((match = codePattern.exec(text)) !== null) {
    if (match.index > cursor) {
      tokens.push({ type: 'text', value: text.slice(cursor, match.index) });
    }

    const codeContent = match[1];
    let nextCursor = match.index + match[0].length;
    let trailingPunct = '';

    const rest = text.slice(nextCursor);
    const punctMatch = rest.match(/^[ \t]*([.,;:!?)]+)/);
    if (punctMatch) {
      trailingPunct = punctMatch[1];
      nextCursor += punctMatch[0].length;
    }

    tokens.push({
      type: 'code',
      content: codeContent,
      trailingPunct,
      isShort: codeContent.length <= SHORT_INLINE_CODE_MAX_CHARS,
    });

    cursor = nextCursor;
    codePattern.lastIndex = cursor;
  }

  if (cursor < text.length) {
    tokens.push({ type: 'text', value: text.slice(cursor) });
  }

  return tokens;
}
