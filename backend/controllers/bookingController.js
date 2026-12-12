const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const Notification = require('../models/Notification');
const { createNotificationSafe } = require('./notificationController');
const { sanitizeRideTrackingForViewer } = require('../utils/journeyMonitor');

const DEFAULT_STALE_MS = 10000;
const SOS_COOLDOWN_MS = Number(process.env.SOS_COOLDOWN_MS) || 2 * 60 * 1000; // 2 minutes

const getTodayDateString = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Atomically restore seats for a specific attemptId (never restores twice, never exceeds totalSeats, never reopens deleting rides)
const restoreSeatsOnRide = async (rideId, attemptId, seats) => {
  if (!attemptId) return null;

  return Ride.findOneAndUpdate(
    {
      _id: rideId,
      status: { $ne: 'deleting' },
      reservedAttempts: attemptId,
      restoredAttempts: { $ne: attemptId },
    },
    [
      {
        $set: {
          availableSeats: {
            $min: ['$totalSeats', { $add: ['$availableSeats', seats] }],
          },
          restoredAttempts: {
            $setUnion: ['$restoredAttempts', [attemptId]],
          },
        },
      },
      {
        $set: {
          status: {
            $cond: [
              { $and: [{ $eq: ['$status', 'full'] }, { $gt: ['$availableSeats', 0] }] },
              'open',
              '$status',
            ],
          },
        },
      },
    ],
    { new: true, updatePipeline: true }
  );
};

// Reconcile any interrupted accept/cancel operations using durable Booking & Ride state
const reconcileStaleBookingOperations = async ({ rideId = null, staleMs = DEFAULT_STALE_MS } = {}) => {
  const cutoff = new Date(Date.now() - staleMs);
  const query = {
    pendingOperation: { $in: ['accepting', 'cancelling'] },
    $or: [{ operationStartedAt: { $lte: cutoff } }, { operationStartedAt: null }],
  };
  if (rideId) {
    query.ride = rideId;
  }

  const stuckBookings = await Booking.find(query);
  let reconciledCount = 0;

  for (const b of stuckBookings) {
    if (b.pendingOperation === 'accepting') {
      if (b.status === 'pending') {
        if (b.activeAttemptId) {
          await restoreSeatsOnRide(b.ride, b.activeAttemptId, b.seats);
        }
        await Booking.updateOne(
          {
            _id: b._id,
            status: 'pending',
            pendingOperation: 'accepting',
            activeAttemptId: b.activeAttemptId,
          },
          {
            $set: {
              pendingOperation: 'none',
              activeAttemptId: null,
              operationStartedAt: null,
            },
          }
        );
        reconciledCount++;
      } else if (b.status === 'cancelled') {
        if (b.activeAttemptId) {
          await restoreSeatsOnRide(b.ride, b.activeAttemptId, b.seats);
        }
        await Booking.updateOne(
          { _id: b._id, status: 'cancelled', pendingOperation: 'accepting' },
          { $set: { pendingOperation: 'none', operationStartedAt: null } }
        );
        reconciledCount++;
      } else {
        await Booking.updateOne(
          { _id: b._id, pendingOperation: 'accepting' },
          { $set: { pendingOperation: 'none', operationStartedAt: null } }
        );
        reconciledCount++;
      }
    } else if (b.pendingOperation === 'cancelling') {
      if (b.activeAttemptId) {
        await restoreSeatsOnRide(b.ride, b.activeAttemptId, b.seats);
      }
      await Booking.updateOne(
        { _id: b._id, status: 'cancelled', pendingOperation: 'cancelling' },
        { $set: { pendingOperation: 'none', operationStartedAt: null } }
      );
      reconciledCount++;
    }
  }

  // Ensure any ride with 0 seats still marked open is marked full
  const rideFilter = { status: 'open', availableSeats: 0 };
  if (rideId) {
    rideFilter._id = rideId;
  }
  await Ride.updateMany(rideFilter, { $set: { status: 'full' } });

  return reconciledCount;
};

