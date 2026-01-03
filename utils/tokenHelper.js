const jwt = require('jsonwebtoken');

/**
 * Generate JWT Token
 * Creates a token that contains the user's ID
 * This token proves the user is logged in
 * 
 * @param {string} userId - The user's UUID from database
 * @returns {string} - JWT token
 */
const generateToken = (userId) => {
  return jwt.sign(
    { id: userId }, // Payload - what we store in the token
    process.env.JWT_SECRET, // Secret key - only we know this
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' } // Token expires in 7 days
  );
};

/**
 * Verify JWT Token
 * Checks if a token is valid and hasn't been tampered with
 * 
 * @param {string} token - The JWT token to verify
 * @returns {object} - Decoded token data (contains user ID)
 * @throws {Error} - If token is invalid or expired
 */
const verifyToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    throw new Error('Invalid or expired token');
  }
};

/**
 * Set Token Cookie
 * Stores the token in an HTTP-only cookie (secure!)
 * HTTP-only = JavaScript can't access it (prevents XSS attacks)
 * 
 * @param {object} res - Express response object
 * @param {string} token - JWT token to store
 */
const setTokenCookie = (res, token) => {
  const cookieOptions = {
    httpOnly: true, // Can't be accessed by JavaScript (security!)
    secure: process.env.NODE_ENV === 'production', // HTTPS only in production
    sameSite: 'strict', // Prevents CSRF attacks
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in milliseconds
  };

  res.cookie('token', token, cookieOptions);
};

/**
 * Clear Token Cookie
 * Removes the token cookie (for logout)
 * 
 * @param {object} res - Express response object
 */
const clearTokenCookie = (res) => {
  res.cookie('token', '', {
    httpOnly: true,
    expires: new Date(0), // Set to past date = deletes cookie
  });
};

module.exports = {
  generateToken,
  verifyToken,
  setTokenCookie,
  clearTokenCookie,
};
