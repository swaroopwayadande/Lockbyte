'use strict';

const { z } = require('zod');

const id = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier');
const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(10, 'Password must be at least 10 characters').max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');
const name = z.string().trim().min(2).max(100);

const register = z.object({
  name,
  email,
  password,
  confirmPassword: z.string(),
  organizationName: z.string().trim().min(2).max(100).optional(),
  mode: z.enum(['personal', 'organization']).optional(),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

const login = z.object({
  email,
  password: z.string().min(1).max(128),
  mfaCode: z.string().trim().max(32).optional(),
  recoveryCode: z.string().trim().max(32).optional(),
}).strict();

const refresh = z.object({}).strict();

const workspaceSwitch = z.object({ organizationId: id }).strict();

const invitationCreate = z.object({
  email,
  role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']),
  expiresInHours: z.number().int().min(1).max(24 * 30).optional(),
}).strict();

const invitationAccept = z.object({
  name: name.optional(),
  password: z.string().max(128).optional(),
}).strict();

const createUser = z.object({
  name,
  email,
  password,
  role: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE']),
}).strict();

const updateUser = z.object({
  name: name.optional(),
  role: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'No changes supplied');

const changePassword = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: password,
}).strict();

const mfaVerify = z.object({ code: z.string().trim().min(6).max(32) }).strict();

const folderCreate = z.object({
  name: z.string().trim().min(1).max(120),
  parentId: id.nullable().optional(),
}).strict();

const fileUpdate = z.object({
  originalName: z.string().trim().min(1).max(180).optional(),
  folderId: id.nullable().optional(),
  isStarred: z.boolean().optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'No changes supplied');

const shareFile = z.object({
  userId: id,
  access: z.enum(['VIEWER', 'EDITOR']),
}).strict();

const shareLinkCreate = z.object({
  expiresInHours: z.number().int().min(1).max(24 * 90),
  password: z.string().min(6).max(128).optional(),
  maxDownloads: z.number().int().min(1).max(10000).nullable().optional(),
}).strict();

const linkAccess = z.object({ password: z.string().max(128).optional() }).strict();

const queryPagination = z.object({
  page: z.string().regex(/^\d+$/).optional(),
  limit: z.string().regex(/^\d+$/).optional(),
  search: z.string().trim().max(120).optional(),
  role: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE']).optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']).optional(),
  status: z.string().trim().max(40).optional(),
  action: z.string().trim().max(100).optional(),
  from: z.string().trim().max(30).optional(),
  to: z.string().trim().max(30).optional(),
}).strict();

const securityUpdate = z.object({
  status: z.enum(['OPEN', 'INVESTIGATING', 'RESOLVED']),
  notes: z.string().trim().max(2000).optional(),
}).strict();

const detectionRuleUpdate = z.object({
  enabled: z.boolean().optional(),
  threshold: z.number().int().min(1).max(10000).optional(),
  windowMs: z.number().int().min(1000).max(86400000).optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']).optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'No changes supplied');

module.exports = {
  id,
  email,
  password,
  name,
  register,
  login,
  refresh,
  workspaceSwitch,
  invitationCreate,
  invitationAccept,
  createUser,
  updateUser,
  changePassword,
  mfaVerify,
  folderCreate,
  fileUpdate,
  shareFile,
  shareLinkCreate,
  linkAccess,
  queryPagination,
  securityUpdate,
  detectionRuleUpdate,
};
