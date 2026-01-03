const db = require("../config/database");
const bcrypt = require("bcrypt");

/**
 * STAFF MANAGEMENT CONTROLLER
 * Handles CRUD operations for cleaning staff
 */

// Get all staff members with filters
const getAllStaff = async (req, res) => {
  try {
    const {
      status = "active", // Filter: active, inactive, all
      search, // Search by name, email, phone
      role, // Filter by role: lead, regular
      sort_by = "first_name",
      sort_order = "ASC",
    } = req.query;

    // Build WHERE clause
    const conditions = [];
    const params = [];
    let paramCount = 1;

    if (status !== "all") {
      conditions.push(`s.is_active = $${paramCount}`);
      params.push(status === "active");
      paramCount++;
    }

    if (role) {
      conditions.push(`s.role = $${paramCount}`);
      params.push(role);
      paramCount++;
    }

    if (search) {
      conditions.push(`(
        s.first_name ILIKE $${paramCount} OR
        s.last_name ILIKE $${paramCount} OR
        s.email ILIKE $${paramCount} OR
        s.phone ILIKE $${paramCount}
      )`);
      params.push(`%${search}%`);
      paramCount++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Validate sort fields
    const validSortFields = [
      "first_name",
      "last_name",
      "email",
      "hire_date",
      "rating",
    ];
    const sortField = validSortFields.includes(sort_by)
      ? sort_by
      : "first_name";
    const sortDirection = sort_order.toUpperCase() === "DESC" ? "DESC" : "ASC";

    const query = `
      SELECT 
        s.id,
        s.first_name,
        s.last_name,
        s.email,
        s.phone,
        s.is_active,
        s.hire_date,
        s.hourly_rate,
        s.total_jobs_completed,
        s.created_at,
        s.updated_at,
        -- Count upcoming assignments
        (
          SELECT COUNT(*)
          FROM booking_staff bs
          JOIN bookings b ON bs.booking_id = b.id
          WHERE bs.staff_id = s.id
          AND b.scheduled_date >= CURRENT_DATE
          AND b.status IN ('confirmed', 'in_progress')
        ) as upcoming_jobs,
        -- Count completed jobs this month
        (
          SELECT COUNT(*)
          FROM booking_staff bs
          JOIN bookings b ON bs.booking_id = b.id
          WHERE bs.staff_id = s.id
          AND b.status = 'completed'
          AND b.scheduled_date >= date_trunc('month', CURRENT_DATE)
        ) as jobs_this_month
      FROM staff s
      ${whereClause}
      ORDER BY s.${sortField} ${sortDirection}
    `;

    const result = await db.query(query, params);

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error("Error fetching staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch staff members",
    });
  }
};

// Get single staff member details
const getStaffDetails = async (req, res) => {
  try {
    const { id } = req.params;

    const query = `
      SELECT 
        s.*,
        -- Recent bookings
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', b.id,
                'booking_number', b.booking_number,
                'scheduled_date', b.scheduled_date,
                'status', b.status,
                'service_name', sv.name,
                'customer_name', c.first_name || ' ' || c.last_name,
                'role', bs.role
              )
              ORDER BY b.scheduled_date DESC
            )
            FROM booking_staff bs
            JOIN bookings b ON bs.booking_id = b.id
            JOIN services sv ON b.service_id = sv.id
            JOIN customers c ON b.customer_id = c.id
            WHERE bs.staff_id = s.id
            LIMIT 10
          ),
          '[]'::jsonb
        ) as recent_bookings,
        -- Availability patterns
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', sa.id,
                'day_of_week', sa.day_of_week,
                'start_time', sa.start_time,
                'end_time', sa.end_time,
                'is_available', sa.is_available
              )
              ORDER BY sa.day_of_week
            )
            FROM staff_availability sa
            WHERE sa.staff_id = s.id
          ),
          '[]'::jsonb
        ) as availability,
        -- Time off requests
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', sto.id,
                'start_date', sto.start_date,
                'end_date', sto.end_date,
                'reason', sto.reason,
                'status', sto.status
              )
              ORDER BY sto.start_date DESC
            )
            FROM staff_time_off sto
            WHERE sto.staff_id = s.id
            AND sto.end_date >= CURRENT_DATE
          ),
          '[]'::jsonb
        ) as time_off,
        -- Performance stats
        (
          SELECT 
            jsonb_build_object(
              'total_jobs', COUNT(*),
              'completed_jobs', COUNT(*) FILTER (WHERE b.status = 'completed'),
              'avg_feedback_rating', AVG(f.rating),
              'total_earnings', SUM(CASE 
                WHEN b.status = 'completed' 
                THEN s.hourly_rate * (b.estimated_duration / 60.0)
                ELSE 0 
              END)
            )
          FROM booking_staff bs
          JOIN bookings b ON bs.booking_id = b.id
          LEFT JOIN feedback f ON b.id = f.booking_id
          WHERE bs.staff_id = s.id
        ) as performance_stats
      FROM staff s
      WHERE s.id = $1
    `;

    const result = await db.query(query, [id]);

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
    console.error("Error fetching staff details:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch staff details",
    });
  }
};

