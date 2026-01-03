const db = require("../config/database");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

/**
 * STAFF AUTHENTICATION CONTROLLER
 * Handles staff login and authentication
 */

// Staff login
const staffLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    // Find staff member by email
    const query = `
      SELECT 
        id,
        email,
        password,
        first_name,
        last_name,
        phone,
        is_active,
        hire_date,
        total_jobs_completed
      FROM staff
      WHERE email = $1
    `;

    const result = await db.query(query, [email.toLowerCase()]);

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const staff = result.rows[0];

    // Check if staff is active
    if (!staff.is_active) {
      return res.status(403).json({
        success: false,
        message:
          "Your account has been deactivated. Please contact your manager.",
      });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, staff.password);

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      {
        id: staff.id,
        email: staff.email,
        role: "staff",
        type: "staff",
      },
      process.env.JWT_SECRET || "your-secret-key-change-in-production",
      { expiresIn: "7d" }
    );

    // Remove password from response
    delete staff.password;

    res.json({
      success: true,
      message: "Login successful",
      data: {
        staff,
        token,
      },
    });
  } catch (error) {
    console.error("Error during staff login:", error);
    res.status(500).json({
      success: false,
      message: "Failed to login",
    });
  }
};

// Get current staff member info
const getStaffProfile = async (req, res) => {
  try {
    const staffId = req.user.id;

    const query = `
      SELECT 
        s.id,
        s.email,
        s.first_name,
        s.last_name,
        s.phone,
        s.is_active,
        s.hire_date,
        s.total_jobs_completed,
        s.hourly_rate,
        -- Count upcoming jobs
        (
          SELECT COUNT(*)
          FROM booking_staff bs
          JOIN bookings b ON bs.booking_id = b.id
          WHERE bs.staff_id = s.id
          AND b.scheduled_date >= CURRENT_DATE
          AND b.status IN ('confirmed', 'in_progress')
        ) as upcoming_jobs,
        -- Count today's jobs
        (
          SELECT COUNT(*)
          FROM booking_staff bs
          JOIN bookings b ON bs.booking_id = b.id
          WHERE bs.staff_id = s.id
          AND b.scheduled_date = CURRENT_DATE
          AND b.status IN ('confirmed', 'in_progress')
        ) as todays_jobs
      FROM staff s
      WHERE s.id = $1
    `;

    const result = await db.query(query, [staffId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found",
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Error fetching staff profile:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch profile",
    });
  }
};

// Get staff's assigned bookings
const getStaffBookings = async (req, res) => {
  try {
    const staffId = req.user.id;
    const { status, date_from, date_to } = req.query;

    // Build WHERE clause
    const conditions = ["bs.staff_id = $1"];
    const params = [staffId];
    let paramCount = 2;

    if (status) {
      conditions.push(`b.status = $${paramCount}`);
      params.push(status);
      paramCount++;
    }

    if (date_from) {
      conditions.push(`b.scheduled_date >= $${paramCount}`);
      params.push(date_from);
      paramCount++;
    }

    if (date_to) {
      conditions.push(`b.scheduled_date <= $${paramCount}`);
      params.push(date_to);
      paramCount++;
    }

    const whereClause = conditions.join(" AND ");

    const query = `
      SELECT 
        b.id,
        b.booking_number,
        b.status,
        b.scheduled_date,
        b.scheduled_time,
        b.estimated_duration,
        b.home_size,
        b.special_instructions,
        b.address_line1,
        b.address_line2,
        b.city,
        b.state,
        b.zip_code,
        bs.assigned_at,
        bs.checked_in_at,
        bs.checked_out_at,
        -- Customer info
        jsonb_build_object(
          'name', c.first_name || ' ' || c.last_name,
          'email', c.email,
          'phone', c.phone
        ) as customer,
        -- Service info
        jsonb_build_object(
          'id', sv.id,
          'name', sv.name,
          'type', sv.service_type
        ) as service,
        -- Other assigned staff count
        (
          SELECT COUNT(*) - 1
          FROM booking_staff bs2
          WHERE bs2.booking_id = b.id
        ) as other_staff_count
      FROM booking_staff bs
      JOIN bookings b ON bs.booking_id = b.id
      JOIN customers c ON b.customer_id = c.id
      JOIN services sv ON b.service_id = sv.id
      WHERE ${whereClause}
      ORDER BY b.scheduled_date DESC, b.scheduled_time DESC
    `;

    const result = await db.query(query, params);

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error("Error fetching staff bookings:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch bookings",
    });
  }
};

// Get single booking details for staff
const getStaffBookingDetails = async (req, res) => {
  try {
    const staffId = req.user.id;
    const { bookingId } = req.params;

    const query = `
      SELECT 
        b.*,
        bs.assigned_at,
        bs.checked_in_at,
        bs.checked_out_at,
        bs.hours_worked,
        -- Customer info
        jsonb_build_object(
          'name', c.first_name || ' ' || c.last_name,
          'email', c.email,
          'phone', c.phone
        ) as customer,
        -- Service info
        jsonb_build_object(
          'id', sv.id,
          'name', sv.name,
          'type', sv.service_type,
          'description', sv.description
        ) as service,
        -- All assigned staff
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', s2.id,
              'name', s2.first_name || ' ' || s2.last_name,
              'phone', s2.phone
            )
          )
          FROM booking_staff bs2
          JOIN staff s2 ON bs2.staff_id = s2.id
          WHERE bs2.booking_id = b.id
        ) as assigned_staff
      FROM booking_staff bs
      JOIN bookings b ON bs.booking_id = b.id
      JOIN customers c ON b.customer_id = c.id
      JOIN services sv ON b.service_id = sv.id
      WHERE bs.staff_id = $1 AND b.id = $2
    `;

    const result = await db.query(query, [staffId, bookingId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found or you are not assigned to this booking",
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Error fetching booking details:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch booking details",
    });
  }
};

// Mark job as complete
const completeJob = async (req, res) => {
  try {
    const staffId = req.user.id;
    const { bookingId } = req.params;

    // Check if staff is assigned to this booking
    const checkQuery = `
      SELECT bs.*, b.status
      FROM booking_staff bs
      JOIN bookings b ON bs.booking_id = b.id
      WHERE bs.staff_id = $1 AND bs.booking_id = $2
    `;

    const checkResult = await db.query(checkQuery, [staffId, bookingId]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found or you are not assigned to this booking",
      });
    }

    // Update booking status to completed
    const updateQuery = `
      UPDATE bookings
      SET status = 'completed', updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `;

    await db.query(updateQuery, [bookingId]);

    res.json({
      success: true,
      message: "Job marked as complete",
    });
  } catch (error) {
    console.error("Error completing job:", error);
    res.status(500).json({
      success: false,
      message: "Failed to complete job",
    });
  }
};

module.exports = {
  staffLogin,
  getStaffProfile,
  getStaffBookings,
  getStaffBookingDetails,
  completeJob,
};