// POST /api/bookings
// Creates a seat booking request on a ride and verifies the ride was not concurrently deleted
const createBooking = async (req, res) => {
  try {
    const rideId = req.body.rideId || req.body.ride;
    const seats = Number(req.body.seats);

    if (!rideId || !mongoose.isValidObjectId(rideId)) {
      return res.status(400).json({ message: 'Please provide a valid ride ID' });
    }

    if (!Number.isInteger(seats) || seats < 1) {
      return res.status(400).json({ message: 'Seats must be a whole number of at least 1' });
    }

    const ride = await Ride.findById(rideId);
    if (!ride) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Rule: A driver cannot book their own ride
    if (ride.driver.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot book your own ride' });
    }

    if (ride.status === 'deleting') {
      return res.status(400).json({ message: 'This ride is no longer available' });
    }

    const journeyStatus = ride.journeyStatus || 'upcoming';
    if (journeyStatus === 'completed') {
      return res.status(400).json({
        message: 'Cannot book a ride that has already been completed',
      });
    }
    if (journeyStatus === 'started' || journeyStatus === 'in_progress') {
      return res.status(400).json({
        message: 'Cannot book a ride whose journey has already started',
      });
    }

    const todayStr = getTodayDateString();
    if (ride.date < todayStr) {
      return res.status(400).json({
        message: 'Cannot book a ride scheduled in the past',
      });
    }

    // Rule: Prevent duplicate active (pending or accepted) bookings by the same rider for this ride
    const existingActiveBooking = await Booking.findOne({
      ride: ride._id,
      rider: req.user._id,
      status: { $in: ['pending', 'accepted'] },
    });
    if (existingActiveBooking) {
      return res.status(400).json({
        message: 'You already have an active booking request for this ride',
      });
    }

    // Rule: Requested seats cannot exceed available seats
    if (ride.status !== 'open' || seats > ride.availableSeats) {
      return res.status(400).json({ message: 'Not enough seats available on this ride' });
    }

    // Create the pending booking first so any subsequent deleteRide updateMany will see it
    const booking = await Booking.create({
      ride: ride._id,
      rider: req.user._id,
      seats,
      status: 'pending',
    });

    // Re-verify AFTER insert that the ride still exists, is open, upcoming, non-past, and has seats
    let verifiedRide = null;
    try {
      verifiedRide = await Ride.findOne({
        _id: ride._id,
        status: 'open',
        availableSeats: { $gte: seats },
        date: { $gte: todayStr },
        $or: [{ journeyStatus: 'upcoming' }, { journeyStatus: { $exists: false } }],
      });
    } catch (verifyError) {
      // Compensate if verification fails unexpectedly
      await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'pending' },
        { $set: { status: 'cancelled', pendingOperation: 'none', activeAttemptId: null, operationStartedAt: null } }
      );
      throw verifyError;
    }

    if (!verifiedRide) {
      await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'pending' },
        { $set: { status: 'cancelled', pendingOperation: 'none', activeAttemptId: null, operationStartedAt: null } }
      );
      return res.status(400).json({
        message: 'This ride is no longer available for booking',
      });
    }

    // Notify the driver of the new seat request
    await createNotificationSafe({
      recipient: ride.driver,
      title: 'New Seat Request',
      message: `${req.user.name} requested ${seats} seat(s) for ${ride.from} → ${ride.to} (${ride.date}).`,
      type: 'booking_requested',
      booking: booking._id,
      ride: ride._id,
    });

    res.status(201).json(booking);
  } catch (error) {
    // Handle race condition caught by MongoDB partial unique index
    if (error.code === 11000) {
      return res.status(400).json({
        message: 'You already have an active booking request for this ride',
      });
    }
    res.status(500).json({ message: 'Server error creating booking', error: error.message });
  }
};

// GET /api/bookings/mine
// Lists all bookings made by the logged-in rider (live driver coordinates shared ONLY for accepted active rides)
const getMyBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ rider: req.user._id })
      .populate({
        path: 'ride',
        populate: { path: 'driver', select: 'name email phone usn' },
      })
      .sort({ createdAt: -1 })
      .lean();

    const sanitizedBookings = bookings.map((b) => {
      if (!b.ride) return b;
      return {
        ...b,
        ride: sanitizeRideTrackingForViewer(b.ride, {
          canViewLiveLocation: b.status === 'accepted',
        }),
      };
    });

    res.status(200).json(sanitizedBookings);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching your bookings', error: error.message });
  }
};

