const express = require('express');
const auth = require('../middleware/auth');
const {
  getMyNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} = require('../controllers/notificationController');

const router = express.Router();

// All notification routes are private to the logged-in user
router.get('/', auth, getMyNotifications);
router.patch('/read-all', auth, markAllNotificationsAsRead);
router.patch('/:id/read', auth, markNotificationAsRead);

module.exports = router;