// Create new staff member
const createStaff = async (req, res) => {
  try {
    const {
      first_name,
      last_name,
      email,
      phone,
      password,
      hourly_rate,
      hire_date,
    } = req.body;

    // Validate required fields
    if (!first_name || !last_name || !email || !phone || !password) {
      return res.status(400).json({
        success: false,
        message:
          "First name, last name, email, phone, and password are required",
      });
    }

    // Check if email already exists
    const checkQuery = "SELECT id FROM staff WHERE email = $1";
    const checkResult = await db.query(checkQuery, [email]);

    if (checkResult.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: "A staff member with this email already exists",
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Insert staff member - ONLY EXISTING COLUMNS
    const insertQuery = `
      INSERT INTO staff (
        first_name, 
        last_name, 
        email, 
        phone, 
        password,
        hourly_rate, 
        hire_date, 
        is_active
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, true)
      RETURNING id, first_name, last_name, email, phone, hourly_rate, 
                hire_date, is_active, created_at
    `;

    const result = await db.query(insertQuery, [
      first_name,
      last_name,
      email,
      phone,
      hashedPassword,
      hourly_rate || 20.0,
      hire_date || new Date(),
    ]);

    res.status(201).json({
      success: true,
      message: "Staff member created successfully",
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Error creating staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create staff member",
    });
  }
};

// Update staff member
const updateStaff = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      first_name,
      last_name,
      email,
      phone,
      role,
      hourly_rate,
      is_active,
      emergency_contact_name,
      emergency_contact_phone,
      address_street,
      address_city,
      address_state,
      address_zip,
    } = req.body;

    // Check if staff exists
    const checkQuery = "SELECT id, email FROM staff WHERE id = $1";
    const checkResult = await db.query(checkQuery, [id]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found",
      });
    }

    // If email is being changed, check for duplicates
    if (email && email !== checkResult.rows[0].email) {
      const emailCheck = "SELECT id FROM staff WHERE email = $1 AND id != $2";
      const emailResult = await db.query(emailCheck, [email, id]);

      if (emailResult.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: "A staff member with this email already exists",
        });
      }
    }

    // Build update query dynamically
    const updates = [];
    const params = [id];
    let paramCount = 2;

    if (first_name !== undefined) {
      updates.push(`first_name = $${paramCount}`);
      params.push(first_name);
      paramCount++;
    }

    if (last_name !== undefined) {
      updates.push(`last_name = $${paramCount}`);
      params.push(last_name);
      paramCount++;
    }

    if (email !== undefined) {
      updates.push(`email = $${paramCount}`);
      params.push(email);
      paramCount++;
    }

    if (phone !== undefined) {
      updates.push(`phone = $${paramCount}`);
      params.push(phone);
      paramCount++;
    }

    if (role !== undefined) {
      updates.push(`role = $${paramCount}`);
      params.push(role);
      paramCount++;
    }

    if (hourly_rate !== undefined) {
      updates.push(`hourly_rate = $${paramCount}`);
      params.push(hourly_rate);
      paramCount++;
    }

    if (is_active !== undefined) {
      updates.push(`is_active = $${paramCount}`);
      params.push(is_active);
      paramCount++;
    }

    if (emergency_contact_name !== undefined) {
      updates.push(`emergency_contact_name = $${paramCount}`);
      params.push(emergency_contact_name);
      paramCount++;
    }

    if (emergency_contact_phone !== undefined) {
      updates.push(`emergency_contact_phone = $${paramCount}`);
      params.push(emergency_contact_phone);
      paramCount++;
    }

    if (address_street !== undefined) {
      updates.push(`address_street = $${paramCount}`);
      params.push(address_street);
      paramCount++;
    }

    if (address_city !== undefined) {
      updates.push(`address_city = $${paramCount}`);
      params.push(address_city);
      paramCount++;
    }

    if (address_state !== undefined) {
      updates.push(`address_state = $${paramCount}`);
      params.push(address_state);
      paramCount++;
    }

    if (address_zip !== undefined) {
      updates.push(`address_zip = $${paramCount}`);
      params.push(address_zip);
      paramCount++;
    }

    if (updates.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No fields to update",
      });
    }

    updates.push("updated_at = CURRENT_TIMESTAMP");

    const updateQuery = `
      UPDATE staff 
      SET ${updates.join(", ")}
      WHERE id = $1
      RETURNING id, first_name, last_name, email, phone, role, hourly_rate, 
                is_active, updated_at
    `;

    const result = await db.query(updateQuery, params);

    // Log activity
    // const adminId = req.user.id;
    // const activityQuery = `
    //   INSERT INTO activity_log (user_id, action, entity_type, entity_id, details)
    //   VALUES ($1, 'update_staff', 'staff', $2, $3)
    // `;

    // await db.query(activityQuery, [
    //   adminId,
    //   id,
    //   JSON.stringify({
    //     updated_fields: Object.keys(req.body),
    //   }),
    // ]);

    res.json({
      success: true,
      message: "Staff member updated successfully",
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Error updating staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update staff member",
    });
  }
};

