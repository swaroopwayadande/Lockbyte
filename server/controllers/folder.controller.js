'use strict';

const { Folder, File } = require('../models');
const { parse } = require('../utils/validate');
const validators = require('../validators');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { toObjectId } = require('../utils/http');
const audit = require('../services/audit');

const list = asyncHandler(async (req, res) => {
  const folders = await Folder.find({
    organizationId: req.organizationId,
    ownerId: req.user._id,
    deletedAt: null,
  }).sort({ name: 1 });
  res.json({ success: true, data: { folders } });
});

const create = asyncHandler(async (req, res) => {
  const data = parse(validators.folderCreate, req.body);
  if (data.parentId) {
    const parent = await Folder.findOne({ _id: toObjectId(data.parentId, 'parentId'), organizationId: req.organizationId, ownerId: req.user._id });
    if (!parent) throw ApiError.notFound('Parent folder not found');
  }
  const folder = await Folder.create({
    organizationId: req.organizationId,
    ownerId: req.user._id,
    parentId: data.parentId || null,
    name: data.name,
  });
  await audit.log(req, { action: 'FOLDER_CREATED', resourceType: 'folder', resourceId: folder._id });
  res.status(201).json({ success: true, data: { folder } });
});

const remove = asyncHandler(async (req, res) => {
  const folder = await Folder.findOne({ _id: toObjectId(req.params.folderId, 'folderId'), organizationId: req.organizationId, ownerId: req.user._id });
  if (!folder) throw ApiError.notFound('Folder not found');
  const children = await Folder.countDocuments({ parentId: folder._id, deletedAt: null });
  const files = await File.countDocuments({ folderId: folder._id, deletedAt: null });
  if (children || files) throw ApiError.conflict('Move or delete the contents before deleting this folder');
  folder.deletedAt = new Date();
  await folder.save();
  await audit.log(req, { action: 'FOLDER_DELETED', resourceType: 'folder', resourceId: folder._id });
  res.json({ success: true, data: {} });
});

module.exports = { list, create, remove };
