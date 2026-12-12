const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Middleware to protect private routes by checking the JWT token
const auth = async (req, res, next) => {
  try {
    // Expect header format: "Bearer <token>"
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'No token provided, authorization denied' });
    }

    // Extract the token part after "Bearer "
    const token = authHeader.split(' ')[1];

    // Verify the token using our secret key
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Find the logged-in user and exclude the password field
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({ message: 'User not found, authorization denied' });
    }

    // Attach user info to req so route controllers can access it
    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

// Rejects requests from suspended user accounts on protected actions
const requireActiveUser = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  if (req.user.accountStatus === 'suspended') {
    const reasonText = req.user.suspensionReason
      ? ` Reason: ${req.user.suspensionReason}`
      : '';
    return res.status(403).json({
      message: `Your account is currently suspended and cannot perform this action.${reasonText}`,
    });
  }
  next();
};

// Enforces server-side administrator role authorization
const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden: administrator access required' });
  }
  if (req.user.accountStatus === 'suspended') {
    return res.status(403).json({ message: 'Administrator account is suspended' });
  }
  next();
};

auth.requireActiveUser = requireActiveUser;
auth.requireAdmin = requireAdmin;

module.exports = auth;
