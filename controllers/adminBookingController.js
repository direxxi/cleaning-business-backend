const db = require("../config/database");

/**
 * ADMIN BOOKING MANAGEMENT CONTROLLER
 * Handles all admin operations for bookings
 */

// Get all bookings with filters and pagination
const getAllBookings = async (req, res) => {
  try {
    const {
      status, // Filter by status: pending, confirmed, completed, cancelled
      service_id, // Filter by service
      customer_id, // Filter by customer
      date_from, // Filter bookings from this date
      date_to, // Filter bookings to this date
      search, // Search by customer name, email, or booking number
      page = 1, // Pagination
      limit = 20, // Items per page
      sort_by = "scheduled_date", // Sort field
      sort_order = "DESC", // Sort direction
    } = req.query;

    // Build WHERE clause dynamically based on filters
    const conditions = [];
    const params = [];
    let paramCount = 1;

    if (status) {
      conditions.push(`b.status = $${paramCount}`);
      params.push(status);
      paramCount++;
    }

    if (service_id) {
      conditions.push(`b.service_id = $${paramCount}`);
      params.push(service_id);
      paramCount++;
    }

    if (customer_id) {
      conditions.push(`b.customer_id = $${paramCount}`);
      params.push(customer_id);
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

    if (search) {
      conditions.push(`(
        b.booking_number ILIKE $${paramCount} OR
        c.first_name ILIKE $${paramCount} OR
        c.last_name ILIKE $${paramCount} OR
        c.email ILIKE $${paramCount} OR
        c.phone ILIKE $${paramCount}
      )`);
      params.push(`%${search}%`);
      paramCount++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Calculate offset for pagination
    const offset = (page - 1) * limit;

    // Validate sort fields to prevent SQL injection
    const validSortFields = [
      "scheduled_date",
      "created_at",
      "total_price",
      "status",
      "booking_number",
    ];
    const sortField = validSortFields.includes(sort_by)
      ? sort_by
      : "scheduled_date";
    const sortDirection = sort_order.toUpperCase() === "ASC" ? "ASC" : "DESC";

    // Get total count for pagination
    const countQuery = `
      SELECT COUNT(*) as total
      FROM bookings b
      LEFT JOIN customers c ON b.customer_id = c.id
      ${whereClause}
    `;
    const countResult = await db.query(countQuery, params);
    const totalBookings = parseInt(countResult.rows[0].total);

    // Get bookings with all related data
    const bookingsQuery = `
      SELECT 
        b.id,
        b.booking_number,
        b.status,
        b.scheduled_date,
        b.scheduled_time,
        b.estimated_duration,
        b.required_staff_count,
        b.home_size,
        b.subtotal,
        b.tax_amount,
        b.total_price,
        b.special_instructions,
        b.created_at,
        b.updated_at,
        -- Customer info
        jsonb_build_object(
          'id', c.id,
          'name', c.first_name || ' ' || c.last_name,
          'email', c.email,
          'phone', c.phone
        ) as customer,
        -- Service info
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'type', s.service_type
        ) as service,
        -- Address
        jsonb_build_object(
          'street', b.address_line1,
          'city', b.city,
          'state', b.state,
          'zip', b.zip_code,
          'unit', b.address_line2
        ) as address,
        -- Count assigned staff
        (SELECT COUNT(*) FROM booking_staff WHERE booking_id = b.id) as assigned_staff_count,
        -- Get add-ons
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'name', a.name,
                'price', ba.price_at_booking
              )
            )
            FROM booking_addons ba
            JOIN addons a ON ba.addon_id = a.id
            WHERE ba.booking_id = b.id
          ),
          '[]'::jsonb
        ) as addons
      FROM bookings b
      LEFT JOIN customers c ON b.customer_id = c.id
      LEFT JOIN services s ON b.service_id = s.id
      ${whereClause}
      ORDER BY b.${sortField} ${sortDirection}
      LIMIT $${paramCount} OFFSET $${paramCount + 1}
    `;

    params.push(limit, offset);
    const bookingsResult = await db.query(bookingsQuery, params);

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalBookings / limit);

    res.json({
      success: true,
      data: {
        bookings: bookingsResult.rows,
        pagination: {
          current_page: parseInt(page),
          per_page: parseInt(limit),
          total_items: totalBookings,
          total_pages: totalPages,
          has_next: page < totalPages,
          has_prev: page > 1,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching bookings:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch bookings",
    });
  }
};

// Get single booking details with full information
const getBookingDetails = async (req, res) => {
  try {
    const { id } = req.params;

    const query = `
      SELECT 
        b.*,
        -- Customer details
        jsonb_build_object(
          'id', c.id,
          'first_name', c.first_name,
          'last_name', c.last_name,
          'email', c.email,
          'phone', c.phone,
          'total_bookings', c.total_bookings
        ) as customer,
        -- Service details
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'description', s.description,
          'service_type', s.service_type,
          'base_estimated_duration', s.base_estimated_duration,
          'staff_required', s.staff_required
        ) as service,
        -- Add-ons with full details
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', a.id,
                'name', a.name,
                'description', a.description,
                'estimated_duration', a.estimated_duration,
                'price_at_booking', ba.price_at_booking
              )
            )
            FROM booking_addons ba
            JOIN addons a ON ba.addon_id = a.id
            WHERE ba.booking_id = b.id
          ),
          '[]'::jsonb
        ) as addons,
        -- Assigned staff with details
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', st.id,
                'name', st.first_name || ' ' || st.last_name,
                'email', st.email,
                'phone', st.phone,
                'role', bs.role,
                'assigned_at', bs.assigned_at
              )
            )
            FROM booking_staff bs
            JOIN staff st ON bs.staff_id = st.id
            WHERE bs.booking_id = b.id
          ),
          '[]'::jsonb
        ) as assigned_staff,
        -- Notifications sent
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'type', n.notification_type,
                'channel', n.channel,
                'status', n.status,
                'sent_at', n.sent_at
              )
              ORDER BY n.sent_at DESC
            )
            FROM notifications n
            WHERE n.booking_id = b.id
          ),
          '[]'::jsonb
        ) as notifications,
        -- Payment information
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', p.id,
                'amount', p.amount,
                'payment_method', p.payment_method,
                'status', p.payment_status,
                'paid_at', p.paid_at
              )
              ORDER BY p.created_at DESC
            )
            FROM payments p
            WHERE p.booking_id = b.id
          ),
          '[]'::jsonb
        ) as payments,
        -- Feedback
        (
          SELECT jsonb_build_object(
            'rating', f.rating,
            'comment', f.comment,
            'submitted_at', f.created_at
          )
          FROM feedback f
          WHERE f.booking_id = b.id
        ) as feedback
      FROM bookings b
      LEFT JOIN customers c ON b.customer_id = c.id
      LEFT JOIN services s ON b.service_id = s.id
      WHERE b.id = $1
    `;

    const result = await db.query(query, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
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

// Approve a pending booking
const approveBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;
    const adminId = req.user.id;

    // Check if booking exists and is pending
    const checkQuery =
      "SELECT id, status, booking_number FROM bookings WHERE id = $1";
    const checkResult = await db.query(checkQuery, [id]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const booking = checkResult.rows[0];

    if (booking.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: `Cannot approve booking with status: ${booking.status}`,
      });
    }

    // Update booking status to confirmed
    const updateQuery = `
      UPDATE bookings 
      SET 
        status = 'confirmed',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `;

    const updateResult = await db.query(updateQuery, [id]);

    // Log activity
    const activityQuery = `
      INSERT INTO activity_log (user_id, action, entity_type, entity_id, details)
      VALUES ($1, 'approve_booking', 'booking', $2, $3)
    `;

    await db.query(activityQuery, [
      adminId,
      id,
      JSON.stringify({
        booking_number: booking.booking_number,
        notes,
        previous_status: "pending",
        new_status: "confirmed",
      }),
    ]);

    res.json({
      success: true,
      message: "Booking approved successfully",
      data: updateResult.rows[0],
    });
  } catch (error) {
    console.error("Error approving booking:", error);
    res.status(500).json({
      success: false,
      message: "Failed to approve booking",
    });
  }
};

// Reject a pending booking
const rejectBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const adminId = req.user.id;

    if (!reason) {
      return res.status(400).json({
        success: false,
        message: "Rejection reason is required",
      });
    }

    const checkQuery =
      "SELECT id, status, booking_number FROM bookings WHERE id = $1";
    const checkResult = await db.query(checkQuery, [id]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const booking = checkResult.rows[0];

    if (booking.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: `Cannot reject booking with status: ${booking.status}`,
      });
    }

    const updateQuery = `
      UPDATE bookings 
      SET 
        status = 'cancelled',
        special_instructions = COALESCE(special_instructions || E'\n\n', '') || 'REJECTED: ' || $2,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `;

    const updateResult = await db.query(updateQuery, [id, reason]);

    const activityQuery = `
      INSERT INTO activity_log (user_id, action, entity_type, entity_id, details)
      VALUES ($1, 'reject_booking', 'booking', $2, $3)
    `;

    await db.query(activityQuery, [
      adminId,
      id,
      JSON.stringify({
        booking_number: booking.booking_number,
        reason,
        previous_status: "pending",
        new_status: "cancelled",
      }),
    ]);

    res.json({
      success: true,
      message: "Booking rejected successfully",
      data: updateResult.rows[0],
    });
  } catch (error) {
    console.error("Error rejecting booking:", error);
    res.status(500).json({
      success: false,
      message: "Failed to reject booking",
    });
  }
};

