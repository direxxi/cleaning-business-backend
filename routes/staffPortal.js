const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const {
  staffLogin,
  getStaffProfile,
  getStaffBookings,
  getStaffBookingDetails,
  completeJob,
} = require("../controllers/staffAuthController");

/**
 * STAFF PORTAL ROUTES
 * Routes for staff members to manage their work
 */

// Public routes (no auth required)
router.post("/login", staffLogin);

// Protected routes (require staff authentication)
router.get("/me", authenticateToken, getStaffProfile);
router.get("/my-jobs", authenticateToken, getStaffBookings);
router.get("/jobs/:bookingId", authenticateToken, getStaffBookingDetails);
router.patch("/jobs/:bookingId/complete", authenticateToken, completeJob);

module.exports = router;
