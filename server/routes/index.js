'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use('/auth', require('./auth.routes'));
router.use('/users', require('./user.routes'));
router.use('/files', require('./file.routes'));
router.use('/shares', require('./share.routes'));
router.use('/folders', require('./folder.routes'));
router.use('/organizations', require('./organization.routes'));
router.use('/audit', require('./audit.routes'));
router.use('/security', require('./security.routes'));
router.use('/notifications', require('./notification.routes'));
router.use('/admin', require('./admin.routes'));

const { health } = require('../controllers/health.controller');
router.get('/health', asyncHandler(health));

module.exports = router;
