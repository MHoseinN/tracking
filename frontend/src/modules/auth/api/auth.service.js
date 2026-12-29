import api from '../../../utils/api';

export function login(credentials) {
  return api.post('/auth/login', credentials);
}

export function getCurrentUser() {
  return api.get('/auth/me');
}

export function getProfile() {
  return api.get('/auth/profile');
}

export function getProfilePerformance(params = {}) {
  return api.get('/auth/profile/performance', { params });
}

export function getShiftDetails(day) {
  return api.get('/auth/profile/shift', { params: { day } });
}

export function updateProfile(payload) {
  return api.patch('/auth/profile', payload);
}

export function changePassword(payload) {
  return api.patch('/auth/profile/password', payload);
}
