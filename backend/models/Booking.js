const mongoose = require('mongoose');

// Schema for a seat request made by a student rider
const bookingSchema = new mongoose.Schema(
  {
    ride: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: true,
    },
    rider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    seats: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'cancelled'],
      default: 'pending',
    },
    // Durable operation-state fields for crash/failure recovery without multi-document transactions
    pendingOperation: {
      type: String,
      enum: ['none', 'accepting', 'cancelling'],
      default: 'none',
    },
    activeAttemptId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    operationStartedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent a rider from having more than one active (pending or accepted) booking per ride
bookingSchema.index(
  { ride: 1, rider: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'accepted'] } },
  }
);

module.exports = mongoose.model('Booking', bookingSchema);
