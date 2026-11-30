'use strict';

const express = require('express');
const controller = require('../controllers/organization.controller');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth);
router.get('/', asyncHandler(controller.get));
router.patch('/', requireRole('ADMIN'), asyncHandler(controller.update));
router.get('/members', asyncHandler(controller.members));
router.get('/invitations', requireRole('ADMIN'), asyncHandler(controller.invitations));
router.post('/invitations', requireRole('ADMIN'), asyncHandler(controller.createInvitation));
router.post('/invitations/:invitationId/revoke', requireRole('ADMIN'), asyncHandler(controller.revokeInvitation));

module.exports = router;