// GET /api/bookings/ride/:rideId
// Lists all booking requests for a specific ride (only the ride's driver can view)
const getRideBookings = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.rideId)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const ride = await Ride.findById(req.params.rideId);
    if (!ride) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Only the driver of the ride can inspect its booking requests
    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the driver can view requests for this ride' });
    }

    const bookings = await Booking.find({ ride: ride._id })
      .populate('rider', 'name email phone usn')
      .sort({ createdAt: -1 });

    res.status(200).json(bookings);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching ride bookings', error: error.message });
  }
};

// PATCH /api/bookings/:id/accept
// Driver accepts a pending booking with durable attempt tracking and atomic compensation
const acceptBooking = async (req, res) => {
  let claimedBookingId = null;
  let attemptId = null;
  let rideIdForRecovery = null;
  let seatsForRecovery = 0;
  let seatsReserved = false;

  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid booking ID' });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    const ride = await Ride.findById(booking.ride);
    if (!ride) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Rule: Only the driver can accept requests
    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the driver can accept this booking' });
    }

    // Reconcile any stale interrupted operations on this ride before accepting
    await reconcileStaleBookingOperations({ rideId: ride._id });

    const freshBooking = await Booking.findById(booking._id);
    if (!freshBooking || freshBooking.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending bookings can be accepted' });
    }

    const freshRide = await Ride.findById(ride._id);
    if (!freshRide || freshRide.status !== 'open') {
      return res.status(400).json({ message: 'This ride is no longer open for bookings' });
    }
    if ((freshRide.journeyStatus || 'upcoming') === 'completed') {
      return res.status(400).json({ message: 'Cannot accept bookings for a completed ride' });
    }

    // Step 1: Durably claim the booking for this accept attempt
    attemptId = new mongoose.Types.ObjectId();
    const claimedBooking = await Booking.findOneAndUpdate(
      {
        _id: freshBooking._id,
        ride: freshRide._id,
        status: 'pending',
        pendingOperation: 'none',
      },
      {
        $set: {
          pendingOperation: 'accepting',
          activeAttemptId: attemptId,
          operationStartedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!claimedBooking) {
      return res.status(400).json({ message: 'Booking is no longer pending' });
    }

    claimedBookingId = claimedBooking._id;
    rideIdForRecovery = freshRide._id;
    seatsForRecovery = claimedBooking.seats;

    // Step 2: Atomically reserve seats on the Ride document using conditional $inc + attemptId
    const reservedRide = await Ride.findOneAndUpdate(
      {
        _id: freshRide._id,
        status: 'open',
        journeyStatus: { $ne: 'completed' },
        availableSeats: { $gte: claimedBooking.seats },
        reservedAttempts: { $ne: attemptId },
      },
      {
        $inc: { availableSeats: -claimedBooking.seats },
        $addToSet: { reservedAttempts: attemptId },
      },
      { new: true }
    );

    if (!reservedRide) {
      await Booking.updateOne(
        {
          _id: claimedBookingId,
          status: 'pending',
          pendingOperation: 'accepting',
          activeAttemptId: attemptId,
        },
        {
          $set: {
            pendingOperation: 'none',
            activeAttemptId: null,
            operationStartedAt: null,
          },
        }
      );
      return res.status(400).json({ message: 'Not enough available seats left' });
    }

    seatsReserved = true;

    // Step 3: Atomically transition Booking from pending+accepting -> accepted+none
    const acceptedBooking = await Booking.findOneAndUpdate(
      {
        _id: claimedBookingId,
        ride: freshRide._id,
        status: 'pending',
        pendingOperation: 'accepting',
        activeAttemptId: attemptId,
      },
      {
        $set: {
          status: 'accepted',
          pendingOperation: 'none',
          operationStartedAt: null,
        },
      },
      { new: true }
    );

    // Step 4: Compensate if another concurrent operation changed the booking status
    if (!acceptedBooking) {
      await restoreSeatsOnRide(rideIdForRecovery, attemptId, seatsForRecovery);
      await Booking.updateOne(
        {
          _id: claimedBookingId,
          status: 'pending',
          pendingOperation: 'accepting',
          activeAttemptId: attemptId,
        },
        {
          $set: {
            pendingOperation: 'none',
            activeAttemptId: null,
            operationStartedAt: null,
          },
        }
      );
      return res.status(400).json({ message: 'Booking is no longer pending' });
    }

    // Step 5: Mark the ride as full if availableSeats reached 0
    let finalRide = reservedRide;
    if (reservedRide.availableSeats === 0) {
      const fullRide = await Ride.findOneAndUpdate(
        { _id: freshRide._id, status: 'open', availableSeats: 0 },
        { $set: { status: 'full' } },
        { new: true }
      );
      if (fullRide) {
        finalRide = fullRide;
      }
    }

    // Notify the passenger that their booking was accepted
    await createNotificationSafe({
      recipient: acceptedBooking.rider,
      title: 'Booking Accepted',
      message: `Your request for ${acceptedBooking.seats} seat(s) on ${freshRide.from} → ${freshRide.to} (${freshRide.date}) was accepted by ${req.user.name}.`,
      type: 'booking_accepted',
      booking: acceptedBooking._id,
      ride: freshRide._id,
    });

    res.status(200).json({ booking: acceptedBooking, ride: finalRide });
  } catch (error) {
    // Compensate cleanly if an unexpected error happened after claiming/reserving seats
    if (seatsReserved && rideIdForRecovery && attemptId) {
      try {
        await restoreSeatsOnRide(rideIdForRecovery, attemptId, seatsForRecovery);
        if (claimedBookingId) {
          await Booking.updateOne(
            {
              _id: claimedBookingId,
              status: 'pending',
              pendingOperation: 'accepting',
              activeAttemptId: attemptId,
            },
            {
              $set: {
                pendingOperation: 'none',
                activeAttemptId: null,
                operationStartedAt: null,
              },
            }
          );
        }
      } catch {
        // Durable state remains in MongoDB for reconcileStaleBookingOperations to recover
      }
    } else if (claimedBookingId && attemptId) {
      try {
        await Booking.updateOne(
          {
            _id: claimedBookingId,
            status: 'pending',
            pendingOperation: 'accepting',
            activeAttemptId: attemptId,
          },
          {
            $set: {
              pendingOperation: 'none',
              activeAttemptId: null,
              operationStartedAt: null,
            },
          }
        );
      } catch {
        // Durable state remains recoverable via reconcileStaleBookingOperations
      }
    }
    res.status(500).json({ message: 'Server error accepting booking', error: error.message });
  }
};

