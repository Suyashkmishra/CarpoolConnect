const mongoose = require('mongoose');

// Stores rides bookmarked/saved by a student for quick access
const savedRideSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    ride: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate saves for the same user and ride at the database level
savedRideSchema.index({ user: 1, ride: 1 }, { unique: true });
savedRideSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('SavedRide', savedRideSchema);
