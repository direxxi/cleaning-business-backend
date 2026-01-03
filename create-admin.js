require('dotenv').config();
const bcrypt = require('bcrypt');
const { query } = require('./config/database');

async function createAdmin() {
  try {
    const email = 'admin@cleaningbusiness.com';
    const password = 'Admin123!Clean';
    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await query(
      `INSERT INTO users (email, password_hash, first_name, last_name, role, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO UPDATE 
       SET password_hash = $2
       RETURNING id, email, role`,
      [email, hashedPassword, 'Admin', 'User', 'admin', true]
    );

    console.log('✅ Admin user created successfully!');
    console.log('📧 Email:', result.rows[0].email);
    console.log('🔑 Password: Admin123!Clean');
    console.log('👤 Role:', result.rows[0].role);
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error creating admin:', error.message);
    process.exit(1);
  }
}

createAdmin();
