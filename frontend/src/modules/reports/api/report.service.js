import api from '../../../utils/api';

export const reportService = {
  getOverview(params = {}) {
    return api.get('/reports/overview', { params });
  },
  getProducts(params) {
    return api.get('/reports/products', { params });
  },
  getDailyFinance(day) {
    return api.get('/reports/daily-finance', { params: { day } });
  }
};
