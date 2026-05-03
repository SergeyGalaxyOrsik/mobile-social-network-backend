import { parseHashtagsFromContent } from './parse-hashtags-from-content';

describe('parseHashtagsFromContent', () => {
  it('returns empty array when no hashtags', () => {
    expect(parseHashtagsFromContent('hello world')).toEqual([]);
  });

  it('extracts ascii hashtags case-normalized', () => {
    expect(parseHashtagsFromContent('Hi #Alpha #beta')).toEqual(['alpha', 'beta']);
  });

  it('deduplicates preserving first occurrence order', () => {
    expect(parseHashtagsFromContent('#a #b #a')).toEqual(['a', 'b']);
  });

  it('stops token at first invalid character', () => {
    expect(parseHashtagsFromContent('#good-bad')).toEqual(['good']);
  });

  it('does not treat hash inside word as tag', () => {
    expect(parseHashtagsFromContent('nota#tag')).toEqual([]);
  });
});
