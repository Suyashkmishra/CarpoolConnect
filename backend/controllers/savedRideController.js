const mongoose = require('mongoose');
const SavedRide = require('../models/SavedRide');
const Ride = require('../models/Ride');

const getTodayDateString = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Matches the project's public bookable ride eligibility rules
const isRideBookablyAvailable = (ride, todayStr) => {
  if (!ride) return false;
  if (ride.status !== 'open') return false;
  if (typeof ride.availableSeats !== 'number' || ride.availableSeats < 1) return false;
  const journeyStatus = ride.journeyStatus || 'upcoming';
  if (journeyStatus !== 'upcoming') return false;
  if (!ride.date || ride.date < todayStr) return false;
  return true;
};

// GET /api/saved-rides
// Returns active available rides saved by the logged-in user (filtering out completed/cancelled/past/full rides)
const getSavedRides = async (req, res) => {
  try {
    const todayStr = getTodayDateString();
    const entries = await SavedRide.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate({
        path: 'ride',
        select: '-locationTracking',
        populate: { path: 'driver', select: 'name email phone usn' },
      })
      .lean();

    const savedRides = [];
    const savedIds = [];
    let hiddenUnavailableCount = 0;

    for (const entry of entries) {
      if (isRideBookablyAvailable(entry.ride, todayStr)) {
        savedRides.push(entry.ride);
        savedIds.push(String(entry.ride._id));
      } else {
        hiddenUnavailableCount += 1;
      }
    }

    res.status(200).json({
      savedRides,
      savedIds,
      hiddenUnavailableCount,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error loading saved rides', error: error.message });
  }
};

// GET /api/saved-rides/ids
// Lightweight endpoint returning active saved ride IDs for the logged-in user
const getSavedRideIds = async (req, res) => {
  try {
    const todayStr = getTodayDateString();
    const entries = await SavedRide.find({ user: req.user._id })
      .populate({
        path: 'ride',
        select: 'status availableSeats journeyStatus date',
      })
      .lean();

    const savedIds = entries
      .filter((entry) => isRideBookablyAvailable(entry.ride, todayStr))
      .map((entry) => String(entry.ride._id));

    res.status(200).json({ savedIds });
  } catch (error) {
    res.status(500).json({ message: 'Server error loading saved ride IDs', error: error.message });
  }
};

// POST /api/saved-rides/:rideId
// Saves an available ride for the logged-in user without creating or altering any booking
const saveRide = async (req, res) => {
  try {
    const rideId = req.params.rideId || req.body?.rideId;
    if (!mongoose.isValidObjectId(rideId)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const ride = await Ride.findById(rideId)
      .select('-locationTracking')
      .populate('driver', 'name email phone usn')
      .lean();

    if (!ride || ride.status === 'deleting') {
      return res.status(404).json({ message: 'Ride not found' });
    }

    const todayStr = getTodayDateString();
    if (!isRideBookablyAvailable(ride, todayStr)) {
      return res.status(400).json({ message: 'This ride is no longer available to save' });
    }

    const existing = await SavedRide.findOne({
      user: req.user._id,
      ride: ride._id,
    }).lean();

    if (existing) {
      return res.status(400).json({ message: 'Ride is already saved' });
    }

    try {
      await SavedRide.create({
        user: req.user._id,
        ride: ride._id,
      });
    } catch (createErr) {
      if (createErr.code === 11000) {
        return res.status(400).json({ message: 'Ride is already saved' });
      }
      throw createErr;
    }

    res.status(201).json({
      message: 'Ride saved to your favourites',
      ride,
      rideId: String(ride._id),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error saving ride', error: error.message });
  }
};

// DELETE /api/saved-rides/:rideId
// Removes a ride from the logged-in user's saved rides
const unsaveRide = async (req, res) => {
  try {
    const { rideId } = req.params;
    if (!mongoose.isValidObjectId(rideId)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const deleted = await SavedRide.findOneAndDelete({
      user: req.user._id,
      ride: rideId,
    });

    if (!deleted) {
      return res.status(404).json({ message: 'Saved ride not found' });
    }

    res.status(200).json({
      message: 'Ride removed from saved rides',
      rideId: String(rideId),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error removing saved ride', error: error.message });
  }
};

module.exports = {
  getSavedRides,
  getSavedRideIds,
  saveRide,
  unsaveRide,
  isRideBookablyAvailable,
};
