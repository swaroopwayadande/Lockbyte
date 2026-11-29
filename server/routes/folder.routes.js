'use strict';

const express = require('express');
const controller = require('../controllers/folder.controller');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth);
router.get('/', asyncHandler(controller.list));
router.post('/', asyncHandler(controller.create));
router.delete('/:folderId', asyncHandler(controller.remove));

module.exports = router;
