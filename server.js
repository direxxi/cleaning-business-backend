const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
require("dotenv").config();

const errorHandler = require("./middleware/errorHandler");
const { pool } = require("./config/database");

const authRoutes = require("./routes/auth");
const serviceRoutes = require("./routes/services");
const bookingRoutes = require("./routes/bookings");
const adminRoutes = require("./routes/admin");
const staffRoutes = require("./routes/staff");
const staffPortalRoutes = require("./routes/staffPortal");

const app = express();

app.use(helmet());

app.use((req, res, next) => {
  console.log("Origin:", req.headers.origin);
  console.log("FRONTEND_URL env:", process.env.FRONTEND_URL);
  next();
});

app.use(
  cors({
    origin: function (origin, callback) {
      const allowedOrigins = [
        process.env.FRONTEND_URL,
        "https://cleaning-business-frontend.vercel.app",
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:5173",
      ].filter(Boolean);

      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        console.log("Blocked origin:", origin);
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  message: "Too many requests from this IP, please try again later",
});
app.use("/api/", limiter);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(cookieParser());

if (process.env.NODE_ENV === "development") {
  app.use((req, res, next) => {
    console.log(`${req.method} ${req.path}`);
    next();
  });
}

app.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "Server is running",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
  });
});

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

app.use("/api/auth", authRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/staff", staffRoutes);
app.use("/api/staff-portal", staffPortalRoutes);

app.use("*", (req, res) => {
  res.status(404).json({
    success: false,
    error: "Route not found",
    path: req.originalUrl,
  });
});

app.use(errorHandler);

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

process.on("unhandledRejection", (err) => {
  console.error("❌ Unhandled Rejection:", err);
  server.close(() => process.exit(1));
});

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
