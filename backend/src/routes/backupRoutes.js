const express = require('express');
const path = require('path');
const authMiddleware = require('../middleware/authMiddleware');
const requireRole = require('../middleware/requireRole');
const { GROUPS, createDailyBackup, listDailyBackups, backupFile, importBackupBuffer } = require('../services/entityBackupService');

const router = express.Router();

// All backup routes require authentication
router.use(authMiddleware, requireRole('MANAGER'));

router.get('/', (req, res) => {
  res.json({ groups: [{ id: 'full', label: 'تمام اطلاعات' }, ...Object.entries(GROUPS).map(([id, value]) => ({ id, label: value.label }))], days: listDailyBackups() });
});

// POST /api/backups/manual
router.post('/manual', async (req, res) => {
  try {
    const result = await createDailyBackup('manual-ui');
    res.status(201).json({
      message: 'Backup created successfully',
      fileName: result.fileName,
      day: result.day,
      backupPath: result.directory
    });
  } catch (err) {
    console.error('Manual backup error:', err);
    res.status(500).json({ message: err.message || 'Backup failed' });
  }
});

router.get('/:day/:name', (req, res) => {
  const file = backupFile(req.params.day, req.params.name);
  if (!file) return res.status(404).json({ message: 'فایل پشتیبان پیدا نشد.' });
  return res.download(file, path.basename(file));
});

router.post('/import', express.raw({ type: 'application/octet-stream', limit: '100mb' }), async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ message: 'فایل پشتیبان را انتخاب کنید.' });
    const result = await importBackupBuffer(req.body);
    return res.json({ message: 'اطلاعات بازیابی شد.', group: result.group, counts: result.counts });
  } catch (error) {
    console.error('Backup import error:', error);
    return res.status(400).json({ message: error.message || 'بازیابی اطلاعات انجام نشد.' });
  }
});

module.exports = router;
