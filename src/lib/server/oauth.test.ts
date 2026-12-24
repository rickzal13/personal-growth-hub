import { describe, expect, it } from 'vitest';
import {
  buildUsernameFromEmail,
  createPkcePair,
  timingSafeStringEqual,
} from './oauth';
import { hasAiAccess, isSuperAdmin } from './auth';

describe('oauth helpers', () => {
  it('generates valid PKCE verifier and challenge pair', () => {
    const pair = createPkcePair();
    expect(pair.codeVerifier.length).toBeGreaterThanOrEqual(40);
    expect(pair.codeChallenge.length).toBeGreaterThanOrEqual(40);
    expect(pair.codeChallenge).not.toBe(pair.codeVerifier);
  });

  it('normalizes Google emails into valid usernames', () => {
    expect(buildUsernameFromEmail('Erick.Rizal+test@gmail.com')).toBe(
      'erick.rizaltest'
    );
    expect(buildUsernameFromEmail('a@b.com')).toBe('usera');
    expect(buildUsernameFromEmail('verylongusernameexample123456@gmail.com').length).toBeLessThanOrEqual(24);
  });

  it('compares state strings safely', () => {
    expect(timingSafeStringEqual('abc123', 'abc123')).toBe(true);
    expect(timingSafeStringEqual('abc123', 'abc124')).toBe(false);
    expect(timingSafeStringEqual('abc', 'abcd')).toBe(false);
  });
});

describe('AI access & role guards', () => {
  it('grants AI access only to super_admin or approved users', () => {
    expect(hasAiAccess({ role: 'super_admin', ai_access_status: 'none' })).toBe(true);
    expect(hasAiAccess({ role: 'user', ai_access_status: 'approved' })).toBe(true);
    expect(hasAiAccess({ role: 'user', ai_access_status: 'pending' })).toBe(false);
    expect(hasAiAccess({ role: 'user', ai_access_status: 'rejected' })).toBe(false);
    expect(hasAiAccess({ role: 'user', ai_access_status: 'none' })).toBe(false);
  });

  it('identifies super_admin role accurately', () => {
    expect(isSuperAdmin({ role: 'super_admin' })).toBe(true);
    expect(isSuperAdmin({ role: 'user' })).toBe(false);
  });
});