// PATCH /api/bookings/:id/reject
// Driver rejects a pending booking atomically
const rejectBooking = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid booking ID' });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    const ride = await Ride.findById(booking.ride);
    if (!ride) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Rule: Only the driver can reject requests
    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the driver can reject this booking' });
    }

    const rejectedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        ride: ride._id,
        status: 'pending',
        pendingOperation: 'none',
      },
      {
        $set: { status: 'rejected' },
      },
      { new: true }
    );

    if (!rejectedBooking) {
      return res.status(400).json({ message: 'Only pending bookings can be rejected' });
    }

    // Notify the passenger that their booking was rejected
    await createNotificationSafe({
      recipient: rejectedBooking.rider,
      title: 'Booking Rejected',
      message: `Your request for ${rejectedBooking.seats} seat(s) on ${ride.from} → ${ride.to} (${ride.date}) was rejected by ${req.user.name}.`,
      type: 'booking_rejected',
      booking: rejectedBooking._id,
      ride: ride._id,
    });

    res.status(200).json({ booking: rejectedBooking });
  } catch (error) {
    res.status(500).json({ message: 'Server error rejecting booking', error: error.message });
  }
};

// PATCH /api/bookings/:id/cancel
// Rider cancels their own booking atomically; durably tracks seat restoration if it was accepted
const cancelBooking = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid booking ID' });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    // Only the rider who created the booking can cancel it
    if (booking.rider.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only cancel your own booking' });
    }

    const associatedRide = await Ride.findById(booking.ride).select('journeyStatus').lean();
    if (associatedRide && associatedRide.journeyStatus === 'completed') {
      return res.status(400).json({
        message: 'Cannot cancel a booking for a ride that has already been completed',
      });
    }

    // Atomically transition pending/accepted -> cancelled + mark pendingOperation='cancelling'
    const previousBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        rider: req.user._id,
        status: { $in: ['pending', 'accepted'] },
      },
      {
        $set: {
          status: 'cancelled',
          pendingOperation: 'cancelling',
          operationStartedAt: new Date(),
        },
      },
      { new: false }
    );

    if (!previousBooking) {
      return res.status(400).json({ message: `Cannot cancel a ${booking.status} booking` });
    }

    // Restore seats if this booking had an activeAttemptId (either already accepted or mid-accept)
    if (previousBooking.activeAttemptId) {
      await restoreSeatsOnRide(
        previousBooking.ride,
        previousBooking.activeAttemptId,
        previousBooking.seats
      );
    }

    // Clear the cancelling flag once seat restoration completes (or was not needed)
    const updatedBooking = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'cancelled', pendingOperation: 'cancelling' },
      { $set: { pendingOperation: 'none', operationStartedAt: null } },
      { new: true }
    );

    res.status(200).json({ booking: updatedBooking || (await Booking.findById(booking._id)) });
  } catch (error) {
    // Notice: if restoreSeatsOnRide threw an error, booking stays status:'cancelled', pendingOperation:'cancelling'
    // so reconcileStaleBookingOperations can idempotently finish restoring seats
    res.status(500).json({ message: 'Server error cancelling booking', error: error.message });
  }
};

