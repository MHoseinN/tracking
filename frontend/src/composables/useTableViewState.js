import { nextTick, watch } from 'vue';

export function restoreTableViewState(key, fields) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(`table-view:${key}`) || '{}');
    for (const [name, field] of Object.entries(fields)) {
      if (name !== 'currentPage' && Object.prototype.hasOwnProperty.call(saved, name)) field.value = saved[name];
    }
    if (fields.currentPage && Number.isInteger(saved.currentPage) && saved.currentPage > 0) {
      nextTick(() => { fields.currentPage.value = saved.currentPage; });
    }
  } catch { /* An invalid old view state should not block the table. */ }
}

export function persistTableViewState(key, fields) {
  watch(Object.values(fields), () => {
    try {
      sessionStorage.setItem(`table-view:${key}`, JSON.stringify(Object.fromEntries(
        Object.entries(fields).map(([name, field]) => [name, field.value])
      )));
    } catch { /* Storage can be unavailable in private browsing. */ }
  }, { deep: true });
}
