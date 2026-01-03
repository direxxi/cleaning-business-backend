const { query } = require("../config/database");
const { calculateQuote } = require("../utils/pricingCalculator");

/**
 * @route   GET /api/services
 * @desc    Get all active services
 * @access  Public
 */
const getAllServices = async (req, res, next) => {
  try {
    // Get query parameters for filtering
    const { type, featured } = req.query;

    // Build query
    let queryText = "SELECT * FROM services WHERE is_active = true";
    const queryParams = [];
    let paramCount = 1;

    // Filter by service type if provided
    if (type) {
      queryText += ` AND service_type = $${paramCount}`;
      queryParams.push(type);
      paramCount++;
    }

    // Filter by featured if provided
    if (featured === "true") {
      queryText += ` AND is_featured = true`;
    }

    // Order by display_order
    queryText += " ORDER BY display_order ASC, name ASC";

    // Execute query
    const result = await query(queryText, queryParams);

    res.status(200).json({
      success: true,
      count: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/services/:id
 * @desc    Get single service by ID or slug
 * @access  Public
 */
const getServiceById = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Try to find by UUID first, then by slug
    let result = await query(
      "SELECT * FROM services WHERE id = $1 AND is_active = true",
      [id]
    );

    // If not found by UUID, try slug
    if (result.rows.length === 0) {
      result = await query(
        "SELECT * FROM services WHERE slug = $1 AND is_active = true",
        [id]
      );
    }

    // If still not found, return 404
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: "Service not found",
      });
    }

    const service = result.rows[0];

    // Get available add-ons for this service
    const addonsResult = await query(
      `SELECT * FROM addons 
       WHERE is_active = true 
       AND (applies_to_services IS NULL OR $1 = ANY(applies_to_services))
       ORDER BY display_order ASC, name ASC`,
      [service.id]
    );

    res.status(200).json({
      success: true,
      data: {
        ...service,
        available_addons: addonsResult.rows,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/services/addons
 * @desc    Get all active add-ons
 * @access  Public
 */
const getAllAddons = async (req, res, next) => {
  try {
    const result = await query(
      "SELECT * FROM addons WHERE is_active = true ORDER BY display_order ASC, name ASC"
    );

    res.status(200).json({
      success: true,
      count: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    next(error);
  }
};
/**
 * @route   POST /api/services/calculate-quote
 * @desc    Calculate price quote for a booking
 * @access  Public
 */
const getQuote = async (req, res, next) => {
  try {
    const { service_id, home_size, addon_ids, zip_code } = req.body;

    // Validate required fields
    if (!service_id || !home_size) {
      return res.status(400).json({
        success: false,
        error: "service_id and home_size are required",
      });
    }

    // Calculate quote
    const quote = await calculateQuote({
      service_id,
      home_size,
      addon_ids: addon_ids || [],
      zip_code: zip_code || "10001", // Default to NYC if not provided
    });

    res.status(200).json({
      success: true,
      data: quote,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllServices,
  getServiceById,
  getAllAddons,
  getQuote,
};
