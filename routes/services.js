const express = require("express");
const router = express.Router();
const {
  getAllServices,
  getServiceById,
  getAllAddons,
  getQuote,
} = require("../controllers/serviceController");

/**
 * Service Routes
 * Base URL: /api/services
 * All routes are PUBLIC (no authentication required)
 */

// @route   GET /api/services/addons
// @desc    Get all add-ons
// @access  Public
// NOTE: This must come BEFORE /:id or "addons" will be treated as an ID!
router.get("/addons", getAllAddons);

// @route   POST /api/services/calculate-quote
// @desc    Calculate price quote
// @access  Public
router.post("/calculate-quote", getQuote);

// @route   GET /api/services
// @desc    Get all services (with optional filters)
// @access  Public
router.get("/", getAllServices);

// @route   GET /api/services/:id
// @desc    Get single service by ID or slug
// @access  Public
router.get("/:id", getServiceById);

module.exports = router;
