'use strict';

const bcrypt = require('bcryptjs');
const { User, AuditLog, File } = require('../models');
const { parse } = require('../utils/validate');
const validators = require('../validators');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { pagination, toObjectId } = require('../utils/http');
const audit = require('../services/audit');
const detection = require('../services/detection');
const { requireRole } = require('../middleware/rbac');
const tokenService = require('../services/auth/tokens');

const list = asyncHandler(async (req, res) => {
  const q = parse(validators.queryPagination, req.query);
  const { page, limit, skip } = pagination(q);
  const filter = { organizationId: req.organizationId };
  if (q.role) filter.role = q.role;
  if (q.status) filter.status = q.status;
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      { email: { $regex: q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    ];
  }
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json({ success: true, data: { users: users.map((u) => u.toSafeObject()), total, page, limit, pages: Math.ceil(total / limit) } });
});

const create = asyncHandler(async (req, res) => {
  const data = parse(validators.createUser, req.body);
  if (req.user.role === 'MANAGER' && data.role !== 'EMPLOYEE') throw ApiError.forbidden('Managers may only create employees');
  if (await User.exists({ email: data.email })) throw ApiError.conflict('Email already in use');

  const user = await User.create({
    name: data.name,
    email: data.email,
    passwordHash: await bcrypt.hash(data.password, 12),
    organizationId: req.organizationId,
    role: data.role,
    createdBy: req.user._id,
  });
  await audit.log(req, { action: 'USER_CREATED', resourceType: 'user', resourceId: user._id, metadata: { role: data.role } });
  res.status(201).json({ success: true, data: { user: user.toSafeObject() } });
});

const update = asyncHandler(async (req, res) => {
  const data = parse(validators.updateUser, req.body);
  const user = await User.findOne({ _id: toObjectId(req.params.userId, 'userId'), organizationId: req.organizationId });
  if (!user) throw ApiError.notFound('User not found');
  if (user._id.toString() === req.user._id.toString() && data.role && data.role !== req.user.role) {
    throw ApiError.forbidden('You cannot change your own role');
  }
  if (req.user.role === 'MANAGER' && data.role) throw ApiError.forbidden('Managers cannot change roles');

  if (data.role && data.role !== user.role) {
    await detection.evaluate(req.organizationId, {
      type: 'PRIVILEGE_CHANGE', subject: user._id, userId: user._id, userEmail: user.email,
      description: `Role changed from ${user.role} to ${data.role} by ${req.user.email}.`,
      metadata: { from: user.role, to: data.role, actor: req.user.email },
    });
    await audit.log(req, { action: 'USER_ROLE_CHANGED', resourceType: 'user', resourceId: user._id, metadata: { from: user.role, to: data.role } });
  }
  if (data.status && data.status !== user.status) {
    if (data.status === 'suspended') {
      user.suspendedAt = new Date();
      user.suspendedBy = req.user._id;
      await tokenService.revokeAllForUser(user._id, 'ACCOUNT_SUSPENDED');
    } else {
      user.suspendedAt = null;
      user.suspendedBy = null;
    }
    await audit.log(req, { action: data.status === 'suspended' ? 'USER_SUSPENDED' : 'USER_REACTIVATED', resourceType: 'user', resourceId: user._id });
  }
  if (data.name) user.name = data.name;
  if (data.role) user.role = data.role;
  if (data.status) user.status = data.status;
  await user.save();
  res.json({ success: true, data: { user: user.toSafeObject() } });
});

const activity = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const userId = toObjectId(req.params.userId, 'userId');
  const target = await User.findOne({ _id: userId, organizationId: req.organizationId });
  if (!target) throw ApiError.notFound('User not found');
  const filter = { organizationId: req.organizationId, userId };
  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort({ happenedAt: -1 }).skip(skip).limit(limit),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ success: true, data: { logs, total, page, limit, pages: Math.ceil(total / limit) } });
});

const stats = asyncHandler(async (req, res) => {
  const userId = toObjectId(req.params.userId, 'userId');
  const target = await User.findOne({ _id: userId, organizationId: req.organizationId });
  if (!target) throw ApiError.notFound('User not found');
  const [files, uploads] = await Promise.all([
    File.countDocuments({ organizationId: req.organizationId, ownerId: userId, deletedAt: null }),
    File.aggregate([
      { $match: { organizationId: target.organizationId, ownerId: userId } },
      { $group: { _id: null, bytes: { $sum: '$size' } } },
    ]),
  ]);
  res.json({ success: true, data: { files, bytes: uploads[0]?.bytes || 0 } });
});

module.exports = { list, create, update, activity, stats };
