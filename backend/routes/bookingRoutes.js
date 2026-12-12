const express = require('express');
const auth = require('../middleware/auth');
const {
  createBooking,
  getMyBookings,
  getRideBookings,
  acceptBooking,
  rejectBooking,
  cancelBooking,
  sendEmergencySos,
} = require('../controllers/bookingController');

const router = express.Router();

// All booking routes require the user to be logged in
router.post('/', auth, auth.requireActiveUser, createBooking);
router.get('/mine', auth, getMyBookings);
router.get('/ride/:rideId', auth, getRideBookings);
router.patch('/:id/accept', auth, auth.requireActiveUser, acceptBooking);
router.patch('/:id/reject', auth, auth.requireActiveUser, rejectBooking);
router.patch('/:id/cancel', auth, auth.requireActiveUser, cancelBooking);
router.post('/:id/sos', auth, auth.requireActiveUser, sendEmergencySos);

module.exports = router;
