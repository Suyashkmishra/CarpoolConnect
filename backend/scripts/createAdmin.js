const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

dotenv.config();

/**
 * Secure server-side bootstrap script to create or promote an administrator account.
 * Reads credentials strictly from environment variables (never hardcoded):
 *   ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME (optional), ADMIN_PHONE (optional), ADMIN_USN (optional)
 *
 * Example usage:
 *   ADMIN_EMAIL=admin@college.edu ADMIN_PASSWORD='StrongPassword123!' npm run create-admin
 */
const run = async () => {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = (process.env.ADMIN_NAME || 'Campus Administrator').trim();
  const phone = (process.env.ADMIN_PHONE || '9000000000').trim();
  const usn = (process.env.ADMIN_USN || 'ADMIN001').trim().toUpperCase();

  if (!email || !password) {
    console.error('Error: ADMIN_EMAIL and ADMIN_PASSWORD environment variables are required.');
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('Error: ADMIN_PASSWORD must be at least 8 characters long.');
    process.exit(1);
  }

  await connectDB();

  const existing = await User.findOne({ email });
  if (existing) {
    const salt = await bcrypt.genSalt(10);
    existing.password = await bcrypt.hash(password, salt);
    existing.role = 'admin';
    existing.accountStatus = 'active';
    existing.suspensionReason = '';
    existing.suspendedAt = null;
    existing.suspendedBy = null;
    await existing.save();
    console.log(`Updated existing user (${existing.email}) with admin role.`);
  } else {
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    const created = await User.create({
      name,
      email,
      password: hashedPassword,
      phone,
      usn,
      role: 'admin',
      accountStatus: 'active',
    });
    console.log(`Created admin account (${created.email}).`);
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('Admin bootstrap failed:', err.message);
  process.exit(1);
});
