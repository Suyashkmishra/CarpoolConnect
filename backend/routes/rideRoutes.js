const express = require('express');
const auth = require('../middleware/auth');
const {
  createRide,
  getRides,
  getMyRides,
  getRideById,
  deleteRide,
} = require('../controllers/rideController');

const router = express.Router();

// Public routes to browse and view rides
router.get('/', getRides);

// Protected route for driver's own rides (must come before /:id)
router.get('/mine', auth, getMyRides);

router.get('/:id', getRideById);

// Protected routes to post or delete a ride
router.post('/', auth, createRide);
router.delete('/:id', auth, deleteRide);

module.exports = router;
