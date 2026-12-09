const Booking = require('../models/Booking');
const Ride = require('../models/Ride');

// POST /api/bookings
// Creates a seat booking request on a ride
const createBooking = async (req, res) => {
  try {
    const rideId = req.body.rideId || req.body.ride;
    const seats = Number(req.body.seats);

    if (!rideId || !seats || seats < 1) {
      return res.status(400).json({ message: 'Please provide a valid ride and seat count' });
    }

    const ride = await Ride.findById(rideId);
    if (!ride) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Rule: A driver cannot book their own ride
    if (ride.driver.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot book your own ride' });
    }

    // Rule: Requested seats cannot exceed available seats
    if (ride.status === 'full' || seats > ride.availableSeats) {
      return res.status(400).json({ message: 'Not enough seats available on this ride' });
    }

    const booking = await Booking.create({
      ride: ride._id,
      rider: req.user._id,
      seats,
      status: 'pending',
    });

    res.status(201).json(booking);
  } catch (error) {
    res.status(500).json({ message: 'Server error creating booking', error: error.message });
  }
};

// GET /api/bookings/mine
// Lists all bookings made by the logged-in rider
const getMyBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ rider: req.user._id })
      .populate({
        path: 'ride',
        populate: { path: 'driver', select: 'name email phone usn' },
      })
      .sort({ createdAt: -1 });

    res.status(200).json(bookings);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching your bookings', error: error.message });
  }
};

// GET /api/bookings/ride/:rideId
// Lists all booking requests for a specific ride (only the ride's driver can view)
const getRideBookings = async (req, res) => {
  try {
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
// Driver accepts a pending booking and reduces availableSeats
const acceptBooking = async (req, res) => {
  try {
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

    if (booking.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending bookings can be accepted' });
    }

    if (booking.seats > ride.availableSeats) {
      return res.status(400).json({ message: 'Not enough available seats left' });
    }

    // Accept the booking and update seat count on the ride
    booking.status = 'accepted';
    await booking.save();

    ride.availableSeats -= booking.seats;
    if (ride.availableSeats === 0) {
      ride.status = 'full';
    }
    await ride.save();

    res.status(200).json({ booking, ride });
  } catch (error) {
    res.status(500).json({ message: 'Server error accepting booking', error: error.message });
  }
};

// PATCH /api/bookings/:id/reject
// Driver rejects a pending booking
const rejectBooking = async (req, res) => {
  try {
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

    if (booking.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending bookings can be rejected' });
    }

    booking.status = 'rejected';
    await booking.save();

    res.status(200).json({ booking });
  } catch (error) {
    res.status(500).json({ message: 'Server error rejecting booking', error: error.message });
  }
};

// PATCH /api/bookings/:id/cancel
// Rider cancels their own booking; if it was accepted, give the seats back to the ride
const cancelBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    // Only the rider who created the booking can cancel it
    if (booking.rider.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only cancel your own booking' });
    }

    if (booking.status === 'rejected' || booking.status === 'cancelled') {
      return res.status(400).json({ message: `Cannot cancel a ${booking.status} booking` });
    }

    const wasAccepted = booking.status === 'accepted';
    booking.status = 'cancelled';
    await booking.save();

    // Rule: Cancelling an accepted booking gives the seats back and re-opens the ride
    if (wasAccepted) {
      const ride = await Ride.findById(booking.ride);
      if (ride) {
        ride.availableSeats += booking.seats;
        if (ride.availableSeats > 0) {
          ride.status = 'open';
        }
        await ride.save();
      }
    }

    res.status(200).json({ booking });
  } catch (error) {
    res.status(500).json({ message: 'Server error cancelling booking', error: error.message });
  }
};

module.exports = {
  createBooking,
  getMyBookings,
  getRideBookings,
  acceptBooking,
  rejectBooking,
  cancelBooking,
};
