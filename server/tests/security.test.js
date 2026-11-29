'use strict';

import { describe, it, expect, beforeEach } from 'vitest';
import { agent, registerUser, createMember, loginAs, cleanup, request, app } from './helpers';
import { User, AuditLog, SecurityEvent, DetectionRule } from '../models';
import bcrypt from 'bcryptjs';

const unique = (p) => `${p}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;

describe('RBAC and security controls', () => {
  beforeEach(async () => { await cleanup(); });

  it('blocks employees from admin-only endpoints', async () => {
    const admin = await registerUser('Admin', unique('admin'));
    const member = await createMember((await User.findById(admin.user.id)).organizationId, unique('emp'));
    const memberClient = await loginAs(member.email);
    expect((await memberClient.get('/api/security/stats')).status).toBe(403);
    expect((await memberClient.get('/api/audit')).status).toBe(403);
    expect((await memberClient.get('/api/admin/overview')).status).toBe(403);
  });

  it('prevents managers from escalating roles', async () => {
    const admin = await registerUser('Admin', unique('admin2'));
    const orgId = (await User.findById(admin.user.id)).organizationId;
    const manager = await createMember(orgId, unique('manager'), 'MANAGER');
    const employee = await createMember(orgId, unique('emp2'));
    const managerClient = await loginAs(manager.email);
    const response = await managerClient.patch(`/api/users/${employee._id}`).send({ role: 'ADMIN' });
    expect(response.status).toBe(403);
    const unchanged = await User.findById(employee._id);
    expect(unchanged.role).toBe('EMPLOYEE');
  });

  it('prevents cross-organization user modification (IDOR/BOLA)', async () => {
    const orgA = await registerUser('Admin A', unique('a'), 'Org A');
    const orgB = await registerUser('Admin B', unique('b'), 'Org B');
    const target = await createMember((await User.findById(orgB.user.id)).organizationId, unique('target'));
    const denied = await orgA.client.patch(`/api/users/${target._id}`).send({ role: 'ADMIN' });
    expect(denied.status).toBe(404);
  });

  it('rejects NoSQL injection in list filters', async () => {
    const admin = await registerUser('Admin', unique('admin3'));
    const response = await admin.client.get('/api/users').query({ role: { $ne: null } });
    expect(response.status).toBe(400);
  });

  it('treats audit logs as append-only', async () => {
    const admin = await registerUser('Admin', unique('admin4'));
    const log = await AuditLog.create({
      organizationId: admin.user.organizationId,
      userId: admin.user.id,
      action: 'TEST_EVENT',
      result: 'success',
    });
    await expect(AuditLog.findByIdAndUpdate(log._id, { action: 'TAMPERED' })).rejects.toThrow(/append-only/i);
    await expect(AuditLog.deleteOne({ _id: log._id })).rejects.toThrow(/append-only/i);
  });

  it('generates a critical alert on role changes', async () => {
    const admin = await registerUser('Admin', unique('admin5'));
    const member = await createMember((await User.findById(admin.user.id)).organizationId, unique('promote'));
    const response = await admin.client.patch(`/api/users/${member._id}`).send({ role: 'MANAGER' });
    expect(response.status).toBe(200);
    const event = await SecurityEvent.findOne({ type: 'PRIVILEGE_CHANGE' });
    expect(event).toBeTruthy();
    expect(event.severity).toBe('HIGH');
  });

  it('uses configurable detection thresholds', async () => {
    const admin = await registerUser('Admin', unique('admin6'));
    await DetectionRule.updateOne({ organizationId: admin.user.organizationId, type: 'FAILED_LOGIN' }, { threshold: 2 });
    const email = unique('threshold');
    await createMember(admin.user.organizationId, email);
    for (let i = 0; i < 2; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await (await agent()).post('/api/auth/login').send({ email, password: 'WrongPass123' });
    }
    const event = await SecurityEvent.findOne({ organizationId: admin.user.organizationId, type: 'FAILED_LOGIN' });
    expect(event).toBeTruthy();
  });

  it('suspends accounts and revokes their sessions', async () => {
    const admin = await registerUser('Admin', unique('admin7'));
    const member = await createMember(admin.user.organizationId, unique('suspend'));
    const client = await loginAs(member.email);
    expect((await client.get('/api/auth/me')).status).toBe(200);
    await admin.client.patch(`/api/users/${member._id}`).send({ status: 'suspended' });
    expect((await client.get('/api/auth/me')).status).toBe(401);
  });
});
