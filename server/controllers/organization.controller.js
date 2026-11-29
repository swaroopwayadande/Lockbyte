'use strict';

const { Organization } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/audit');

const get = asyncHandler(async (req, res) => {
  const organization = await Organization.findById(req.organizationId).select('name slug plan settings createdAt');
  if (!organization) throw ApiError.notFound('Organization not found');
  res.json({ success: true, data: { organization } });
});

const update = asyncHandler(async (req, res) => {
  const { name, allowEmployeeSharing, allowExternalLinks, maxStorageBytes } = req.body || {};
  const organization = await Organization.findById(req.organizationId);
  if (!organization) throw ApiError.notFound('Organization not found');
  if (typeof name === 'string' && name.trim().length >= 2) organization.name = name.trim().slice(0, 100);
  if (typeof allowEmployeeSharing === 'boolean') organization.settings.allowEmployeeSharing = allowEmployeeSharing;
  if (typeof allowExternalLinks === 'boolean') organization.settings.allowExternalLinks = allowExternalLinks;
  if (Number.isFinite(maxStorageBytes) && maxStorageBytes > 0) organization.settings.maxStorageBytes = maxStorageBytes;
  await organization.save();
  await audit.log(req, { action: 'ORGANIZATION_SETTINGS_UPDATED', resourceType: 'organization', resourceId: organization._id });
  res.json({ success: true, data: { organization } });
});

module.exports = { get, update };
