'use strict';

const { Server } = require('socket.io');
const config = require('../config');
const { verifyAccess } = require('../services/auth/tokens');
const { User, Organization } = require('../models');
const notification = require('../services/notification');
const logger = require('../config/logger');

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function init(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: config.socket.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean),
      credentials: true,
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
    maxHttpBufferSize: 1e5,
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie || '');
      const token = cookies[config.auth.sessionCookieName] || socket.handshake.auth?.token;
      if (!token) return next(new Error('Unauthorized'));
      const payload = verifyAccess(token);
      const user = await User.findById(payload.sub);
      const org = await Organization.findById(payload.org);
      if (!user || user.status !== 'active' || !org || org.status !== 'active') return next(new Error('Unauthorized'));
      socket.data.userId = user._id.toString();
      socket.data.organizationId = org._id.toString();
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    // Rooms are keyed by authenticated identity only; clients cannot join
    // arbitrary rooms and therefore cannot eavesdrop on other organizations.
    socket.join(`user:${socket.data.userId}`);
    socket.join(`org:${socket.data.organizationId}`);
    if (socket.data.role === 'ADMIN') socket.join(`admins:${socket.data.organizationId}`);
    logger.debug('Socket connected', { userId: socket.data.userId });

    socket.on('notification:mark-read', async (notificationId) => {
      try {
        const { Notification } = require('../models');
        await Notification.updateOne(
          { _id: notificationId, userId: socket.data.userId, organizationId: socket.data.organizationId },
          { read: true, readAt: new Date() }
        );
      } catch (error) {
        logger.warn('Socket notification update failed', { reason: error.message });
      }
    });
  });

  notification.setSocketServer(io);
  return io;
}

module.exports = { init };
