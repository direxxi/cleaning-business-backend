const db = require("../config/database");

/**
 * STAFF ASSIGNMENT CONTROLLER
 * Handles assigning and unassigning staff to bookings
 */

// Assign staff to a booking
const assignStaffToBooking = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { staff_ids } = req.body;

    if (!staff_ids || !Array.isArray(staff_ids) || staff_ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: "staff_ids array is required and must not be empty",
      });
    }

    // Check if booking exists
    const bookingQuery = `
      SELECT 
        b.id, 
        b.booking_number, 
        b.scheduled_date, 
        b.scheduled_time,
        b.status,
        b.required_staff_count
      FROM bookings b
      WHERE b.id = $1
    `;
    const bookingResult = await db.query(bookingQuery, [bookingId]);

    if (bookingResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const booking = bookingResult.rows[0];

    // Check if booking can have staff assigned
    if (booking.status === "cancelled" || booking.status === "completed") {
      return res.status(400).json({
        success: false,
        message: `Cannot assign staff to ${booking.status} booking`,
      });
    }

    // Check if staff members exist and are active
    const staffCheckQuery = `
      SELECT id, first_name, last_name, is_active
      FROM staff
      WHERE id = ANY($1::uuid[])
    `;
    const staffCheckResult = await db.query(staffCheckQuery, [staff_ids]);

    if (staffCheckResult.rows.length !== staff_ids.length) {
      return res.status(400).json({
        success: false,
        message: "One or more staff IDs are invalid",
      });
    }

    const inactiveStaff = staffCheckResult.rows.filter((s) => !s.is_active);
    if (inactiveStaff.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot assign inactive staff: ${inactiveStaff
          .map((s) => `${s.first_name} ${s.last_name}`)
          .join(", ")}`,
      });
    }

    // Check if already assigned (prevent duplicates)
    const existingQuery = `
      SELECT staff_id 
      FROM booking_staff 
      WHERE booking_id = $1 AND staff_id = ANY($2::uuid[])
    `;
    const existingResult = await db.query(existingQuery, [
      bookingId,
      staff_ids,
    ]);
    const alreadyAssigned = existingResult.rows.map((r) => r.staff_id);

    // Filter out already assigned staff
    const newStaffIds = staff_ids.filter((id) => !alreadyAssigned.includes(id));

    if (newStaffIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "All specified staff are already assigned to this booking",
      });
    }

    // Assign staff to booking
    const assignPromises = newStaffIds.map((staffId) => {
      const assignQuery = `
        INSERT INTO booking_staff (booking_id, staff_id, assigned_at)
        VALUES ($1, $2, CURRENT_TIMESTAMP)
        RETURNING *
      `;
      return db.query(assignQuery, [bookingId, staffId]);
    });

    await Promise.all(assignPromises);

    // Get current staff count
    const countQuery =
      "SELECT COUNT(*) as count FROM booking_staff WHERE booking_id = $1";
    const countResult = await db.query(countQuery, [bookingId]);
    const currentStaffCount = parseInt(countResult.rows[0].count);

    // Get assigned staff details
    const staffDetailsQuery = `
      SELECT 
        s.id,
        s.first_name,
        s.last_name,
        s.first_name || ' ' || s.last_name as name,
        s.email,
        s.phone,
        bs.assigned_at
      FROM booking_staff bs
      JOIN staff s ON bs.staff_id = s.id
      WHERE bs.booking_id = $1
      ORDER BY bs.assigned_at
    `;

    const staffDetailsResult = await db.query(staffDetailsQuery, [bookingId]);

    res.json({
      success: true,
      message: `${newStaffIds.length} staff member(s) assigned successfully`,
      data: {
        booking_id: bookingId,
        booking_number: booking.booking_number,
        required_staff_count: booking.required_staff_count,
        current_staff_count: currentStaffCount,
        assigned_staff: staffDetailsResult.rows,
      },
    });
  } catch (error) {
    console.error("Error assigning staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to assign staff to booking",
    });
  }
};

// Unassign staff from a booking
const unassignStaffFromBooking = async (req, res) => {
  try {
    const { bookingId, staffId } = req.params;

    // Check if assignment exists
    const checkQuery = `
      SELECT 
        bs.*,
        b.booking_number,
        b.status,
        s.first_name || ' ' || s.last_name as staff_name
      FROM booking_staff bs
      JOIN bookings b ON bs.booking_id = b.id
      JOIN staff s ON bs.staff_id = s.id
      WHERE bs.booking_id = $1 AND bs.staff_id = $2
    `;

    const checkResult = await db.query(checkQuery, [bookingId, staffId]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Staff assignment not found",
      });
    }

    const assignment = checkResult.rows[0];

    // Check if booking is in a state that allows unassignment
    if (assignment.status === "completed") {
      return res.status(400).json({
        success: false,
        message: "Cannot unassign staff from completed booking",
      });
    }

    // Remove assignment
    const deleteQuery = `
      DELETE FROM booking_staff
      WHERE booking_id = $1 AND staff_id = $2
    `;

    await db.query(deleteQuery, [bookingId, staffId]);

    res.json({
      success: true,
      message: "Staff unassigned successfully",
    });
  } catch (error) {
    console.error("Error unassigning staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to unassign staff from booking",
    });
  }
};

// Get assigned staff for a booking
const getAssignedStaff = async (req, res) => {
  try {
    const { bookingId } = req.params;

    const query = `
      SELECT 
        s.id,
        s.first_name,
        s.last_name,
        s.email,
        s.phone,
        bs.assigned_at,
        s.total_jobs_completed
      FROM booking_staff bs
      JOIN staff s ON bs.staff_id = s.id
      WHERE bs.booking_id = $1
      ORDER BY bs.assigned_at
    `;

    const result = await db.query(query, [bookingId]);

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error("Error fetching assigned staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch assigned staff",
    });
  }
};

// Auto-assign staff to a booking based on availability
const autoAssignStaff = async (req, res) => {
  try {
    const { bookingId } = req.params;

    // Get booking details
    const bookingQuery = `
      SELECT 
        b.id,
        b.booking_number,
        b.scheduled_date,
        b.scheduled_time,
        b.required_staff_count,
        b.estimated_duration,
        b.status
      FROM bookings b
      WHERE b.id = $1
    `;

    const bookingResult = await db.query(bookingQuery, [bookingId]);

    if (bookingResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const booking = bookingResult.rows[0];

    if (booking.status === "cancelled" || booking.status === "completed") {
      return res.status(400).json({
        success: false,
        message: `Cannot auto-assign staff to ${booking.status} booking`,
      });
    }

    // Check current staff count
    const currentStaffQuery =
      "SELECT COUNT(*) as count FROM booking_staff WHERE booking_id = $1";
    const currentStaffResult = await db.query(currentStaffQuery, [bookingId]);
    const currentStaffCount = parseInt(currentStaffResult.rows[0].count);

    if (currentStaffCount >= booking.required_staff_count) {
      return res.status(400).json({
        success: false,
        message: `Booking already has ${currentStaffCount} staff assigned (requires ${booking.required_staff_count})`,
      });
    }

    const staffNeeded = booking.required_staff_count - currentStaffCount;

    // Find available staff
    const availableStaffQuery = `
      SELECT 
        s.id,
        s.first_name,
        s.last_name,
        s.total_jobs_completed,
        (
          SELECT COUNT(*)
          FROM booking_staff bs
          JOIN bookings b ON bs.booking_id = b.id
          WHERE bs.staff_id = s.id
          AND b.scheduled_date = $2
          AND b.status IN ('confirmed', 'in_progress')
        ) as bookings_on_date
      FROM staff s
      WHERE s.is_active = true
      AND NOT EXISTS (
        SELECT 1 FROM booking_staff bs
        WHERE bs.booking_id = $1
        AND bs.staff_id = s.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM booking_staff bs
        JOIN bookings b ON bs.booking_id = b.id
        WHERE bs.staff_id = s.id
        AND b.scheduled_date = $2
        AND b.scheduled_time = $3
        AND b.status IN ('confirmed', 'in_progress')
      )
      ORDER BY 
        bookings_on_date ASC,
        s.total_jobs_completed DESC
      LIMIT $4
    `;

    const availableStaffResult = await db.query(availableStaffQuery, [
      bookingId,
      booking.scheduled_date,
      booking.scheduled_time,
      staffNeeded,
    ]);

    if (availableStaffResult.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No available staff found for this booking time",
      });
    }

    // Assign the available staff
    const staffToAssign = availableStaffResult.rows;
    const assignPromises = staffToAssign.map((staff) => {
      const assignQuery = `
        INSERT INTO booking_staff (booking_id, staff_id, assigned_at)
        VALUES ($1, $2, CURRENT_TIMESTAMP)
      `;
      return db.query(assignQuery, [bookingId, staff.id]);
    });

    await Promise.all(assignPromises);

    res.json({
      success: true,
      message: `${staffToAssign.length} staff member(s) auto-assigned successfully`,
      data: {
        booking_id: bookingId,
        booking_number: booking.booking_number,
        required_staff_count: booking.required_staff_count,
        staff_assigned: currentStaffCount + staffToAssign.length,
        assigned_staff: staffToAssign.map((s) => ({
          id: s.id,
          name: `${s.first_name} ${s.last_name}`,
          total_jobs: s.total_jobs_completed,
        })),
      },
    });
  } catch (error) {
    console.error("Error auto-assigning staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to auto-assign staff",
    });
  }
};

module.exports = {
  assignStaffToBooking,
  unassignStaffFromBooking,
  getAssignedStaff,
  autoAssignStaff,
};
