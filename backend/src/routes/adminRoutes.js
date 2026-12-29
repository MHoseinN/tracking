const express = require('express');
const { body, param } = require('express-validator');
const authMiddleware = require('../middleware/authMiddleware');
const requireRole = require('../middleware/requireRole');
const {
  listAdmins,
  getAdminPerformance,
  createAdmin,
  updateAdmin,
  updateAdminStatus,
  deleteAdmin,
  restoreAdmin
} = require('../controllers/adminController');

const router = express.Router();

router.use(authMiddleware, requireRole('MANAGER'));

const idValidation = param('id').isInt({ min: 1 }).withMessage('Invalid admin id');
const usernameValidation = body('username')
  .isString().trim().isLength({ min: 3, max: 50 })
  .withMessage('Username must be between 3 and 50 characters');
const displayNameValidation = body('display_name')
  .isString().trim().isLength({ min: 1, max: 100 })
  .withMessage('Display name is required');
const passwordValidation = body('password')
  .isString().isLength({ min: 6, max: 128 })
  .withMessage('Password must be between 6 and 128 characters');

router.get('/', listAdmins);
router.get('/:id/performance', [idValidation], getAdminPerformance);
router.post('/', [usernameValidation, displayNameValidation, passwordValidation,
  body('first_name').optional().isString().trim().isLength({ min: 1, max: 50 }),
  body('last_name').optional().isString().trim().isLength({ min: 1, max: 70 }),
  body('phone').optional({ nullable: true }).isString().isLength({ max: 50 })], createAdmin);
router.put('/:id', [
  idValidation,
  body('username').optional().isString().trim().isLength({ min: 3, max: 50 }),
  body('display_name').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('first_name').optional().isString().trim().isLength({ min: 1, max: 50 }),
  body('last_name').optional().isString().trim().isLength({ min: 1, max: 70 }),
  body('phone').optional({ nullable: true }).isString().isLength({ max: 50 }),
  body('password').optional({ checkFalsy: true }).isString().isLength({ min: 6, max: 128 }),
  body('is_active').optional().isBoolean()
], updateAdmin);
router.patch('/:id/status', [idValidation, body('is_active').isBoolean()], updateAdminStatus);
router.delete('/:id', [idValidation], deleteAdmin);
router.post('/:id/restore', [idValidation], restoreAdmin);

module.exports = router;
