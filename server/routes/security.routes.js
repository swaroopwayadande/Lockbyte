'use strict';

const express = require('express');
const controller = require('../controllers/security.controller');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

router.get('/stats', asyncHandler(controller.stats));
router.get('/events', asyncHandler(controller.list));
router.get('/events/:eventId', asyncHandler(controller.getById));
router.patch('/events/:eventId', asyncHandler(controller.update));
router.post('/events/:eventId/acknowledge', asyncHandler(controller.acknowledge));
router.get('/rules', asyncHandler(controller.rules));
router.patch('/rules/:ruleId', asyncHandler(controller.updateRule));

module.exports = router;
