'use strict';

const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const bcrypt = require('bcryptjs');
const { MFAConfiguration, User } = require('../../models');
const { encryptSecret, decryptSecret } = require('../crypto');
const ApiError = require('../../utils/ApiError');

const ISSUER = 'Lockbyte';
const RECOVERY_CODE_COUNT = 10;

function generateRecoveryCodes() {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const part = () => require('crypto').randomBytes(4).toString('hex').toUpperCase();
    return `${part()}-${part()}`;
  });
}

async function beginSetup(user) {
  const secret = speakeasy.generateSecret({
    name: `${ISSUER} (${user.email})`,
    issuer: ISSUER,
    length: 32,
  });
  const encryptedSecret = encryptSecret(secret.base32);
  await MFAConfiguration.findOneAndUpdate(
    { userId: user._id },
    {
      $set: {
        organizationId: user.organizationId,
        encryptedSecret,
        enabled: false,
        verifiedAt: null,
      },
    },
    { upsert: true, new: true }
  );
  const otpauthUrl = speakeasy.otpauthURL({
    secret: secret.base32,
    label: `${ISSUER}:${user.email}`,
    issuer: ISSUER,
    encoding: 'base32',
  });
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 256 });
  return { secret: secret.base32, otpauthUrl, qrCodeDataUrl };
}

function readConfig(userId) {
  return MFAConfiguration.findOne({ userId, enabled: true });
}

function verifyTotp(secret, token) {
  if (typeof token !== 'string' || !/^\d{6}$/.test(token)) return false;
  return speakeasy.totp.verify({
    secret,
    encoding: 'base32',
    token,
    window: 1,
  });
}

async function completeSetup(user, token) {
  const config = await MFAConfiguration.findOne({ userId: user._id, enabled: false });
  if (!config) throw ApiError.badRequest('No MFA setup in progress');
  const secret = decryptSecret(config.encryptedSecret);
  if (!verifyTotp(secret, token)) throw ApiError.badRequest('Invalid verification code');

  const recoveryCodes = generateRecoveryCodes();
  config.recoveryCodeHashes = await Promise.all(recoveryCodes.map((code) => bcrypt.hash(code, 10)));
  config.enabled = true;
  config.verifiedAt = new Date();
  await config.save();
  user.mfaEnabled = true;
  user.mfaConfigId = config._id;
  await user.save();
  return { recoveryCodes };
}

/**
 * Verify a login MFA challenge. Accepts a 6-digit TOTP code or a single-use
 * recovery code. Returns 'totp' or 'recovery'.
 */
async function verifyChallenge(userId, token) {
  const config = await readConfig(userId);
  if (!config) throw ApiError.badRequest('MFA is not enabled for this account');
  if (typeof token !== 'string' || !token.trim()) throw ApiError.badRequest('Verification code is required');

  const secret = decryptSecret(config.encryptedSecret);
  if (verifyTotp(secret, token.trim())) {
    config.lastUsedAt = new Date();
    await config.save();
    return 'totp';
  }

  if (config.recoveryCodeHashes.length) {
    for (let i = 0; i < config.recoveryCodeHashes.length; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      if (await bcrypt.compare(token.trim(), config.recoveryCodeHashes[i])) {
        config.recoveryCodeHashes.splice(i, 1);
        config.lastUsedAt = new Date();
        await config.save();
        return 'recovery';
      }
    }
  }
  return null;
}

async function regenerateRecoveryCodes(userId) {
  const config = await readConfig(userId);
  if (!config) throw ApiError.badRequest('MFA is not enabled for this account');
  const recoveryCodes = generateRecoveryCodes();
  config.recoveryCodeHashes = await Promise.all(recoveryCodes.map((code) => bcrypt.hash(code, 10)));
  await config.save();
  return { recoveryCodes };
}

async function disable(userId) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('User not found');
  await MFAConfiguration.deleteOne({ userId });
  user.mfaEnabled = false;
  user.mfaConfigId = undefined;
  await user.save();
}

module.exports = {
  beginSetup,
  completeSetup,
  verifyChallenge,
  regenerateRecoveryCodes,
  disable,
  readConfig,
};