// Cancel a confirmed booking
const cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason, refund_amount } = req.body;
    const adminId = req.user.id;

    const checkQuery =
      "SELECT id, status, booking_number, total_price FROM bookings WHERE id = $1";
    const checkResult = await db.query(checkQuery, [id]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const booking = checkResult.rows[0];

    if (booking.status === "cancelled") {
      return res.status(400).json({
        success: false,
        message: "Booking is already cancelled",
      });
    }

    if (booking.status === "completed") {
      return res.status(400).json({
        success: false,
        message: "Cannot cancel a completed booking",
      });
    }

    const updateQuery = `
      UPDATE bookings 
      SET 
        status = 'cancelled',
        special_instructions = COALESCE(special_instructions || E'\n\n', '') || 'CANCELLED: ' || $2,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `;

    const updateResult = await db.query(updateQuery, [
      id,
      reason || "Cancelled by admin",
    ]);

    const activityQuery = `
      INSERT INTO activity_log (user_id, action, entity_type, entity_id, details)
      VALUES ($1, 'cancel_booking', 'booking', $2, $3)
    `;

    await db.query(activityQuery, [
      adminId,
      id,
      JSON.stringify({
        booking_number: booking.booking_number,
        reason,
        refund_amount,
        previous_status: booking.status,
        new_status: "cancelled",
      }),
    ]);

    res.json({
      success: true,
      message: "Booking cancelled successfully",
      data: updateResult.rows[0],
    });
  } catch (error) {
    console.error("Error cancelling booking:", error);
    res.status(500).json({
      success: false,
      message: "Failed to cancel booking",
    });
  }
};

