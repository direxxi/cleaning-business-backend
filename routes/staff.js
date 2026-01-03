const express = require('express');
const router = express.Router();
const { authenticateToken, requireRole } = require('../middleware/auth');
const {
  getAllStaff,
  getStaffDetails,
  createStaff,
  updateStaff,
  deactivateStaff,
  getStaffAvailability
} = require('../controllers/staffController');

/**
 * STAFF MANAGEMENT ROUTES
 * Requires authentication and appropriate roles
 */

// Get all staff members (with filters)
router.get(
  '/',
  authenticateToken,
  requireRole(['admin', 'manager']),
  getAllStaff
);

// Get staff availability for a specific date
router.get(
  '/availability',
  authenticateToken,
  requireRole(['admin', 'manager']),
  getStaffAvailability
);

// Get single staff member details
router.get(
  '/:id',
  authenticateToken,
  requireRole(['admin', 'manager']),
  getStaffDetails
);

// Create new staff member
router.post(
  '/',
  authenticateToken,
  requireRole(['admin']),
  createStaff
);

// Update staff member
router.patch(
  '/:id',
  authenticateToken,
  requireRole(['admin', 'manager']),
  updateStaff
);

// Deactivate staff member
router.post(
  '/:id/deactivate',
  authenticateToken,
  requireRole(['admin']),
  deactivateStaff
);

module.exports = router;
