'use strict';

const express = require('express');
const controller = require('../controllers/file.controller');
const share = require('../controllers/share.controller');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(controller.list));
router.post('/upload', controller.upload, asyncHandler(controller.uploadFiles));
router.get('/:fileId', asyncHandler(controller.getById));
router.patch('/:fileId', asyncHandler(controller.update));
router.delete('/:fileId', asyncHandler(controller.remove));
router.get('/:fileId/download', asyncHandler(controller.download));
router.get('/:fileId/preview', asyncHandler(controller.preview));

router.post('/:fileId/permissions', asyncHandler(share.grantPermission));
router.patch('/:fileId/permissions/:userId', asyncHandler(share.updatePermission));
router.delete('/:fileId/permissions/:userId', asyncHandler(share.revokePermission));
router.post('/:fileId/links', asyncHandler(share.createLink));

module.exports = router;
