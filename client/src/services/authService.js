import api from './api';

export const authService = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data.data),
  logout: () => api.post('/auth/logout').then((r) => r.data.data),
  me: () => api.get('/auth/me').then((r) => r.data.data),
  switchWorkspace: (organizationId) => api.post('/auth/workspace', { organizationId }).then((r) => r.data.data),
  acceptInvitation: (token, payload) => api.post(`/auth/invitations/${token}/accept`, payload).then((r) => r.data.data),
  changePassword: (payload) => api.post('/auth/change-password', payload).then((r) => r.data.data),
  setupMfa: () => api.post('/auth/mfa/setup').then((r) => r.data.data),
  verifyMfa: (code) => api.post('/auth/mfa/verify-setup', { code }).then((r) => r.data.data),
  recoveryCodes: () => api.post('/auth/mfa/recovery-codes').then((r) => r.data.data),
  disableMfa: (password) => api.post('/auth/mfa/disable', { password }).then((r) => r.data.data),
};