// POST /api/bookings/:id/sos
// Allows a passenger on an active started/in_progress ride to send an emergency alert to their driver
const sendEmergencySos = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid booking ID' });
    }

    const booking = await Booking.findById(req.params.id).populate('ride');
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    // Only the passenger who owns this booking can trigger SOS
    if (booking.rider.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the passenger of this booking can send an SOS alert' });
    }

    if (booking.status !== 'accepted') {
      return res.status(400).json({ message: 'Emergency SOS is only available for accepted bookings' });
    }

    const ride = booking.ride;
    if (!ride || ride.status === 'deleting') {
      return res.status(404).json({ message: 'Associated ride not found' });
    }

    const journeyStatus = ride.journeyStatus || 'upcoming';
    if (journeyStatus !== 'started' && journeyStatus !== 'in_progress') {
      return res.status(400).json({
        message: 'Emergency SOS is only available while the ride is started or in progress',
      });
    }

    // Enforce cooldown to prevent repeated accidental notification spam
    const existingSos = await Notification.findOne({
      recipient: ride.driver,
      type: 'emergency_sos',
      booking: booking._id,
    });

    if (existingSos && Date.now() - new Date(existingSos.updatedAt).getTime() < SOS_COOLDOWN_MS) {
      return res.status(429).json({
        message:
          'An emergency alert was already sent to the driver recently. Please wait before sending again, or call 112 immediately for urgent help.',
      });
    }

    await Notification.findOneAndUpdate(
      {
        recipient: ride.driver,
        type: 'emergency_sos',
        booking: booking._id,
      },
      {
        $set: {
          title: 'Emergency SOS Alert',
          message: `Passenger ${req.user.name} requested emergency assistance on ${ride.from} → ${ride.to} (${ride.date} ${ride.time}).`,
          ride: ride._id,
          isRead: false,
        },
      },
      { upsert: true, new: true }
    );

    res.status(200).json({
      message:
        'Driver notified in-app. Reminder: this does not contact emergency services—call 112 if you need immediate help.',
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error sending emergency alert', error: error.message });
  }
};

module.exports = {
  createBooking,
  getMyBookings,
  getRideBookings,
  acceptBooking,
  rejectBooking,
  cancelBooking,
  sendEmergencySos,
  restoreSeatsOnRide,
  reconcileStaleBookingOperations,
};
