'use strict';

const { Notification, User } = require('../../models');
const logger = require('../../config/logger');

let io = null;

function setSocketServer(server) {
  io = server;
}

function emitToUser(userId, event, payload) {
  if (!io) return;
  try {
    io.to(`user:${String(userId)}`).emit(event, payload);
  } catch (error) {
    logger.warn('Socket emit failed', { reason: error.message });
  }
}

async function create({ organizationId, userId, type, title, message, data = {} }) {
  const notification = await Notification.create({
    organizationId,
    userId,
    type,
    title,
    message: (message || '').slice(0, 1000),
    data,
  });
  emitToUser(userId, 'notification:new', {
    id: notification._id.toString(),
    type,
    title,
    message: notification.message,
    createdAt: notification.createdAt,
  });
  return notification;
}

async function createForAdmins(organizationId, payload) {
  const admins = await User.find({ organizationId, role: 'ADMIN', status: 'active' }).select('_id');
  return Promise.all(admins.map((admin) => create({ organizationId, userId: admin._id, ...payload })));
}

module.exports = { setSocketServer, emitToUser, create, createForAdmins };
