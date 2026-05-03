const MAX_HASHTAGS_PER_POST = 30;
const MAX_HASHTAG_BODY_LENGTH = 191;
const HASHTAG_BODY_PATTERN = /^[a-z0-9_]+$/;

function isWordCharBeforeTag(ch: string): boolean {
  const code = ch.charCodeAt(0);
  const isDigit = code >= 48 && code <= 57;
  const isLower = code >= 97 && code <= 122;
  const isUpper = code >= 65 && code <= 90;
  return isDigit || isLower || isUpper || ch === '_';
}

/**
 * Extracts unique hashtag labels from post text (ASCII letters, digits, underscore).
 * A `#` starts a tag only at the beginning of the string or after a non-word character
 * (so `word#tag` inside a token is not treated as a hashtag).
 * Names are returned in normalized lowercase form suitable for `hashtags.name`.
 */
export function parseHashtagsFromContent(content: string): readonly string[] {
  const labels: string[] = [];
  const seen = new Set<string>();
  let i = 0;
  while (i < content.length) {
    if (content[i] !== '#') {
      i += 1;
      continue;
    }
    if (i > 0 && isWordCharBeforeTag(content[i - 1])) {
      i += 1;
      continue;
    }
    let j = i + 1;
    while (j < content.length) {
      const ch = content[j];
      const code = ch.charCodeAt(0);
      const isDigit = code >= 48 && code <= 57;
      const isLower = code >= 97 && code <= 122;
      const isUpper = code >= 65 && code <= 90;
      const isUnderscore = ch === '_';
      if (!isDigit && !isLower && !isUpper && !isUnderscore) {
        break;
      }
      j += 1;
    }
    const raw = content.slice(i + 1, j);
    if (raw.length === 0) {
      i = j;
      continue;
    }
    const normalized = raw.toLowerCase();
    const truncated =
      normalized.length > MAX_HASHTAG_BODY_LENGTH
        ? normalized.slice(0, MAX_HASHTAG_BODY_LENGTH)
        : normalized;
    if (!HASHTAG_BODY_PATTERN.test(truncated)) {
      i = j;
      continue;
    }
    if (!seen.has(truncated)) {
      seen.add(truncated);
      labels.push(truncated);
      if (labels.length >= MAX_HASHTAGS_PER_POST) {
        break;
      }
    }
    i = j;
  }
  return labels;
}
