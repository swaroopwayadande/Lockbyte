'use strict';

const express = require('express');
const controller = require('../controllers/notification.controller');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth);
router.get('/', asyncHandler(controller.list));
router.patch('/:notificationId/read', asyncHandler(controller.markRead));
router.patch('/read-all', asyncHandler(controller.markAllRead));
router.delete('/:notificationId', asyncHandler(controller.remove));

module.exports = router;
