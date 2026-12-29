import api from '../../../utils/api';

export const settingsService = {
  getSettings() { return api.get('/settings'); },
  getBankAccounts() { return api.get('/settings/bank-accounts'); },
  createBankAccount(payload) { return api.post('/settings/bank-accounts', payload); },
  setBankAccountActive(id, is_active) { return api.patch(`/settings/bank-accounts/${id}`, { is_active }); },
  updateGeneralSettings(payload) { return api.put('/settings', payload); },
  updateBillingCutoff(billingCutoffTime) {
    return api.put('/settings/billing-cutoff', { billing_cutoff_time: billingCutoffTime });
  }
};
