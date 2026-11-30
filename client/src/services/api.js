import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  timeout: 30000,
});

let csrfToken = null;
let refreshPromise = null;

export async function initCsrf() {
  const { data } = await api.get('/auth/csrf');
  csrfToken = data?.data?.csrfToken || null;
  if (csrfToken) api.defaults.headers.common['X-CSRF-Token'] = csrfToken;
  return csrfToken;
}

api.interceptors.request.use((config) => {
  if (csrfToken) config.headers['X-CSRF-Token'] = csrfToken;
  return config;
});

const AUTH_FREE = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/csrf', '/auth/invitations/'];

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const url = original?.url || '';
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !AUTH_FREE.some((path) => url.includes(path))
    ) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = api.post('/auth/refresh').finally(() => { refreshPromise = null; });
        }
        await refreshPromise;
        return api(original);
      } catch (refreshError) {
        window.dispatchEvent(new CustomEvent('lockbyte:session-expired'));
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);

export function errorMessage(error) {
  return (
    error?.response?.data?.error ||
    error?.response?.data?.message ||
    error?.message ||
    'Something went wrong. Please try again.'
  );
}

export default api;
