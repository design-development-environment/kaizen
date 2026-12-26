import { describe, expect, it } from 'vitest';
import { isSafeOAuthUrl, parseAuthDeepLink } from '../lib/deepLink';

describe('deepLink', () => {
  it('parses valid kaizen://auth/callback URL with code and flowId', () => {
    expect(
      parseAuthDeepLink('kaizen://auth/callback?code=abc123&sb_flow_id=flow-9'),
    ).toEqual({
      kind: 'callback',
      code: 'abc123',
      flowId: 'flow-9',
    });
  });

  it('parses OAuth error callback', () => {
    expect(
      parseAuthDeepLink(
        'kaizen://auth/callback?error=access_denied&error_description=User+cancelled',
      ),
    ).toEqual({
      kind: 'error',
      error: 'access_denied',
      description: 'User cancelled',
    });
  });

  it('ignores unexpected schemes, hosts, and paths', () => {
    expect(parseAuthDeepLink('https://evil.example/auth/callback?code=1')).toEqual({
      kind: 'ignored',
    });
    expect(parseAuthDeepLink('kaizen://settings/open?code=1')).toEqual({
      kind: 'ignored',
    });
    expect(parseAuthDeepLink('not-a-url')).toEqual({ kind: 'ignored' });
  });

  it('allows only https OAuth URLs', () => {
    expect(isSafeOAuthUrl('https://accounts.google.com/o/oauth2/v2/auth')).toBe(true);
    expect(isSafeOAuthUrl('http://accounts.google.com/')).toBe(false);
    expect(isSafeOAuthUrl('javascript:alert(1)')).toBe(false);
  });
});
