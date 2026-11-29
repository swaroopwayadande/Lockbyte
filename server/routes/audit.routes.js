'use strict';

const express = require('express');
const controller = require('../controllers/audit.controller');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));
router.get('/', asyncHandler(controller.list));
router.get('/export', asyncHandler(controller.exportCsv));

module.exports = router;
