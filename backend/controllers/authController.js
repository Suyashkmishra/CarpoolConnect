const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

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

    // Save the new user
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      phone,
      usn,
    });

    // Send back the token and basic user info (never send the password)
    res.status(201).json({
      token: generateToken(user._id),
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        usn: user.usn,
      },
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
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        usn: user.usn,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error during login', error: error.message });
  }
};

module.exports = { register, login };
