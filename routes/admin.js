const express = require('express');
const router = express.Router();
const { authenticateToken, requireRole } = require('../middleware/auth');
const {
  getAllBookings,
  getBookingDetails,
  approveBooking,
  rejectBooking,
  cancelBooking,
  updateBookingStatus,
  getDashboardStats
} = require('../controllers/adminBookingController');
const {
  assignStaffToBooking,
  unassignStaffFromBooking,
  getAssignedStaff,
  autoAssignStaff
} = require('../controllers/staffAssignmentController');

/**
 * ADMIN BOOKING ROUTES
 * All routes require authentication and admin/manager role
 */

// Dashboard statistics
router.get(
  '/dashboard/stats',
  authenticateToken,
  requireRole(['admin', 'manager']),
  getDashboardStats
);

// Get all bookings with filters and pagination
router.get(
  '/bookings',
  authenticateToken,
  requireRole(['admin', 'manager', 'staff']),
  getAllBookings
);

// Get single booking details
router.get(
  '/bookings/:id',
  authenticateToken,
  requireRole(['admin', 'manager', 'staff']),
  getBookingDetails
);

// Approve a pending booking
router.post(
  '/bookings/:id/approve',
  authenticateToken,
  requireRole(['admin', 'manager']),
  approveBooking
);

// Reject a pending booking
router.post(
  '/bookings/:id/reject',
  authenticateToken,
  requireRole(['admin', 'manager']),
  rejectBooking
);

// Cancel a confirmed booking
router.post(
  '/bookings/:id/cancel',
  authenticateToken,
  requireRole(['admin', 'manager']),
  cancelBooking
);

// Update booking status (generic status change)
router.patch(
  '/bookings/:id/status',
  authenticateToken,
  requireRole(['admin', 'manager']),
  updateBookingStatus
);

// Staff Assignment Routes
// Get assigned staff for a booking
router.get(
  '/bookings/:bookingId/staff',
  authenticateToken,
  requireRole(['admin', 'manager']),
  getAssignedStaff
);

// Assign staff to a booking
router.post(
  '/bookings/:bookingId/staff',
  authenticateToken,
  requireRole(['admin', 'manager']),
  assignStaffToBooking
);

// Auto-assign staff to a booking
router.post(
  '/bookings/:bookingId/staff/auto-assign',
  authenticateToken,
  requireRole(['admin', 'manager']),
  autoAssignStaff
);

// Unassign specific staff from a booking
router.delete(
  '/bookings/:bookingId/staff/:staffId',
  authenticateToken,
  requireRole(['admin', 'manager']),
  unassignStaffFromBooking
);

module.exports = router;
