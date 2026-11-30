import api from './api';

export const platformService = {
  users: (params) => api.get('/users', { params }).then((r) => r.data.data),
  createUser: (payload) => api.post('/users', payload).then((r) => r.data.data),
  updateUser: (id, payload) => api.patch(`/users/${id}`, payload).then((r) => r.data.data),
  userActivity: (id, params) => api.get(`/users/${id}/activity`, { params }).then((r) => r.data.data),

  links: (params) => api.get('/shares/links', { params }).then((r) => r.data.data),
  revokeLink: (id) => api.delete(`/shares/links/${id}`).then((r) => r.data.data),
  linkMetadata: (token) => api.get(`/shares/t/${token}`).then((r) => r.data.data),
  linkDownload: (token, password) => api.post(`/shares/t/${token}/download`, { password }, { responseType: 'blob' }).then((r) => r.data),

  audit: (params) => api.get('/audit', { params }).then((r) => r.data.data),
  auditExportUrl: () => '/api/audit/export',

  securityStats: () => api.get('/security/stats').then((r) => r.data.data),
  events: (params) => api.get('/security/events', { params }).then((r) => r.data.data),
  event: (id) => api.get(`/security/events/${id}`).then((r) => r.data.data),
  updateEvent: (id, payload) => api.patch(`/security/events/${id}`, payload).then((r) => r.data.data),
  rules: () => api.get('/security/rules').then((r) => r.data.data),
  updateRule: (id, payload) => api.patch(`/security/rules/${id}`, payload).then((r) => r.data.data),

  notifications: (params) => api.get('/notifications', { params }).then((r) => r.data.data),
  markRead: (id) => api.patch(`/notifications/${id}/read`).then((r) => r.data.data),
  markAllRead: () => api.patch('/notifications/read-all').then((r) => r.data.data),
  removeNotification: (id) => api.delete(`/notifications/${id}`).then((r) => r.data.data),

  adminOverview: () => api.get('/admin/overview').then((r) => r.data.data),
  adminFiles: (params) => api.get('/admin/files', { params }).then((r) => r.data.data),
  adminLinks: (params) => api.get('/admin/links', { params }).then((r) => r.data.data),
  adminRevokeLink: (id) => api.post(`/admin/links/${id}/revoke`).then((r) => r.data.data),
  adminScans: (params) => api.get('/admin/scans', { params }).then((r) => r.data.data),
  rotateKeys: () => api.post('/admin/rotate-keys').then((r) => r.data.data),

  organization: () => api.get('/organizations').then((r) => r.data.data),
  updateOrganization: (payload) => api.patch('/organizations', payload).then((r) => r.data.data),

  members: (params) => api.get('/organizations/members', { params }).then((r) => r.data.data),
  invitations: (params) => api.get('/organizations/invitations', { params }).then((r) => r.data.data),
  inviteMember: (payload) => api.post('/organizations/invitations', payload).then((r) => r.data.data),
  revokeInvitation: (id) => api.post(`/organizations/invitations/${id}/revoke`).then((r) => r.data.data),

  scannerHealth: () => api.get('/admin/scanner').then((r) => r.data.data),
  quarantinedFiles: (params) => api.get('/admin/quarantine', { params }).then((r) => r.data.data),
  rescanFile: (id) => api.post(`/admin/files/${id}/rescan`).then((r) => r.data.data),
  rescanAll: () => api.post('/admin/scans/rescan').then((r) => r.data.data),
  monitorHealth: () => api.get('/security/monitor/health').then((r) => r.data.data),
  backupStatus: () => api.get('/admin/backups/status').then((r) => r.data.data),
};
