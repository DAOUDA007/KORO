import { api } from './client.js';

const data = (p) => p.then((r) => r.data);

export const authApi = {
  register: (body) => data(api.post('/auth/register', body)),
  login: (body) => data(api.post('/auth/login', body)),
  logout: (refreshToken) => data(api.post('/auth/logout', { refreshToken })),
  me: () => data(api.get('/auth/me')),
};

export const usersApi = {
  get: (key) => data(api.get(`/users/${encodeURIComponent(key)}`)),
  updateMe: (body) => data(api.patch('/users/me', body)),
  becomeMerchant: () => data(api.post('/users/me/become-merchant')),
  follow: (id) => data(api.put(`/users/${id}/follow`)),
  unfollow: (id) => data(api.delete(`/users/${id}/follow`)),
  videos: (id, params) => data(api.get(`/users/${id}/videos`, { params })),
  offers: (id, params) => data(api.get(`/users/${id}/offers`, { params })),
};

export const videosApi = {
  feed: (params) => data(api.get('/videos/feed', { params })),
  get: (id) => data(api.get(`/videos/${id}`)),
  create: (body) => data(api.post('/videos', body)),
  update: (id, body) => data(api.patch(`/videos/${id}`, body)),
  remove: (id) => data(api.delete(`/videos/${id}`)),
  like: (id) => data(api.put(`/videos/${id}/like`)),
  unlike: (id) => data(api.delete(`/videos/${id}/like`)),
  share: (id) => data(api.post(`/videos/${id}/share`)),
  view: (id) => data(api.post(`/videos/${id}/view`)),
  comments: (id, params) => data(api.get(`/videos/${id}/comments`, { params })),
  addComment: (id, body) => data(api.post(`/videos/${id}/comments`, { body })),
};

export const offersApi = {
  list: (params) => data(api.get('/offers', { params })),
  get: (id) => data(api.get(`/offers/${id}`)),
  create: (body) => data(api.post('/offers', body)),
  update: (id, body) => data(api.patch(`/offers/${id}`, body)),
  setActive: (id, isActive) => data(api.put(`/offers/${id}/active`, { isActive })),
};

export const conversationsApi = {
  list: (params) => data(api.get('/conversations', { params })),
  open: (body) => data(api.post('/conversations', body)),
  get: (id) => data(api.get(`/conversations/${id}`)),
  unread: () => data(api.get('/conversations/unread-count')),
  messages: (id, params) => data(api.get(`/conversations/${id}/messages`, { params })),
  send: (id, body) => data(api.post(`/conversations/${id}/messages`, body)),
  read: (id, upToSeq) => data(api.post(`/conversations/${id}/read`, { upToSeq })),
};

export const ordersApi = {
  create: (body) => data(api.post('/orders', body)),
  list: (params) => data(api.get('/orders', { params })),
  get: (id) => data(api.get(`/orders/${id}`)),
  changeStatus: (id, status, note = '') => data(api.patch(`/orders/${id}/status`, { status, note })),
};

export const metaApi = {
  get: () => data(api.get('/meta')),
};

/** Upload multipart avec progression (0 → 1). Renvoie { url, kind, mimeType, size }. */
export function uploadFile(file, onProgress) {
  const form = new FormData();
  form.append('file', file);
  return data(
    api.post('/uploads', form, {
      timeout: 10 * 60_000,
      onUploadProgress: (e) => e.total && onProgress?.(e.loaded / e.total),
    }),
  );
}
