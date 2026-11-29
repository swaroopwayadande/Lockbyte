import api from './api';

export const fileService = {
  list: (params) => api.get('/files', { params }).then((r) => r.data.data),
  get: (id) => api.get(`/files/${id}`).then((r) => r.data.data),
  upload: (files, folderId, onProgress) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    if (folderId) form.append('folderId', folderId);
    return api.post('/files/upload', form, {
      onUploadProgress: (event) => {
        if (onProgress && event.total) onProgress(Math.round((event.loaded * 100) / event.total));
      },
    }).then((r) => r.data.data);
  },
  update: (id, payload) => api.patch(`/files/${id}`, payload).then((r) => r.data.data),
  remove: (id) => api.delete(`/files/${id}`).then((r) => r.data.data),
  downloadUrl: (id) => `/api/files/${id}/download`,
  previewUrl: (id) => `/api/files/${id}/preview`,
  grant: (id, userId, access) => api.post(`/files/${id}/permissions`, { userId, access }).then((r) => r.data.data),
  changePermission: (id, userId, access) => api.patch(`/files/${id}/permissions/${userId}`, { userId, access }).then((r) => r.data.data),
  revoke: (id, userId) => api.delete(`/files/${id}/permissions/${userId}`).then((r) => r.data.data),
  createLink: (id, payload) => api.post(`/files/${id}/links`, payload).then((r) => r.data.data),
  folders: () => api.get('/folders').then((r) => r.data.data),
  createFolder: (payload) => api.post('/folders', payload).then((r) => r.data.data),
  deleteFolder: (id) => api.delete(`/folders/${id}`).then((r) => r.data.data),
};
