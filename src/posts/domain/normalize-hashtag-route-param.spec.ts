import { tryNormalizeHashtagRouteParam } from './normalize-hashtag-route-param';

describe('tryNormalizeHashtagRouteParam', () => {
  it('accepts plain lowercase segment', () => {
    expect(tryNormalizeHashtagRouteParam('travel')).toBe('travel');
  });

  it('strips leading hash and lowercases', () => {
    expect(tryNormalizeHashtagRouteParam('#Travel')).toBe('travel');
  });

  it('decodes percent-encoding', () => {
    expect(tryNormalizeHashtagRouteParam('%23travel')).toBe('travel');
  });

  it('returns null for invalid characters', () => {
    expect(tryNormalizeHashtagRouteParam('bad!')).toBeNull();
  });
});
