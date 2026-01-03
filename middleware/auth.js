const jwt = require("jsonwebtoken");
const { query } = require("../config/database");

/**
 * AUTH MIDDLEWARE
 * Handles authentication and authorization for both admins and staff
 */

// Protect routes - must be logged in (supports both admin and staff)
const protect = async (req, res, next) => {
  let token;

  // Check for token in headers or cookies
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    token = req.headers.authorization.split(" ")[1];
  } else if (req.cookies.token) {
    token = req.cookies.token;
  }

  // Check if token exists
  if (!token) {
    return res.status(401).json({
      success: false,
      error: "Not authorized to access this route",
    });
  }

  try {
    // Verify token
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || "your-secret-key-change-in-production"
    );

    // Check if this is a staff token
    if (decoded.type === "staff" || decoded.role === "staff") {
      // Get staff from database
      const result = await query(
        "SELECT id, email, first_name, last_name, phone, is_active, hire_date, total_jobs_completed FROM staff WHERE id = $1",
        [decoded.id]
      );

      if (result.rows.length === 0) {
        return res.status(401).json({
          success: false,
          error: "Staff member not found",
        });
      }

      const staff = result.rows[0];

      // Check if staff is active
      if (!staff.is_active) {
        return res.status(401).json({
          success: false,
          error: "Staff account is deactivated",
        });
      }

      // Attach staff to request with role
      req.user = {
        ...staff,
        role: "staff",
        type: "staff",
      };
      next();
    } else {
      // Get admin/user from database
      const result = await query(
        "SELECT id, email, first_name, last_name, role, is_active FROM users WHERE id = $1",
        [decoded.id]
      );

      if (result.rows.length === 0) {
        return res.status(401).json({
          success: false,
          error: "User not found",
        });
      }

      const user = result.rows[0];

      // Check if user is active
      if (!user.is_active) {
        return res.status(401).json({
          success: false,
          error: "User account is deactivated",
        });
      }

      // Attach user to request
      req.user = user;
      next();
    }
  } catch (error) {
    console.error("Auth middleware error:", error);
    return res.status(401).json({
      success: false,
      error: "Not authorized to access this route",
    });
  }
};

// Restrict to specific roles
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(401).json({
        success: false,
        error: "Authentication required",
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `User role '${req.user.role}' is not authorized to access this route`,
      });
    }
    next();
  };
};

// Alias for protect (for consistency with new code)
const authenticateToken = protect;

// New version of authorize that takes an array (for new admin routes)
const requireRole = (allowedRoles) => {
  return (req, res, next) => {
    // Check if user exists (should be set by authenticateToken/protect)
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    // Check if user's role is in the allowed roles
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${allowedRoles.join(" or ")}`,
      });
    }

    next();
  };
};

module.exports = {
  protect,
  authorize,
  authenticateToken, // Alias for protect
  requireRole, // New function for admin routes
};
