/**
 * Generate unique booking number
 * Format: CLN-YYYYMMDD-####
 * Example: CLN-20251118-0001
 */
const generateBookingNumber = async (query) => {
  const today = new Date();
  const dateStr = today.toISOString().split('T')[0].replace(/-/g, ''); // YYYYMMDD
  
  // Get count of bookings today
  const result = await query(
    `SELECT COUNT(*) FROM bookings WHERE DATE(created_at) = CURRENT_DATE`
  );
  
  const todayCount = parseInt(result.rows[0].count) + 1;
  const sequenceNumber = todayCount.toString().padStart(4, '0');
  
  return `CLN-${dateStr}-${sequenceNumber}`;
};

/**
 * Check if customer exists, if not create them
 * Returns customer ID
 */
const getOrCreateCustomer = async (query, customerData) => {
  const { email, first_name, last_name, phone, address } = customerData;
  
  // Check if customer exists
  const existingCustomer = await query(
    'SELECT id FROM customers WHERE email = $1',
    [email]
  );
  
  if (existingCustomer.rows.length > 0) {
    return existingCustomer.rows[0].id;
  }
  
  // Create new customer
  const newCustomer = await query(
    `INSERT INTO customers (
      email, first_name, last_name, phone,
      address_line1, address_line2, city, state, zip_code
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    RETURNING id`,
    [
      email,
      first_name,
      last_name,
      phone,
      address.address_line1,
      address.address_line2 || null,
      address.city,
      address.state,
      address.zip_code,
    ]
  );
  
  return newCustomer.rows[0].id;
};

module.exports = {
  generateBookingNumber,
  getOrCreateCustomer,
};
