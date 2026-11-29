'use strict';

const express = require('express');
const controller = require('../controllers/admin.controller');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

router.get('/overview', asyncHandler(controller.overview));
router.get('/files', asyncHandler(controller.organizationFiles));
router.get('/links', asyncHandler(controller.links));
router.post('/links/:linkId/revoke', asyncHandler(controller.revokeLink));
router.get('/scans', asyncHandler(controller.scans));
router.post('/rotate-keys', asyncHandler(controller.rotateKeys));

module.exports = router;
