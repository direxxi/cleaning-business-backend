const { query } = require('../config/database');

/**
 * Calculate complete booking quote
 * @param {object} params - Quote parameters
 * @param {string} params.service_id - Service UUID
 * @param {string} params.home_size - Home size (studio, one_bedroom, etc.)
 * @param {array} params.addon_ids - Array of addon UUIDs
 * @param {string} params.zip_code - Customer zip code (for tax calculation)
 * @returns {object} Complete quote with pricing breakdown
 */
const calculateQuote = async ({ service_id, home_size, addon_ids = [], zip_code }) => {
  try {
    // 1. Validate inputs
    if (!service_id || !home_size) {
      throw new Error('Service ID and home size are required');
    }

    // Valid home sizes
    const validHomeSizes = [
      'studio',
      'one_bedroom',
      'two_bedroom',
      'three_bedroom',
      'four_bedroom',
      'five_plus_bedroom',
    ];

    if (!validHomeSizes.includes(home_size)) {
      throw new Error(`Invalid home size. Must be one of: ${validHomeSizes.join(', ')}`);
    }

    // 2. Get service details
    const serviceResult = await query(
      'SELECT * FROM services WHERE id = $1 AND is_active = true',
      [service_id]
    );

    if (serviceResult.rows.length === 0) {
      throw new Error('Service not found or inactive');
    }

    const service = serviceResult.rows[0];

    // 3. Get service price for home size
    const servicePrice = service.base_pricing[home_size];
    if (!servicePrice) {
      throw new Error(`Pricing not available for home size: ${home_size}`);
    }

    // 4. Get service duration for home size
    const serviceDuration = service.duration_estimates[home_size];
    if (!serviceDuration) {
      throw new Error(`Duration estimate not available for home size: ${home_size}`);
    }

    // 5. Calculate add-ons if any
    let addonsPrice = 0;
    let addonsDuration = 0;
    const addonsDetails = [];

    if (addon_ids && addon_ids.length > 0) {
      const addonsResult = await query(
        'SELECT * FROM addons WHERE id = ANY($1) AND is_active = true',
        [addon_ids]
      );

      for (const addon of addonsResult.rows) {
        addonsPrice += parseFloat(addon.price);
        addonsDuration += addon.additional_time;
        addonsDetails.push({
          id: addon.id,
          name: addon.name,
          price: parseFloat(addon.price),
          duration: addon.additional_time,
        });
      }
    }

    // 6. Calculate subtotal
    const subtotal = parseFloat(servicePrice) + addonsPrice;

    // 7. Calculate tax
    const taxRate = getTaxRate(zip_code);
    const taxAmount = subtotal * taxRate;

    // 8. Calculate total
    const total = subtotal + taxAmount;

    // 9. Calculate total duration
    const estimatedDuration = serviceDuration + addonsDuration;

    // 10. Determine required staff
    const requiredStaff = service.min_staff_required;

    // 11. Return complete quote
    return {
      service_price: parseFloat(servicePrice),
      addons_price: addonsPrice,
      subtotal: parseFloat(subtotal.toFixed(2)),
      tax_rate: taxRate,
      tax_amount: parseFloat(taxAmount.toFixed(2)),
      total: parseFloat(total.toFixed(2)),
      estimated_duration: estimatedDuration,
      required_staff: requiredStaff,
      breakdown: {
        service: {
          id: service.id,
          name: service.name,
          home_size: home_size,
          price: parseFloat(servicePrice),
          duration: serviceDuration,
        },
        addons: addonsDetails,
      },
    };
  } catch (error) {
    throw error;
  }
};

/**
 * Get tax rate based on zip code
 * For MVP, using a simple flat rate
 * In production, you'd integrate with a tax API like TaxJar or Avalara
 * 
 * @param {string} zip_code - US zip code
 * @returns {number} Tax rate as decimal (e.g., 0.08 for 8%)
 */
const getTaxRate = (zip_code) => {
  // For MVP: Simple flat rate of 8%
  // TODO: Integrate with tax API for accurate rates by location
  
  // Example state-based rates (simplified)
  const stateTaxRates = {
    // California
    '90': 0.0875,
    '91': 0.0875,
    '92': 0.0875,
    '93': 0.0875,
    '94': 0.0875,
    '95': 0.0875,
    '96': 0.0875,
    
    // New York
    '10': 0.08875,
    '11': 0.08875,
    '12': 0.08,
    '13': 0.08,
    '14': 0.08,
    
    // Texas (no state income tax, lower sales tax)
    '75': 0.0625,
    '76': 0.0625,
    '77': 0.0625,
    '78': 0.0625,
    '79': 0.0625,
    
    // Florida
    '32': 0.06,
    '33': 0.06,
    '34': 0.06,
  };

  // Get first 2 digits of zip code
  const zipPrefix = zip_code ? zip_code.substring(0, 2) : null;

  // Return state rate or default
  return stateTaxRates[zipPrefix] || 0.08; // Default 8%
};

/**
 * Calculate required staff count based on service and home size
 * Some large homes may need more staff
 * 
 * @param {object} service - Service object from database
 * @param {string} home_size - Home size
 * @returns {number} Number of staff required
 */
const calculateRequiredStaff = (service, home_size) => {
  const baseStaff = service.min_staff_required;

  // For large homes, may need additional staff
  if (home_size === 'five_plus_bedroom') {
    return Math.min(baseStaff + 1, service.max_staff_required);
  }

  if (home_size === 'four_bedroom') {
    return Math.min(baseStaff + 1, service.max_staff_required);
  }

  return baseStaff;
};

module.exports = {
  calculateQuote,
  getTaxRate,
  calculateRequiredStaff,
};
