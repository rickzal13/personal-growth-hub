import { describe, expect, it } from 'vitest';
import {
  extractBearerPat,
  generatePersonalAccessToken,
  PAT_PREFIX,
} from './auth';

describe('personal access token helpers', () => {
  it('generates prefixed tokens with SHA-256 hash and safe short prefix', () => {
    const a = generatePersonalAccessToken();
    const b = generatePersonalAccessToken();

    expect(a.rawToken.startsWith(PAT_PREFIX)).toBe(true);
    expect(a.rawToken.length).toBeGreaterThan(40);
    expect(a.tokenPrefix).toBe(a.rawToken.slice(0, 12));
    expect(a.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(a.rawToken).not.toBe(b.rawToken);
    expect(a.tokenHash).not.toBe(b.tokenHash);
  });

  it('extracts valid Bearer gos_ tokens and ignores malformed headers', () => {
    const { rawToken } = generatePersonalAccessToken();
    const validReq = new Request('http://localhost:3000/api/lookup', {
      headers: { Authorization: `Bearer ${rawToken}` },
    });
    expect(extractBearerPat(validReq)).toBe(rawToken);

    const badReq = new Request('http://localhost:3000/api/lookup', {
      headers: { Authorization: 'Bearer not-a-pat' },
    });
    expect(extractBearerPat(badReq)).toBeNull();

    const emptyReq = new Request('http://localhost:3000/api/lookup');
    expect(extractBearerPat(emptyReq)).toBeNull();
  });
});
