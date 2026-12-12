const express = require('express');
const auth = require('../middleware/auth');
const {
  getOverview,
  getUsers,
  getUserById,
  suspendUser,
  reactivateUser,
  getRides,
  removeRide,
  getReports,
  updateReportStatus,
} = require('../controllers/adminController');

const router = express.Router();

// Every admin endpoint strictly enforces valid JWT authentication AND server-side admin role
router.use(auth, auth.requireAdmin);

router.get('/overview', getOverview);

router.get('/users', getUsers);
router.get('/users/:id', getUserById);
router.patch('/users/:id/suspend', suspendUser);
router.patch('/users/:id/reactivate', reactivateUser);

router.get('/rides', getRides);
router.delete('/rides/:id', removeRide);

router.get('/reports', getReports);
router.patch('/reports/:id', updateReportStatus);

module.exports = router;