// Update booking status (generic)
const updateBookingStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = [
      "pending",
      "confirmed",
      "in_progress",
      "completed",
      "cancelled",
      "no_show",
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
      });
    }

    const checkQuery =
      "SELECT id, status, booking_number FROM bookings WHERE id = $1";
    const checkResult = await db.query(checkQuery, [id]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const updateQuery = `
      UPDATE bookings 
      SET status = $2, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `;

    const updateResult = await db.query(updateQuery, [id, status]);

    res.json({
      success: true,
      message: "Booking status updated successfully",
      data: updateResult.rows[0],
    });
  } catch (error) {
    console.error("Error updating booking status:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update booking status",
    });
  }
};

// Get dashboard KPIs and statistics
const getDashboardStats = async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const firstDayOfNextMonth = new Date(
      today.getFullYear(),
      today.getMonth() + 1,
      1
    );

    const statsQuery = `
      SELECT
        COUNT(*) as total_bookings,
        COUNT(*) FILTER (WHERE status = 'pending') as pending_bookings,
        COUNT(*) FILTER (WHERE status = 'confirmed') as confirmed_bookings,
        COUNT(*) FILTER (WHERE status = 'completed') as completed_bookings,
        COUNT(*) FILTER (WHERE status = 'cancelled') as cancelled_bookings,
        SUM(total_price) FILTER (WHERE status = 'completed') as total_revenue,
        SUM(total_price) FILTER (
          WHERE status = 'completed' 
          AND created_at >= $1 
          AND created_at < $2
        ) as monthly_revenue,
        COUNT(*) FILTER (
          WHERE scheduled_date >= $3::date 
          AND scheduled_date < $4::date
        ) as todays_bookings,
        COUNT(*) FILTER (
          WHERE scheduled_date >= date_trunc('week', CURRENT_DATE)
          AND scheduled_date < date_trunc('week', CURRENT_DATE) + interval '7 days'
        ) as this_week_bookings,
        AVG(total_price) FILTER (WHERE status = 'completed') as avg_booking_value,
        COUNT(*) FILTER (
          WHERE status = 'pending' 
          AND created_at < NOW() - interval '24 hours'
        ) as pending_approvals_24h
      FROM bookings
    `;

    const statsResult = await db.query(statsQuery, [
      firstDayOfMonth,
      firstDayOfNextMonth,
      today.toISOString().split("T")[0],
      tomorrow.toISOString().split("T")[0],
    ]);

    const stats = statsResult.rows[0];

    const topCustomersQuery = `
      SELECT 
        c.id,
        c.first_name || ' ' || c.last_name as name,
        c.email,
        c.total_bookings,
        SUM(b.total_price) FILTER (WHERE b.status = 'completed') as total_spent
      FROM customers c
      LEFT JOIN bookings b ON c.id = b.customer_id
      GROUP BY c.id, c.first_name, c.last_name, c.email, c.total_bookings
      HAVING c.total_bookings > 0
      ORDER BY total_spent DESC NULLS LAST
      LIMIT 5
    `;

    const topCustomersResult = await db.query(topCustomersQuery);

    const recentBookingsQuery = `
      SELECT 
        b.id,
        b.booking_number,
        b.status,
        b.scheduled_date,
        b.total_price,
        c.first_name || ' ' || c.last_name as customer_name,
        s.name as service_name
      FROM bookings b
      LEFT JOIN customers c ON b.customer_id = c.id
      LEFT JOIN services s ON b.service_id = s.id
      ORDER BY b.created_at DESC
      LIMIT 10
    `;

    const recentBookingsResult = await db.query(recentBookingsQuery);

    const serviceStatsQuery = `
      SELECT 
        s.id,
        s.name,
        COUNT(b.id) as booking_count,
        SUM(b.total_price) FILTER (WHERE b.status = 'completed') as total_revenue
      FROM services s
      LEFT JOIN bookings b ON s.id = b.service_id
      GROUP BY s.id, s.name
      ORDER BY booking_count DESC
    `;

    const serviceStatsResult = await db.query(serviceStatsQuery);

    res.json({
      success: true,
      data: {
        overview: {
          total_bookings: parseInt(stats.total_bookings) || 0,
          pending_bookings: parseInt(stats.pending_bookings) || 0,
          confirmed_bookings: parseInt(stats.confirmed_bookings) || 0,
          completed_bookings: parseInt(stats.completed_bookings) || 0,
          cancelled_bookings: parseInt(stats.cancelled_bookings) || 0,
          todays_bookings: parseInt(stats.todays_bookings) || 0,
          this_week_bookings: parseInt(stats.this_week_bookings) || 0,
          pending_approvals_24h: parseInt(stats.pending_approvals_24h) || 0,
        },
        revenue: {
          total: parseFloat(stats.total_revenue) || 0,
          monthly: parseFloat(stats.monthly_revenue) || 0,
          average_booking: parseFloat(stats.avg_booking_value) || 0,
        },
        top_customers: topCustomersResult.rows,
        recent_bookings: recentBookingsResult.rows,
        service_stats: serviceStatsResult.rows,
      },
    });
  } catch (error) {
    console.error("Error fetching dashboard stats:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch dashboard statistics",
    });
  }
};

module.exports = {
  getAllBookings,
  getBookingDetails,
  approveBooking,
  rejectBooking,
  cancelBooking,
  updateBookingStatus,
  getDashboardStats,
};
