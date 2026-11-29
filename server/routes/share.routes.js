'use strict';

const express = require('express');
const controller = require('../controllers/share.controller');
const { requireAuth } = require('../middleware/auth');
const { linkLimiter } = require('../middleware/rateLimit');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

// Public, token-gated share link endpoints. No organization data is exposed
// without possession of the unguessable token (and optional password).
router.get('/t/:token', linkLimiter, asyncHandler(controller.linkMetadata));
router.post('/t/:token/download', linkLimiter, asyncHandler(controller.linkDownload));

// Authenticated link management.
router.use(requireAuth);
router.get('/links', asyncHandler(controller.listLinks));
router.delete('/links/:linkId', asyncHandler(controller.revokeLink));

module.exports = router;
