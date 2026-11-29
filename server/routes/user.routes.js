'use strict';

const express = require('express');
const controller = require('../controllers/user.controller');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(controller.list));
router.post('/', requireRole('ADMIN', 'MANAGER'), asyncHandler(controller.create));
router.patch('/:userId', requireRole('ADMIN', 'MANAGER'), asyncHandler(controller.update));
router.get('/:userId/activity', requireRole('ADMIN', 'MANAGER'), asyncHandler(controller.activity));
router.get('/:userId/stats', requireRole('ADMIN', 'MANAGER'), asyncHandler(controller.stats));

module.exports = router;
