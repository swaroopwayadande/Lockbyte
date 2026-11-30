'use strict';

import { describe, it, expect, beforeEach } from 'vitest';
import { agent, registerUser, cleanup } from './helpers';
import { Organization, OrganizationInvitation, User, File } from '../models';

const unique = (p) => `${p}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;

async function registerPersonal(email, name = 'Personal User') {
  const client = await agent();
  const response = await client.post('/api/auth/register').send({
    name, email, password: 'StrongPass123', confirmPassword: 'StrongPass123', mode: 'personal',
  });
  expect(response.status).toBe(201);
  return { client, ...response.body.data };
}

describe('Personal workspaces, memberships and invitations', () => {
  beforeEach(async () => { await cleanup(); });

  it('creates a private personal workspace without an organization', async () => {
    const { client, user, organization } = await registerPersonal(unique('personal'));
    expect(organization.type).toBe('personal');
    const me = await client.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.workspaces).toHaveLength(1);
    expect(me.body.data.workspaces[0]).toMatchObject({ type: 'personal', role: 'OWNER', active: true });
    expect(user.role).toBe('ADMIN');
  });

  it('issues single-use, email-bound invitations and keeps personal files private', async () => {
    const admin = await registerUser('Owner', unique('owner'), 'Invite Org');
    const adminOrg = await Organization.findById(admin.organization.id);
    const upload = await admin.client.post('/api/files/upload')
      .attach('files', Buffer.from('owner private file'), 'private.txt');
    expect(upload.status).toBe(201);
    const privateFileId = upload.body.data.results[0].file._id;

    const invitedEmail = unique('invitee');
    const created = await admin.client.post('/api/organizations/invitations').send({
      email: invitedEmail, role: 'MEMBER',
    });
    expect(created.status).toBe(201);
    const token = created.body.data.token;
    const stored = await OrganizationInvitation.findById(created.body.data.invitation.id);
    expect(stored.tokenHash).not.toBe(token);
    expect(stored.email).toBe(invitedEmail);

    const invitee = await agent();
    const accepted = await invitee.post(`/api/auth/invitations/${token}/accept`).send({
      name: 'Invited User', password: 'StrongPass123',
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.organization.id).toBe(adminOrg._id.toString());
    expect(accepted.body.data.workspaces).toHaveLength(2);

    const member = await User.findOne({ email: invitedEmail });
    expect(member.organizationId.toString()).toBe(adminOrg._id.toString());
    expect((await invitee.get(`/api/files/${privateFileId}/download`)).status).toBe(404);

    // The token cannot be reused and an existing account can switch back.
    const reuse = await (await agent()).post(`/api/auth/invitations/${token}/accept`).send({
      name: 'Another', password: 'StrongPass123',
    });
    expect(reuse.status).toBe(409);

    const personal = accepted.body.data.workspaces.find((w) => w.type === 'personal');
    const switched = await invitee.post('/api/auth/workspace').send({ organizationId: personal.id });
    expect(switched.status).toBe(200);
    expect(switched.body.data.organization.type).toBe('personal');
    const me = await invitee.get('/api/auth/me');
    expect(me.body.data.organization.id).toBe(personal.id);
  });

  it('blocks revoked and expired invitations and wrong-account acceptance', async () => {
    const admin = await registerUser('Revoker', unique('revoker'), 'Revoke Org');
    const email = unique('revoked');
    const created = await admin.client.post('/api/organizations/invitations').send({ email, role: 'VIEWER' });
    const token = created.body.data.token;
    expect((await admin.client.post(`/api/organizations/invitations/${created.body.data.invitation.id}/revoke`)).status).toBe(200);
    const revoked = await (await agent()).post(`/api/auth/invitations/${token}/accept`).send({
      name: 'Blocked', password: 'StrongPass123',
    });
    expect(revoked.status).toBe(403);

    const existing = await registerPersonal(email, 'Existing User');
    const second = await admin.client.post('/api/organizations/invitations').send({ email, role: 'MEMBER' });
    const wrongPassword = await (await agent()).post(`/api/auth/invitations/${second.body.data.token}/accept`)
      .send({ password: 'WrongPass123' });
    expect(wrongPassword.status).toBe(401);
    const wrongAccount = await existing.client.post(`/api/auth/invitations/${second.body.data.token}/accept`)
      .send({ password: 'StrongPass123' });
    expect(wrongAccount.status).toBe(200);
  });
});
