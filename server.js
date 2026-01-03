const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
require("dotenv").config();

const errorHandler = require("./middleware/errorHandler");
const { pool } = require("./config/database");

// Import routes
const authRoutes = require("./routes/auth");
const serviceRoutes = require("./routes/services");
const bookingRoutes = require("./routes/bookings");
const adminRoutes = require("./routes/admin");
const staffRoutes = require("./routes/staff");
const staffPortalRoutes = require("./routes/staffPortal");

// Initialize app
const app = express();

// ============================================
// SECURITY MIDDLEWARE
// ============================================

// Helmet - Sets various HTTP headers for security
app.use(helmet());

// CORS - Allow requests from frontend
app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://localhost:3001",
      "http://localhost:3002",
      "http://localhost:5173",
    ],
    credentials: true,
  })
);

// Rate limiting - Prevent spam/DDoS
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100, // Limit each IP to 100 requests per windowMs
  message: "Too many requests from this IP, please try again later",
});
app.use("/api/", limiter);

// ============================================
// BODY PARSING MIDDLEWARE
// ============================================

// Parse JSON bodies
app.use(express.json({ limit: "10mb" }));

// Parse URL-encoded bodies
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Parse cookies
app.use(cookieParser());

// ============================================
// LOGGING MIDDLEWARE (Development)
// ============================================

if (process.env.NODE_ENV === "development") {
  app.use((req, res, next) => {
    console.log(`${req.method} ${req.path}`);
    next();
  });
}

// ============================================
// ROUTES
// ============================================

// Health check route
app.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "Server is running",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
  });
});

// Root endpoint
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Cleaning Business API",
    version: "1.0.0",
    endpoints: {
      health: "/health",
      auth: "/api/auth",
      services: "/api/services",
      bookings: "/api/bookings",
      admin: "/api/admin",
      staff: "/api/staff",
    },
    documentation: {
      admin: "See ADMIN_API_DOCUMENTATION.md",
      quickStart: "See ADMIN_QUICK_START.md",
    },
  });
});

// API routes
app.use("/api/auth", authRoutes); // Authentication
app.use("/api/services", serviceRoutes); // Services (public)
app.use("/api/bookings", bookingRoutes); // Bookings (public + auth)
app.use("/api/admin", adminRoutes); // Admin operations ⭐ NEW
app.use("/api/staff", staffRoutes); // Staff management ⭐ NEW
app.use("/api/staff-portal", staffPortalRoutes);

// Other routes (coming soon)
// app.use('/api/customers', require('./routes/customers'));

// 404 handler
app.use("*", (req, res) => {
  res.status(404).json({
    success: false,
    error: "Route not found",
    path: req.originalUrl,
  });
});

// ============================================
// ERROR HANDLER (Must be last)
// ============================================

app.use(errorHandler);

// ============================================
// START SERVER
// ============================================

const PORT = process.env.PORT || 5001;

const server = app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════╗
║  🚀 Cleaning Business API Server                  ║
║  ✅ Running in ${(process.env.NODE_ENV || "development").padEnd(
    11
  )} mode                 ║
║  🌐 Port: ${PORT}                                    ║
║  📝 Logs: Enabled                                  ║
║                                                    ║
║  📚 Active Routes:                                 ║
║     🔐 Auth Routes: ACTIVE                         ║
║     📦 Service Routes: ACTIVE                      ║
║     📅 Booking Routes: ACTIVE                      ║
║     👥 Staff Routes: ACTIVE ⭐ NEW                 ║
║     🎯 Admin Routes: ACTIVE ⭐ NEW (17 endpoints)  ║
╚════════════════════════════════════════════════════╝

📍 Available Endpoints:
   Health:   http://localhost:${PORT}/health
   Root:     http://localhost:${PORT}/
   Auth:     http://localhost:${PORT}/api/auth
   Services: http://localhost:${PORT}/api/services
   Bookings: http://localhost:${PORT}/api/bookings
   Staff:    http://localhost:${PORT}/api/staff
   Admin:    http://localhost:${PORT}/api/admin

📖 Documentation:
   Admin API:     ADMIN_API_DOCUMENTATION.md
   Quick Start:   ADMIN_QUICK_START.md
   Session Notes: SESSION_7_SUMMARY.md

✅ Server is ready to accept requests!
  `);
});

// Handle unhandled promise rejections
process.on("unhandledRejection", (err) => {
  console.error("❌ Unhandled Rejection:", err);
  // Close server & exit
  server.close(() => process.exit(1));
});

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("👋 SIGTERM received, closing server gracefully");
  server.close(() => {
    console.log("✅ Server closed");
    pool.end(() => {
      console.log("✅ Database connections closed");
      process.exit(0);
    });
  });
});

module.exports = app;
