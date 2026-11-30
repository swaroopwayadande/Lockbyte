'use strict';

const express = require('express');
const controller = require('../controllers/auth.controller');
const { requireAuth } = require('../middleware/auth');
const { authLimiter, refreshLimiter, mfaLimiter } = require('../middleware/rateLimit');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get('/csrf', asyncHandler(controller.csrf));
router.post('/register', authLimiter, asyncHandler(controller.register));
router.post('/login', authLimiter, asyncHandler(controller.login));
router.post('/refresh', refreshLimiter, asyncHandler(controller.refresh));
router.post('/logout', requireAuth, asyncHandler(controller.logout));
router.get('/me', requireAuth, asyncHandler(controller.me));
router.post('/workspace', requireAuth, asyncHandler(controller.switchWorkspace));
router.post('/invitations/:token/accept', authLimiter, asyncHandler(controller.acceptInvitation));
router.post('/change-password', requireAuth, asyncHandler(controller.changePassword));

router.post('/mfa/setup', requireAuth, mfaLimiter, asyncHandler(controller.setupMfa));
router.post('/mfa/verify-setup', requireAuth, mfaLimiter, asyncHandler(controller.verifyMfaSetup));
router.post('/mfa/recovery-codes', requireAuth, mfaLimiter, asyncHandler(controller.regenerateRecovery));
router.post('/mfa/disable', requireAuth, mfaLimiter, asyncHandler(controller.disableMfa));

module.exports = router;
