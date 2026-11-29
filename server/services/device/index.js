'use strict';

const { UserDevice } = require('../../models');
const { deviceId, clientIp, userAgent } = require('../../utils/http');

/**
 * Records a successful login device and reports whether it (or its IP) was
 * previously seen. This is a heuristic for informational alerts only - it is
 * not an authentication control.
 */
async function observeLogin(user, req) {
  const id = deviceId(req);
  const ip = clientIp(req);
  const ua = userAgent(req);
  const existing = await UserDevice.findOne({ userId: user._id, deviceId: id });
  const knownIp = await UserDevice.exists({ userId: user._id, ip });
  const isNewDevice = !existing;
  const isNewIp = !knownIp;

  if (existing) {
    existing.ip = ip;
    existing.userAgent = ua;
    existing.lastSeenAt = new Date();
    await existing.save();
  } else {
    await UserDevice.create({
      userId: user._id,
      organizationId: user.organizationId,
      deviceId: id,
      ip,
      userAgent: ua,
    });
  }
  return { isNewDevice, isNewIp, deviceId: id, ip };
}

module.exports = { observeLogin };
