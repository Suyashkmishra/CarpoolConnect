const express = require('express');
const auth = require('../middleware/auth');
const { register, login, getProfile, updateProfile } = require('../controllers/authController');

const router = express.Router();

// Public auth routes
router.post('/register', register);
router.post('/login', login);

// Protected profile routes for logged-in user
router.get('/profile', auth, getProfile);
router.patch('/profile', auth, auth.requireActiveUser, updateProfile);

module.exports = router;
