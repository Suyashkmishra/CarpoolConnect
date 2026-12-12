const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Ride = require('../models/Ride');
const Booking = require('../models/Booking');

// Helper function to format safe public/client user object (never exposes password hash)
const serializeAuthUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  usn: user.usn,
  role: user.role || 'student',
  accountStatus: user.accountStatus || 'active',
  suspensionReason: user.suspensionReason || '',
  createdAt: user.createdAt,
});

// Helper function to create a JWT token for a user
const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
};

// POST /api/auth/register
// Creates a new student account and returns a JWT token
const register = async (req, res) => {
  try {
    const { name, email, password, phone, usn } = req.body;

    // Check that all required fields were sent
    if (!name || !email || !password || !phone || !usn) {
      return res.status(400).json({ message: 'Please fill in all fields' });
    }

    // Check if a user with this email already exists
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists with this email' });
    }

    // Hash the password before saving to the database
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Always enforce student role & active status on public self-registration
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      phone,
      usn,
      role: 'student',
      accountStatus: 'active',
    });

    // Send back the token and basic user info (never send the password)
    res.status(201).json({
      token: generateToken(user._id),
      user: serializeAuthUser(user),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error during registration', error: error.message });
  }
};

// POST /api/auth/login
// Checks email & password and returns a JWT token
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Check that email and password were sent
    if (!email || !password) {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    // Look up the user by email
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    // Compare the entered password with the stored hashed password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    // Send back the token and user info
    res.status(200).json({
      token: generateToken(user._id),
      user: serializeAuthUser(user),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error during login', error: error.message });
  }
};

// GET /api/auth/profile
// Returns the logged-in student's profile details and real MongoDB activity statistics
const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const [rides, bookings] = await Promise.all([
      Ride.find({ driver: req.user._id, status: { $ne: 'deleting' } }).lean(),
      Booking.find({ rider: req.user._id }).lean(),
    ]);

    const openRides = rides.filter((r) => r.status === 'open');
    const totalAvailableSeatsOpenRides = openRides.reduce(
      (sum, r) => sum + (Number(r.availableSeats) || 0),
      0
    );

    const ridesWithDistance = rides.filter(
      (r) => typeof r.distanceKm === 'number' && Number.isFinite(r.distanceKm)
    );
    const totalEstimatedRouteDistanceKm =
      ridesWithDistance.length > 0
        ? Math.round(ridesWithDistance.reduce((sum, r) => sum + r.distanceKm, 0) * 10) / 10
        : null;

    const stats = {
      totalRidesPosted: rides.length,
      openRidesCount: openRides.length,
      totalAvailableSeatsOpenRides,
      ridesWithDistanceCount: ridesWithDistance.length,
      totalEstimatedRouteDistanceKm,
      totalBookingRequestsMade: bookings.length,
      acceptedBookingsCount: bookings.filter((b) => b.status === 'accepted').length,
      pendingBookingsCount: bookings.filter((b) => b.status === 'pending').length,
      rejectedBookingsCount: bookings.filter((b) => b.status === 'rejected').length,
      cancelledBookingsCount: bookings.filter((b) => b.status === 'cancelled').length,
    };

    res.status(200).json({
      user: serializeAuthUser(user),
      stats,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching profile', error: error.message });
  }
};

// PATCH /api/auth/profile
// Updates only editable fields (name, phone) for the logged-in user
const updateProfile = async (req, res) => {
  try {
    const rawName = req.body.name;
    const rawPhone = req.body.phone;

    const name = typeof rawName === 'string' ? rawName.trim() : '';
    const phone = typeof rawPhone === 'string' ? rawPhone.trim() : '';

    if (!name || name.length < 2 || name.length > 80) {
      return res.status(400).json({ message: 'Name must be between 2 and 80 characters' });
    }

    if (!phone || !/^[0-9+\-\s()]{7,15}$/.test(phone)) {
      return res.status(400).json({ message: 'Please provide a valid phone number (7 to 15 digits)' });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { name, phone } },
      { new: true }
    ).select('-password');

    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.status(200).json({
      message: 'Profile updated successfully',
      user: serializeAuthUser(updatedUser),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error updating profile', error: error.message });
  }
};

module.exports = { register, login, getProfile, updateProfile };
