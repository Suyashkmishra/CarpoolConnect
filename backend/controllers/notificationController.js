const mongoose = require('mongoose');
const Notification = require('../models/Notification');

// Safely create a notification without duplicates and without failing the parent action
const createNotificationSafe = async ({
  recipient,
  title,
  message,
  type,
  booking = null,
  ride = null,
  report = null,
}) => {
  try {
    if (report) {
      const res = await Notification.updateOne(
        { recipient, type, report },
        {
          $setOnInsert: {
            recipient,
            title,
            message,
            type,
            booking,
            ride,
            report,
            isRead: false,
          },
        },
        { upsert: true }
      );
      return res.upsertedCount > 0;
    }

    if (booking) {
      const res = await Notification.updateOne(
        { recipient, type, booking },
        {
          $setOnInsert: {
            recipient,
            title,
            message,
            type,
            booking,
            ride,
            report: null,
            isRead: false,
          },
        },
        { upsert: true }
      );
      return res.upsertedCount > 0;
    }

    if (type === 'ride_reminder' && ride) {
      const res = await Notification.updateOne(
        { recipient, type: 'ride_reminder', booking: null, ride },
        {
          $setOnInsert: {
            recipient,
            title,
            message,
            type: 'ride_reminder',
            booking: null,
            ride,
            report: null,
            isRead: false,
          },
        },
        { upsert: true }
      );
      return res.upsertedCount > 0;
    }

    await Notification.create({
      recipient,
      title,
      message,
      type,
      booking: null,
      ride,
      report: null,
      isRead: false,
    });
    return true;
  } catch (error) {
    // Handle race duplicate key (E11000) cleanly without failing parent workflows
    if (error && error.code === 11000) {
      return false;
    }
    console.error('Notification creation failed:', error.message);
    return false;
  }
};

// GET /api/notifications
// Fetches the logged-in user's notifications and unread count
const getMyNotifications = async (req, res) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipient: req.user._id }).sort({ createdAt: -1 }).limit(50),
      Notification.countDocuments({ recipient: req.user._id, isRead: false }),
    ]);

    res.status(200).json({ notifications, unreadCount });
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching notifications', error: error.message });
  }
};

// PATCH /api/notifications/:id/read
// Marks a single notification as read (only if it belongs to the logged-in user)
const markNotificationAsRead = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid notification ID' });
    }

    const notification = await Notification.findById(req.params.id);
    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    if (notification.recipient.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only mark your own notifications as read' });
    }

    if (!notification.isRead) {
      notification.isRead = true;
      await notification.save();
    }

    res.status(200).json({ notification });
  } catch (error) {
    res.status(500).json({ message: 'Server error updating notification', error: error.message });
  }
};

// PATCH /api/notifications/read-all
// Marks all unread notifications for the logged-in user as read
const markAllNotificationsAsRead = async (req, res) => {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );

    res.status(200).json({
      message: 'All notifications marked as read',
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error marking all notifications as read', error: error.message });
  }
};

module.exports = {
  createNotificationSafe,
  getMyNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
};
