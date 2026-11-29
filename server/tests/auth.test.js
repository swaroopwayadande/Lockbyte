'use strict';

import { describe, it, expect, beforeEach } from 'vitest';
import { agent, registerUser, cleanup, loginAs, request, app } from './helpers';
import { User, RefreshToken, MFAConfiguration, AuditLog } from '../models';
import { speakeasy } from './test-utils/totp';

const unique = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;

describe('Authentication', () => {
  beforeEach(async () => { await cleanup(); });

  it('registers an organization and creates an ADMIN with a hashed password', async () => {
    const email = unique('register');
    const { client, user, organization } = await registerUser('Alice Admin', email);
    const me = await client.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user.role).toBe('ADMIN');
    expect(me.body.data.organization._id).toBe(organization.id);
    const stored = await User.findById(user.id).select('+passwordHash');
    expect(stored.passwordHash).not.toContain('StrongPass123');
    expect(stored.passwordHash.startsWith('$2')).toBe(true);
  });

  it('rejects registration with mismatched passwords', async () => {
    const client = await agent();
    const response = await client.post('/api/auth/register').send({
      name: 'Bob', email: unique('bad'), password: 'StrongPass123',
      confirmPassword: 'Different123', organizationName: 'Org',
    });
    expect(response.status).toBe(400);
  });

  it('logs in with valid credentials and audits the event', async () => {
    const email = unique('login');
    await registerUser('Login User', email);
    const client = await loginAs(email);
    const me = await client.get('/api/auth/me');
    expect(me.status).toBe(200);
    const log = await AuditLog.findOne({ action: 'LOGIN_SUCCESS' });
    expect(log).toBeTruthy();
    expect(log.result).toBe('success');
  });

  it('locks the account after repeated failed logins', async () => {
    const email = unique('lock');
    await registerUser('Lock User', email);
    for (let i = 0; i < 5; i += 1) {
      const client = await agent();
      const response = await client.post('/api/auth/login').send({ email, password: 'WrongPass123' });
      expect([401, 429]).toContain(response.status);
    }
    const user = await User.findOne({ email });
    expect(user.failedLoginAttempts).toBe(5);
    expect(user.lockedUntil).toBeTruthy();
    const denied = await (await agent()).post('/api/auth/login').send({ email, password: 'StrongPass123' });
    expect(denied.status).toBe(429);
  });

  it('rotates refresh tokens and detects reuse', async () => {
    const email = unique('refresh');
    const client = await agent();
    const registered = await client.post('/api/auth/register').send({ name: 'Refresh', email, password: 'StrongPass123', confirmPassword: 'StrongPass123', organizationName: 'Org' });
    const cookies = registered.headers['set-cookie'] || [];
    const refreshCookie = cookies.find((c) => c.startsWith('lockbyte_refresh='))?.split(';')[0];
    const csrfCookie = cookies.find((c) => c.startsWith('lockbyte_csrf='))?.split(';')[0];
    expect(refreshCookie).toBeTruthy();
    const raw = refreshCookie.split('=')[1];
    const csrf = (csrfCookie || '').split('=')[1] || (await client.get('/api/auth/csrf')).body.data.csrfToken;
    const first = await client.post('/api/auth/refresh');
    expect(first.status).toBe(200);
    const record = await RefreshToken.findOne({ revokedReason: 'ROTATED' });
    expect(record).toBeTruthy();
    const replay = await request(app)
      .post('/api/auth/refresh')
      .set('X-CSRF-Token', decodeURIComponent(csrf))
      .set('Cookie', `${refreshCookie}; lockbyte_csrf=${csrf}`);
    expect(replay.status).toBe(401);
    expect(replay.body.error).toMatch(/reuse/i);
  });

  it('enables MFA and requires a TOTP code at login', async () => {
    const email = unique('mfa');
    const { client } = await registerUser('MFA User', email);
    const setup = await client.post('/api/auth/mfa/setup');
    expect(setup.status).toBe(200);
    const secret = setup.body.data.secret;
    const code = speakeasy.totp({ secret, encoding: 'base32' });
    const verified = await client.post('/api/auth/mfa/verify-setup').send({ code });
    expect(verified.status).toBe(200);
    expect(verified.body.data.recoveryCodes).toHaveLength(10);
    const config = await MFAConfiguration.findOne({ userId: (await User.findOne({ email }))._id });
    expect(config.enabled).toBe(true);
    expect(config.encryptedSecret).not.toContain(secret);

    const withoutCode = await (await agent()).post('/api/auth/login').send({ email, password: 'StrongPass123' });
    expect(withoutCode.status).toBe(202);
    expect(withoutCode.body.data.mfaRequired).toBe(true);

    const withCode = await (await agent()).post('/api/auth/login').send({ email, password: 'StrongPass123', mfaCode: speakeasy.totp({ secret, encoding: 'base32' }) });
    expect(withCode.status).toBe(200);
  });

  it('requires CSRF token for state-changing requests', async () => {
    const client = await agent();
    const response = await client.post('/api/auth/login').set('X-CSRF-Token', '').send({ email: 'a@b.com', password: 'x' });
    expect(response.status).toBe(403);
  });

  it('rejects NoSQL injection shaped inputs', async () => {
    const client = await agent();
    const response = await client.post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
    expect(response.status).toBe(400);
  });
});
