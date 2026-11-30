#!/usr/bin/env node
'use strict';

/** Safe, idempotent migration: create memberships and personal-org markers. */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('../server/node_modules/mongoose');
const { User, Organization, OrganizationMembership } = require('../server/models');
const detection = require('../server/services/detection');

async function main() {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/lockbyte');
  let created = 0;
  let organizations = 0;
  const users = await User.find({}).select('_id organizationId role');
  for (const user of users) {
    const org = await Organization.findById(user.organizationId);
    if (!org) continue;
    if (org.type === undefined || org.type === null) {
      org.type = 'organization';
      await org.save();
      organizations += 1;
    }
    const exists = await OrganizationMembership.exists({ userId: user._id, organizationId: org._id });
    if (!exists) {
      await OrganizationMembership.create({
        organizationId: org._id,
        userId: user._id,
        role: org.ownerId.toString() === user._id.toString() ? 'OWNER' : (user.role === 'ADMIN' ? 'ADMIN' : 'MEMBER'),
      });
      created += 1;
    }
  }
  const orgs = await Organization.find({});
  for (const org of orgs) {
    // eslint-disable-next-line no-await-in-loop
    await detection.seedRules(org._id, org.ownerId);
  }
  console.log(JSON.stringify({ users: users.length, membershipsCreated: created, organizationsMarked: organizations }));
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(`Migration failed: ${error.message}`);
  process.exit(1);
});
