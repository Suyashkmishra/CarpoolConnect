const express = require('express');
const auth = require('../middleware/auth');
const {
  getSavedRides,
  getSavedRideIds,
  saveRide,
  unsaveRide,
} = require('../controllers/savedRideController');

const router = express.Router();

// All saved ride endpoints strictly belong to the authenticated user
router.use(auth);

router.get('/', getSavedRides);
router.get('/ids', getSavedRideIds);
router.post('/:rideId', saveRide);
router.delete('/:rideId', unsaveRide);

module.exports = router;
