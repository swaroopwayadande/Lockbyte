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
router.get('/scanner', asyncHandler(controller.scannerHealth));
router.post('/scans/rescan', asyncHandler(controller.rescanAll));
router.post('/files/:fileId/rescan', asyncHandler(controller.rescanOne));
router.get('/quarantine', asyncHandler(controller.quarantined));
router.delete('/quarantine/:fileId', asyncHandler(controller.deleteQuarantined));
router.post('/rotate-keys', asyncHandler(controller.rotateKeys));
router.get('/backups/status', asyncHandler(controller.backupStatus));
router.get('/backups', asyncHandler(controller.backupList));
router.post('/backups', asyncHandler(controller.backupNow));

module.exports = router;
