'use strict';

const { Notification } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { pagination } = require('../utils/http');

const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { userId: req.user._id, organizationId: req.organizationId };
  if (req.query.unread === 'true') filter.read = false;
  const [notifications, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, read: false }),
  ]);
  res.json({ success: true, data: { notifications, total, unread, page, limit, pages: Math.ceil(total / limit) } });
});

const markRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.notificationId, userId: req.user._id, organizationId: req.organizationId },
    { read: true, readAt: new Date() },
    { new: true }
  );
  if (!notification) throw require('../utils/ApiError').notFound('Notification not found');
  res.json({ success: true, data: { notification } });
});

const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, organizationId: req.organizationId, read: false }, { read: true, readAt: new Date() });
  res.json({ success: true, data: {} });
});

const remove = asyncHandler(async (req, res) => {
  await Notification.deleteOne({ _id: req.params.notificationId, userId: req.user._id, organizationId: req.organizationId });
  res.json({ success: true, data: {} });
});

module.exports = { list, markRead, markAllRead, remove };
