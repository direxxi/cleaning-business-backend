const express = require('express');
const router = express.Router();
const {
  createBooking,
  getBookingById,
} = require('../controllers/bookingController');

/**
 * Booking Routes
 * Base URL: /api/bookings
 */

// @route   POST /api/bookings
// @desc    Create new booking
// @access  Public (customers don't need account)
router.post('/', createBooking);

// @route   GET /api/bookings/:id
// @desc    Get booking details
// @access  Public
router.get('/:id', getBookingById);

module.exports = router;
