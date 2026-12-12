const express = require('express');
const auth = require('../middleware/auth');
const {
  getUnreadCount,
  getBookingMessages,
  sendMessage,
  markMessagesAsRead,
} = require('../controllers/messageController');

const router = express.Router();

// All chat routes require authentication
router.get('/unread-count', auth, getUnreadCount);
router.get('/:bookingId', auth, getBookingMessages);
router.post('/:bookingId', auth, auth.requireActiveUser, sendMessage);
router.patch('/:bookingId/read', auth, markMessagesAsRead);

module.exports = router;
