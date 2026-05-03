const HASHTAG_NAME_PATTERN = /^[a-z0-9_]{1,191}$/;

/**
 * Normalizes a hashtag from a URL segment (optional leading `#`, case-insensitive).
 * Returns null when the value is not a valid stored hashtag label.
 */
export function tryNormalizeHashtagRouteParam(raw: string): string | null {
  const trimmed = decodeURIComponent(raw).trim();
  const withoutHash = trimmed.startsWith('#')
    ? trimmed.slice(1).trim()
    : trimmed;
  const lower = withoutHash.toLowerCase();
  if (!HASHTAG_NAME_PATTERN.test(lower)) {
    return null;
  }
  return lower;
}
