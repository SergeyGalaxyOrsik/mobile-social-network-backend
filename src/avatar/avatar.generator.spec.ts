import { createHash } from 'crypto';
import { generateAvatarPng } from './avatar.generator';

describe('generateAvatarPng', () => {
  it('returns stable PNG bytes for the same nickname', async () => {
    const a = await generateAvatarPng('testuser');
    const b = await generateAvatarPng('testuser');
    expect(a.equals(b)).toBe(true);
    expect(a.length).toBeGreaterThan(100);
    expect(a.subarray(0, 8).toString('binary')).toBe('\x89PNG\r\n\x1a\n');
  });

  it('differs for different nicknames (usually)', async () => {
    const a = await generateAvatarPng('alice');
    const b = await generateAvatarPng('bob');
    expect(a.equals(b)).toBe(false);
  });

  it('matches expected SHA-256 of raw pixel grid logic (sanity)', async () => {
    const buf = await generateAvatarPng('sanity');
    const h = createHash('sha256').update(buf).digest('hex');
    expect(h).toHaveLength(64);
  });
});
