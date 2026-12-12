const mongoose = require('mongoose');

// Schema for a ride posted by a student driver
const rideSchema = new mongoose.Schema(
  {
    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    from: {
      type: String,
      required: true,
      trim: true,
    },
    to: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
    },
    time: {
      type: String,
      required: true,
      trim: true,
    },
    totalSeats: {
      type: Number,
      required: true,
      min: 1,
    },
    availableSeats: {
      type: Number,
      required: true,
      min: 0,
    },
    pricePerSeat: {
      type: Number,
      required: true,
      min: 0,
    },
    distanceKm: {
      type: Number,
      default: null,
    },
    durationMinutes: {
      type: Number,
      default: null,
    },
    fromCoords: {
      type: {
        lat: { type: Number, required: true },
        lon: { type: Number, required: true },
      },
      default: null,
    },
    toCoords: {
      type: {
        lat: { type: Number, required: true },
        lon: { type: Number, required: true },
      },
      default: null,
    },
    status: {
      type: String,
      enum: ['open', 'full', 'deleting'],
      default: 'open',
    },
    journeyStatus: {
      type: String,
      enum: ['upcoming', 'started', 'in_progress', 'completed'],
      default: 'upcoming',
    },
    // Consent-based automatic location monitoring & geofence verification state
    locationTracking: {
      isSharing: { type: Boolean, default: false },
      permissionState: {
        type: String,
        enum: ['unknown', 'granted', 'denied', 'unavailable'],
        default: 'unknown',
      },
      lastLocation: {
        type: {
          lat: { type: Number, required: true },
          lon: { type: Number, required: true },
          accuracy: { type: Number, default: null },
          updatedAt: { type: Date, required: true },
        },
        default: null,
      },
      lastCandidateCoords: {
        type: {
          lat: { type: Number, required: true },
          lon: { type: Number, required: true },
          timestamp: { type: Date, required: true },
        },
        default: null,
      },
      estimatedArrivalMinutes: { type: Number, default: null },
      etaUpdatedAt: { type: Date, default: null },
      departureStreak: { type: Number, default: 0 },
      arrivalFirstSeenAt: { type: Date, default: null },
      arrivalPending: { type: Boolean, default: false },
      statusNote: { type: String, default: '' },
    },
    // Idempotency ledgers tracking per-attempt seat reservations and restorations
    reservedAttempts: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    restoredAttempts: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Ride', rideSchema);
