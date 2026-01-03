const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  register,
  login,
  logout,
  getCurrentUser,
} = require('../controllers/authController');

/**
 * Authentication Routes
 * Base URL: /api/auth
 */

// @route   POST /api/auth/register
// @desc    Create new admin/manager user
// @access  Protected (Admin only)
// Note: Only existing admins can create new admin/manager accounts
router.post('/register', protect, authorize('admin'), register);

// @route   POST /api/auth/login
// @desc    Login and get token
// @access  Public
router.post('/login', login);

// @route   POST /api/auth/logout
// @desc    Logout and clear token
// @access  Protected
router.post('/logout', protect, logout);

// @route   GET /api/auth/me
// @desc    Get current logged in user
// @access  Protected
router.get('/me', protect, getCurrentUser);

module.exports = router;
