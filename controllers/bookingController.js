const { query } = require("../config/database");
const { calculateQuote } = require("../utils/pricingCalculator");
const {
  generateBookingNumber,
  getOrCreateCustomer,
} = require("../utils/bookingHelper");
const { sendBookingConfirmation } = require("../utils/notificationHelper");

/**
 * @route   POST /api/bookings
 * @desc    Create a new booking
 * @access  Public (customers don't need account)
 */
const createBooking = async (req, res, next) => {
  try {
    const {
      customer,
      service_id,
      home_size,
      scheduled_date,
      scheduled_time,
      address,
      addon_ids,
      special_instructions,
      access_instructions,
      has_pets,
      pet_details,
    } = req.body;

    // 1. Validate required fields
    if (
      !customer ||
      !service_id ||
      !home_size ||
      !scheduled_date ||
      !scheduled_time ||
      !address
    ) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields",
      });
    }

    // 2. Validate customer fields
    if (
      !customer.email ||
      !customer.first_name ||
      !customer.last_name ||
      !customer.phone
    ) {
      return res.status(400).json({
        success: false,
        error: "Customer email, first_name, last_name, and phone are required",
      });
    }

    // 3. Calculate pricing
    const quote = await calculateQuote({
      service_id,
      home_size,
      addon_ids: addon_ids || [],
      zip_code: address.zip_code,
    });

    // 4. Get or create customer (FIXED: transform address fields from frontend format to DB format)
    const customerId = await getOrCreateCustomer(query, {
      email: customer.email,
      first_name: customer.first_name,
      last_name: customer.last_name,
      phone: customer.phone,
      address: {
        address_line1: address.street,
        address_line2: address.apartment || null,
        city: address.city,
        state: address.state,
        zip_code: address.zip_code,
      },
    });

    // 5. Generate booking number
    const bookingNumber = await generateBookingNumber(query);

    // 6. Create booking
    const bookingResult = await query(
      `INSERT INTO bookings (
        booking_number, customer_id, service_id, home_size,
        scheduled_date, scheduled_time, estimated_duration,
        address_line1, address_line2, city, state, zip_code,
        special_instructions, access_instructions, has_pets, pet_details,
        required_staff_count, service_price, addons_price, subtotal,
        tax_amount, total_price, status
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
        $17, $18, $19, $20, $21, $22, 'pending'
      ) RETURNING *`,
      [
        bookingNumber,
        customerId,
        service_id,
        home_size,
        scheduled_date,
        scheduled_time,
        quote.estimated_duration,
        address.street,
        address.apartment || null,
        address.city,
        address.state,
        address.zip_code,
        special_instructions || null,
        access_instructions || null,
        has_pets || false,
        pet_details || null,
        quote.required_staff,
        quote.service_price,
        quote.addons_price,
        quote.subtotal,
        quote.tax_amount,
        quote.total,
      ]
    );

    const booking = bookingResult.rows[0];

    // 7. Create booking_addons entries if any
    if (addon_ids && addon_ids.length > 0) {
      for (const addonId of addon_ids) {
        const addon = quote.breakdown.addons.find((a) => a.id === addonId);
        if (addon) {
          await query(
            `INSERT INTO booking_addons (booking_id, addon_id, price_at_booking)
             VALUES ($1, $2, $3)`,
            [booking.id, addonId, addon.price]
          );
        }
      }
    }

    // 8. Send confirmation notification
    await sendBookingConfirmation(booking, customer);

    // 9. Return success
    res.status(201).json({
      success: true,
      message: "Booking created successfully",
      data: {
        booking_id: booking.id,
        booking_number: booking.booking_number,
        status: booking.status,
        scheduled_date: booking.scheduled_date,
        scheduled_time: booking.scheduled_time,
        total_price: parseFloat(booking.total_price),
        estimated_duration: booking.estimated_duration,
        customer_email: customer.email,
        confirmation_sent: true,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/bookings/:id
 * @desc    Get booking details
 * @access  Public (with booking number verification)
 */
const getBookingById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await query(
      `SELECT 
        b.*,
        s.name as service_name,
        s.service_type,
        c.email as customer_email,
        c.first_name as customer_first_name,
        c.last_name as customer_last_name,
        c.phone as customer_phone
       FROM bookings b
       JOIN services s ON b.service_id = s.id
       JOIN customers c ON b.customer_id = c.id
       WHERE b.id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: "Booking not found",
      });
    }

    res.status(200).json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createBooking,
  getBookingById,
};
