const mongoose = require('mongoose');

// Audit log recording administrative moderation actions
const moderationLogSchema = new mongoose.Schema(
  {
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      enum: [
        'suspend_user',
        'reactivate_user',
        'remove_ride',
        'review_report',
        'resolve_report',
        'dismiss_report',
      ],
      required: true,
    },
    targetType: {
      type: String,
      enum: ['user', 'ride', 'report'],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    targetSummary: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('ModerationLog', moderationLogSchema);
