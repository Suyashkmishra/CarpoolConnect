const express = require('express');
const auth = require('../middleware/auth');
const {
  createRide,
  getRides,
  getRecommendedRides,
  getMyRides,
  getRideById,
  getRideRoute,
  deleteRide,
  updateRideLocation,
  updateTrackingState,
  confirmRideArrival,
  updateRideJourneyStatus,
} = require('../controllers/rideController');

const router = express.Router();

// Public routes to browse, recommend, and view rides
router.get('/', getRides);
router.get('/recommendations', getRecommendedRides);

// Protected route for driver's own rides (must come before /:id)
router.get('/mine', auth, getMyRides);

router.get('/:id/route', getRideRoute);
router.get('/:id', getRideById);

// Protected routes to post, monitor automatic journey location, or delete a ride
router.post('/', auth, auth.requireActiveUser, createRide);
router.post('/:id/location', auth, auth.requireActiveUser, updateRideLocation);
router.patch('/:id/tracking-state', auth, auth.requireActiveUser, updateTrackingState);
router.post('/:id/confirm-arrival', auth, auth.requireActiveUser, confirmRideArrival);
router.patch('/:id/status', auth, auth.requireActiveUser, updateRideJourneyStatus);
router.delete('/:id', auth, auth.requireActiveUser, deleteRide);

module.exports = router;
