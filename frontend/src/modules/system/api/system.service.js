import api from '../../../utils/api';

export const systemService = {
  createManualBackup() { return api.post('/backups/manual'); },
  getBackups() { return api.get('/backups'); },
  downloadBackup(day, name) { return api.get(`/backups/${day}/${name}`, { responseType: 'blob' }); },
  importBackup(file) { return api.post('/backups/import', file, { headers: { 'Content-Type': 'application/octet-stream' } }); }
};