// Deactivate staff member
const deactivateStaff = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const query = `
      UPDATE staff 
      SET is_active = false, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id, first_name, last_name, email, is_active
    `;

    const result = await db.query(query, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found",
      });
    }

    // Log activity
    // const adminId = req.user.id;
    // const activityQuery = `
    //   INSERT INTO activity_log (user_id, action, entity_type, entity_id, details)
    //   VALUES ($1, 'deactivate_staff', 'staff', $2, $3)
    // `;

    // await db.query(activityQuery, [
    //   adminId,
    //   id,
    //   JSON.stringify({
    //     staff_name: `${result.rows[0].first_name} ${result.rows[0].last_name}`,
    //     reason,
    //   }),
    // ]);

    res.json({
      success: true,
      message: "Staff member deactivated successfully",
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Error deactivating staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to deactivate staff member",
    });
  }
};

// Get staff availability for a specific date
const getStaffAvailability = async (req, res) => {
  try {
    const { date } = req.query;

    if (!date) {
      return res.status(400).json({
        success: false,
        message: "Date parameter is required (YYYY-MM-DD format)",
      });
    }

    const dayOfWeek = new Date(date).getDay();

    const query = `
      SELECT 
        s.id,
        s.first_name,
        s.last_name,
        s.email,
        s.phone,
        -- Check if staff is available that day
        COALESCE(
          (
            SELECT jsonb_build_object(
              'is_available', sa.is_available,
              'start_time', sa.start_time,
              'end_time', sa.end_time
            )
            FROM staff_availability sa
            WHERE sa.staff_id = s.id
            AND sa.day_of_week = $2
          ),
          jsonb_build_object('is_available', false)
        ) as availability,
        -- Check for time off
        EXISTS(
          SELECT 1 FROM staff_time_off sto
          WHERE sto.staff_id = s.id
          AND sto.status = 'approved'
          AND $1::date BETWEEN sto.start_date AND sto.end_date
        ) as on_time_off,
        -- Count bookings for that day
        (
          SELECT COUNT(*)
          FROM booking_staff bs
          JOIN bookings b ON bs.booking_id = b.id
          WHERE bs.staff_id = s.id
          AND b.scheduled_date = $1::date
          AND b.status IN ('confirmed', 'in_progress')
        ) as bookings_on_date
      FROM staff s
      WHERE s.is_active = true
      ORDER BY s.first_name, s.last_name
    `;

    const result = await db.query(query, [date, dayOfWeek]);

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error("Error fetching staff availability:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch staff availability",
    });
  }
};

module.exports = {
  getAllStaff,
  getStaffDetails,
  createStaff,
  updateStaff,
  deactivateStaff,
  getStaffAvailability,
};
