const Ride = require('../models/Ride');
const Booking = require('../models/Booking');

// POST /api/rides
// Creates a new ride posted by the logged-in driver
const createRide = async (req, res) => {
  try {
    const { from, to, date, time, totalSeats, pricePerSeat } = req.body;

    // Make sure all required fields are provided
    if (!from || !to || !date || !time || !totalSeats || pricePerSeat === undefined || pricePerSeat === '') {
      return res.status(400).json({ message: 'Please fill in all ride details' });
    }

    const seatsCount = Number(totalSeats);
    const seatPrice = Number(pricePerSeat);

    if (seatsCount < 1) {
      return res.status(400).json({ message: 'Total seats must be at least 1' });
    }
    if (seatPrice < 0) {
      return res.status(400).json({ message: 'Price per seat cannot be negative' });
    }

    // Initially, availableSeats equals totalSeats and status is "open"
    const ride = await Ride.create({
      driver: req.user._id,
      from,
      to,
      date,
      time,
      totalSeats: seatsCount,
      availableSeats: seatsCount,
      pricePerSeat: seatPrice,
      status: 'open',
    });

    res.status(201).json(ride);
  } catch (error) {
    res.status(500).json({ message: 'Server error creating ride', error: error.message });
  }
};

// GET /api/rides
// Lists rides with optional query filters: ?from=...&to=...&date=...
const getRides = async (req, res) => {
  try {
    const { from, to, date } = req.query;
    const filter = {};

    // Case-insensitive partial match for "from" and "to"
    if (from) {
      filter.from = { $regex: from, $options: 'i' };
    }
    if (to) {
      filter.to = { $regex: to, $options: 'i' };
    }
    if (date) {
      filter.date = date;
    }

    const rides = await Ride.find(filter)
      .populate('driver', 'name email phone usn')
      .sort({ createdAt: -1 });

    res.status(200).json(rides);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching rides', error: error.message });
  }
};

// GET /api/rides/mine
// Lists all rides posted by the logged-in driver
const getMyRides = async (req, res) => {
  try {
    const rides = await Ride.find({ driver: req.user._id }).sort({ createdAt: -1 });
    res.status(200).json(rides);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching your rides', error: error.message });
  }
};

// GET /api/rides/:id
// Gets details of a single ride along with driver info
const getRideById = async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.id).populate('driver', 'name email phone usn');

    if (!ride) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    res.status(200).json(ride);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching ride details', error: error.message });
  }
};

// DELETE /api/rides/:id
// Deletes a ride (only allowed for the driver who created it)
const deleteRide = async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.id);

    if (!ride) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Check that the logged-in user is the driver of this ride
    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the driver can delete this ride' });
    }

    // Remove bookings tied to this ride, then delete the ride itself
    await Booking.deleteMany({ ride: ride._id });
    await ride.deleteOne();

    res.status(200).json({ message: 'Ride deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error deleting ride', error: error.message });
  }
};

module.exports = {
  createRide,
  getRides,
  getMyRides,
  getRideById,
  deleteRide,
};
