const mongoose = require('mongoose');

// Schema for persistent in-app notifications
const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: [
        'booking_requested',
        'booking_accepted',
        'booking_rejected',
        'emergency_sos',
        'moderation_notice',
        'journey_started',
        'journey_in_progress',
        'journey_completed',
        'ride_reminder',
        'report_submitted',
        'report_updated',
      ],
      required: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    ride: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      default: null,
    },
    report: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Report',
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate notifications for the same recipient + event type + booking
notificationSchema.index(
  { recipient: 1, type: 1, booking: 1 },
  {
    unique: true,
    partialFilterExpression: { booking: { $type: 'objectId' } },
  }
);

// Prevent duplicate driver/ride-level ride reminders even across restarts or concurrent scheduler runs
notificationSchema.index(
  { recipient: 1, type: 1, ride: 1 },
  {
    unique: true,
    partialFilterExpression: {
      type: 'ride_reminder',
      booking: null,
    },
  }
);

// Prevent duplicate report notifications (report_submitted to admins, report_updated to reporter)
notificationSchema.index(
  { recipient: 1, type: 1, report: 1 },
  {
    unique: true,
    partialFilterExpression: { report: { $type: 'objectId' } },
  }
);

module.exports = mongoose.model('Notification', notificationSchema);
