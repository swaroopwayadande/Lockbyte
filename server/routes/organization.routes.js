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

module.exports = router;
