const mongoose = require('mongoose');
const Message = require('../models/Message');
const Booking = require('../models/Booking');

const MAX_MESSAGE_LENGTH = 1000;

// Verify booking exists, is pending/accepted, and logged-in user is either driver or passenger
const loadAuthorizedChatContext = async (bookingId, userId) => {
  if (!mongoose.isValidObjectId(bookingId)) {
    return { errorStatus: 400, errorMessage: 'Invalid booking ID' };
  }

  const booking = await Booking.findById(bookingId)
    .populate('rider', 'name')
    .populate({
      path: 'ride',
      select: 'driver from to date time status',
      populate: { path: 'driver', select: 'name' },
    });

  if (!booking) {
    return { errorStatus: 404, errorMessage: 'Booking not found' };
  }

  if (!booking.ride || booking.ride.status === 'deleting') {
    return { errorStatus: 404, errorMessage: 'Associated ride no longer exists' };
  }

  if (booking.status !== 'pending' && booking.status !== 'accepted') {
    return {
      errorStatus: 400,
      errorMessage: 'Chat is only available for pending or accepted bookings',
    };
  }

  const riderId = String(booking.rider?._id || booking.rider);
  const driverId = String(booking.ride.driver?._id || booking.ride.driver);
  const currentUserId = String(userId);

  if (currentUserId !== riderId && currentUserId !== driverId) {
    return {
      errorStatus: 403,
      errorMessage: 'Only the driver and passenger of this booking can access this chat',
    };
  }

  const isCurrentUserRider = currentUserId === riderId;
  const otherParticipant = isCurrentUserRider
    ? { id: driverId, name: booking.ride.driver?.name || 'Driver' }
    : { id: riderId, name: booking.rider?.name || 'Passenger' };

  return {
    booking,
    otherParticipant,
  };
};

// GET /api/messages/unread-count
// Returns total unread messages and unread booking threads for the logged-in user
const getUnreadCount = async (req, res) => {
  try {
    const unreadMessages = await Message.find({
      receiver: req.user._id,
      isRead: false,
    })
      .populate('sender', 'name')
      .populate({
        path: 'booking',
        select: 'status ride',
        populate: { path: 'ride', select: 'from to date time status' },
      })
      .sort({ createdAt: -1 })
      .lean();

    // Group unread counts by booking (excluding deleted/cancelled/rejected bookings)
    const threadMap = new Map();
    let totalUnread = 0;

    for (const msg of unreadMessages) {
      if (
        !msg.booking ||
        !msg.booking.ride ||
        msg.booking.ride.status === 'deleting' ||
        (msg.booking.status !== 'pending' && msg.booking.status !== 'accepted')
      ) {
        continue;
      }

      totalUnread++;
      const bId = String(msg.booking._id);
      if (!threadMap.has(bId)) {
        threadMap.set(bId, {
          bookingId: bId,
          senderName: msg.sender?.name || 'User',
          from: msg.booking.ride.from,
          to: msg.booking.ride.to,
          date: msg.booking.ride.date,
          unreadCount: 0,
        });
      }
      threadMap.get(bId).unreadCount += 1;
    }

    res.status(200).json({
      unreadCount: totalUnread,
      unreadThreads: Array.from(threadMap.values()),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching unread messages', error: error.message });
  }
};

// GET /api/messages/:bookingId
// Fetches chat history for a booking
const getBookingMessages = async (req, res) => {
  try {
    const ctx = await loadAuthorizedChatContext(req.params.bookingId, req.user._id);
    if (ctx.errorStatus) {
      return res.status(ctx.errorStatus).json({ message: ctx.errorMessage });
    }

    const messages = await Message.find({ booking: ctx.booking._id })
      .populate('sender', 'name')
      .sort({ createdAt: 1 })
      .lean();

    res.status(200).json({
      messages,
      chatInfo: {
        bookingId: ctx.booking._id,
        bookingStatus: ctx.booking.status,
        ride: {
          id: ctx.booking.ride._id,
          from: ctx.booking.ride.from,
          to: ctx.booking.ride.to,
          date: ctx.booking.ride.date,
          time: ctx.booking.ride.time,
        },
        otherParticipant: ctx.otherParticipant,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error loading chat messages', error: error.message });
  }
};

// POST /api/messages/:bookingId
// Sends a new message in a booking chat
const sendMessage = async (req, res) => {
  try {
    const ctx = await loadAuthorizedChatContext(req.params.bookingId, req.user._id);
    if (ctx.errorStatus) {
      return res.status(ctx.errorStatus).json({ message: ctx.errorMessage });
    }

    if (String(req.user._id) === String(ctx.otherParticipant.id)) {
      return res.status(400).json({ message: 'You cannot send messages to yourself' });
    }

    const rawText = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (!rawText) {
      return res.status(400).json({ message: 'Message cannot be empty' });
    }
    if (rawText.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        message: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters`,
      });
    }

    const created = await Message.create({
      booking: ctx.booking._id,
      sender: req.user._id,
      receiver: ctx.otherParticipant.id,
      message: rawText,
      isRead: false,
    });

    const populated = await Message.findById(created._id).populate('sender', 'name').lean();
    res.status(201).json({ message: populated });
  } catch (error) {
    res.status(500).json({ message: 'Server error sending message', error: error.message });
  }
};

// PATCH /api/messages/:bookingId/read
// Marks all unread messages received by the logged-in user in this booking as read
const markMessagesAsRead = async (req, res) => {
  try {
    const ctx = await loadAuthorizedChatContext(req.params.bookingId, req.user._id);
    if (ctx.errorStatus) {
      return res.status(ctx.errorStatus).json({ message: ctx.errorMessage });
    }

    const result = await Message.updateMany(
      { booking: ctx.booking._id, receiver: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );

    res.status(200).json({ modifiedCount: result.modifiedCount });
  } catch (error) {
    res.status(500).json({ message: 'Server error marking messages as read', error: error.message });
  }
};

module.exports = {
  getUnreadCount,
  getBookingMessages,
  sendMessage,
  markMessagesAsRead,
};
