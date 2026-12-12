const mongoose = require('mongoose');

const REPORT_CATEGORIES = [
  'safety_concern',
  'reckless_driving',
  'harassment',
  'suspicious_behaviour',
  'no_show',
  'overcharging',
  'misleading_ride',
  'other',
];

const SAFETY_CATEGORIES = [
  'safety_concern',
  'reckless_driving',
  'harassment',
  'suspicious_behaviour',
];

// Schema for student moderation & safety reports against a ride or user
const reportSchema = new mongoose.Schema(
  {
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    targetType: {
      type: String,
      enum: ['ride', 'user'],
      required: true,
    },
    targetRide: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      default: null,
    },
    targetUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    relatedBooking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    category: {
      type: String,
      enum: REPORT_CATEGORIES,
      required: true,
    },
    isSafetyIncident: {
      type: Boolean,
      default: false,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 1000,
    },
    evidenceReference: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    status: {
      type: String,
      enum: ['pending', 'under_review', 'resolved', 'dismissed'],
      default: 'pending',
      index: true,
    },
    adminAction: {
      type: String,
      enum: ['none', 'warning_issued', 'ride_removed', 'user_suspended', 'no_action_needed'],
      default: 'none',
    },
    adminNote: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate open reports from the same student for the same ride or user
reportSchema.index(
  { reporter: 1, targetRide: 1 },
  {
    unique: true,
    partialFilterExpression: {
      targetType: 'ride',
      status: { $in: ['pending', 'under_review'] },
    },
  }
);

reportSchema.index(
  { reporter: 1, targetUser: 1 },
  {
    unique: true,
    partialFilterExpression: {
      targetType: 'user',
      status: { $in: ['pending', 'under_review'] },
    },
  }
);

module.exports = mongoose.model('Report', reportSchema);
module.exports.REPORT_CATEGORIES = REPORT_CATEGORIES;
module.exports.SAFETY_CATEGORIES = SAFETY_CATEGORIES;
