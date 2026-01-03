const bcrypt = require("bcrypt");
const { query } = require("../config/database");
const {
  generateToken,
  setTokenCookie,
  clearTokenCookie,
} = require("../utils/tokenHelper");

/**
 * @route   POST /api/auth/register
 * @desc    Register a new admin or manager user
 * @access  Protected (Admin only)
 */
const register = async (req, res, next) => {
  try {
    const { email, password, first_name, last_name, role, phone } = req.body;

    // 1. Validate required fields
    if (!email || !password || !first_name || !last_name) {
      return res.status(400).json({
        success: false,
        error: "Please provide email, password, first name, and last name",
      });
    }

    // 2. Validate role (must be admin or manager)
    if (role && !["admin", "manager"].includes(role)) {
      return res.status(400).json({
        success: false,
        error: "Role must be either admin or manager",
      });
    }

    // 3. Check if user already exists
    const existingUser = await query("SELECT id FROM users WHERE email = $1", [
      email,
    ]);

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        success: false,
        error: "User with this email already exists",
      });
    }

    // 4. Hash the password (SECURITY: Never store plain passwords!)
    // Salt rounds = 10 means the hash is very secure
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // 5. Insert new user into database
    const result = await query(
      `INSERT INTO users (email, password_hash, first_name, last_name, role, phone) 
       VALUES ($1, $2, $3, $4, $5, $6) 
       RETURNING id, email, first_name, last_name, role, created_at`,
      [
        email,
        hashedPassword,
        first_name,
        last_name,
        role || "admin",
        phone || null,
      ]
    );

    const newUser = result.rows[0];

    // 6. Return success (DO NOT return password hash!)
    res.status(201).json({
      success: true,
      message: "User created successfully",
      data: {
        id: newUser.id,
        email: newUser.email,
        first_name: newUser.first_name,
        last_name: newUser.last_name,
        role: newUser.role,
      },
    });
  } catch (error) {
    next(error); // Pass error to error handler middleware
  }
};

/**
 * @route   POST /api/auth/login
 * @desc    Login user and return JWT token
 * @access  Public
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // 1. Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: "Please provide email and password",
      });
    }

    // 2. Find user by email
    const result = await query(
      "SELECT id, email, password_hash, first_name, last_name, role, is_active FROM users WHERE email = $1",
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        error: "Invalid credentials",
      });
    }

    const user = result.rows[0];

    // 3. Check if account is active
    if (!user.is_active) {
      return res.status(401).json({
        success: false,
        error: "Account is deactivated",
      });
    }

    // 4. Verify password
    // bcrypt.compare() hashes the input password and compares it to stored hash
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: "Invalid credentials",
      });
    }

    // 5. Update last_login timestamp
    await query(
      "UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = $1",
      [user.id]
    );

    // 6. Generate JWT token
    const token = generateToken(user.id);

    // 7. Set token in HTTP-only cookie
    setTokenCookie(res, token);

    // 8. Return success with user data and token
    res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        user: {
          id: user.id,
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role,
        },
        token, // Also return token in response for clients that prefer headers
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   POST /api/auth/logout
 * @desc    Logout user (clear token cookie)
 * @access  Protected
 */
const logout = async (req, res, next) => {
  try {
    // Clear the token cookie
    clearTokenCookie(res);

    res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/auth/me
 * @desc    Get current logged in user
 * @access  Protected
 */
const getCurrentUser = async (req, res, next) => {
  try {
    // req.user is set by the protect middleware (middleware/auth.js)
    // It already contains the user data from database

    res.status(200).json({
      success: true,
      data: {
        id: req.user.id,
        email: req.user.email,
        first_name: req.user.first_name,
        last_name: req.user.last_name,
        role: req.user.role,
        is_active: req.user.is_active,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  logout,
  getCurrentUser,
};
