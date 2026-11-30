'use strict';

const request = require('supertest');
const app = require('../app');
const { User, Organization, DetectionRule, OrganizationMembership } = require('../models');
const detection = require('../services/detection');
const bcrypt = require('bcryptjs');

async function agent() {
  const client = request.agent(app);
  const response = await client.get('/api/auth/csrf');
  const csrf = response.body.data.csrfToken;
  client.set('X-CSRF-Token', csrf);
  return client;
}

async function registerUser(name, email, organizationName = 'Test Org') {
  const client = await agent();
  const response = await client.post('/api/auth/register').send({
    name,
    email,
    password: 'StrongPass123',
    confirmPassword: 'StrongPass123',
    organizationName,
  });
  if (response.status !== 201) throw new Error(`Registration failed: ${JSON.stringify(response.body)}`);
  return { client, user: response.body.data.user, organization: response.body.data.organization, csrf: client };
}

async function createMember(orgId, email, role = 'EMPLOYEE', createdBy) {
  const user = await User.create({
    name: email.split('@')[0],
    email,
    passwordHash: await bcrypt.hash('StrongPass123', 4),
    organizationId: orgId,
    role,
    createdBy,
  });
  await OrganizationMembership.create({
    organizationId: orgId,
    userId: user._id,
    role: role === 'ADMIN' ? 'ADMIN' : role === 'MANAGER' ? 'ADMIN' : role === 'VIEWER' ? 'VIEWER' : 'MEMBER',
  });
  return user;
}

async function loginAs(email, password = 'StrongPass123') {
  const client = await agent();
  const response = await client.post('/api/auth/login').send({ email, password });
  if (response.status !== 200) throw new Error(`Login failed: ${JSON.stringify(response.body)}`);
  return client;
}

async function loginWithMfa(email, code) {
  const client = await agent();
  const response = await client.post('/api/auth/login').send({ email, password: 'StrongPass123', mfaCode: code });
  if (response.status !== 200) throw new Error(`MFA login failed: ${JSON.stringify(response.body)}`);
  return client;
}

async function cleanup() {
  const collections = Object.values(require('mongoose').connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

module.exports = { agent, registerUser, createMember, loginAs, loginWithMfa, cleanup, request, app };
