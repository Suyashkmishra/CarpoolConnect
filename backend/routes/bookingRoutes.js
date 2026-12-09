const express = require('express');
const auth = require('../middleware/auth');
const {
  createBooking,
  getMyBookings,
  getRideBookings,
  acceptBooking,
  rejectBooking,
  cancelBooking,
} = require('../controllers/bookingController');

const router = express.Router();

// All booking routes require the user to be logged in
router.post('/', auth, createBooking);
router.get('/mine', auth, getMyBookings);
router.get('/ride/:rideId', auth, getRideBookings);
router.patch('/:id/accept', auth, acceptBooking);
router.patch('/:id/reject', auth, rejectBooking);
router.patch('/:id/cancel', auth, cancelBooking);

module.exports = router;
