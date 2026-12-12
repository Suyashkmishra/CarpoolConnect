const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const Notification = require('../models/Notification');
const { createNotificationSafe } = require('./notificationController');
const { estimateRoute, getRouteDetails, geocodeLocation, getCachedCoords } = require('../utils/routeHelper');
const { scoreAndFilterRides } = require('../utils/matchingHelper');
const {
  CONFIG,
  isWithinMonitoringWindow,
  evaluateTelemetry,
  fetchLiveOsrmEtaMinutes,
  sanitizeRideTrackingForViewer,
} = require('../utils/journeyMonitor');

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const MAX_RECURRING_RIDES = 30;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Parse "YYYY-MM-DD" strictly into a UTC midnight Date without local timezone shift
const parseDateUTC = (dateStr) => {
  if (typeof dateStr !== 'string' || !DATE_PATTERN.test(dateStr)) {
    return null;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== dateStr) {
    return null;
  }
  return dt;
};

// Format a UTC Date as "YYYY-MM-DD"
const formatDateUTC = (dt) => dt.toISOString().slice(0, 10);

// Get today's calendar date string ("YYYY-MM-DD") in server local time
const getTodayDateString = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Generate matching "YYYY-MM-DD" strings between startDate and endDate (inclusive)
const generateRecurringDates = ({ repeatType, startDate, endDate, customDays }) => {
  const startUTC = parseDateUTC(startDate);
  const endUTC = parseDateUTC(endDate);
  if (!startUTC || !endUTC) {
    return { error: 'Please provide valid start and end dates (YYYY-MM-DD)' };
  }

  const todayStr = getTodayDateString();
  if (startDate < todayStr) {
    return { error: 'Start date cannot be in the past' };
  }
  if (endDate < startDate) {
    return { error: 'End date cannot be before start date' };
  }

  let allowedDays = null;
  if (repeatType === 'weekdays') {
    allowedDays = new Set([1, 2, 3, 4, 5]);
  } else if (repeatType === 'custom') {
    if (!Array.isArray(customDays) || customDays.length === 0) {
      return { error: 'Please select at least one weekday for custom repeat' };
    }
    const validDays = customDays
      .map(Number)
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (validDays.length === 0) {
      return { error: 'Please select valid weekdays (0-6)' };
    }
    allowedDays = new Set(validDays);
  } else if (repeatType !== 'daily') {
    return { error: 'Invalid repeat option selected' };
  }

  const dates = [];
  const cursor = new Date(startUTC.getTime());

  while (cursor.getTime() <= endUTC.getTime()) {
    const dayOfWeek = cursor.getUTCDay();
    if (!allowedDays || allowedDays.has(dayOfWeek)) {
      dates.push(formatDateUTC(cursor));
      if (dates.length > MAX_RECURRING_RIDES) {
        return {
          error: `A single recurring submission is limited to a maximum of ${MAX_RECURRING_RIDES} rides. Please choose a shorter date range.`,
        };
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  if (dates.length === 0) {
    return { error: 'No matching dates found in the selected date range' };
  }

  return { dates };
};

// POST /api/rides
// Creates a single ride or multiple recurring rides posted by the logged-in driver
const createRide = async (req, res) => {
  try {
    const {
      from,
      to,
      date,
      time,
      totalSeats,
      pricePerSeat,
      repeatType = 'none',
      startDate,
      endDate,
      customDays = [],
    } = req.body;

    // Validate shared ride fields
    if (!from || !to || !time || !totalSeats || pricePerSeat === undefined || pricePerSeat === '') {
      return res.status(400).json({ message: 'Please fill in all ride details' });
    }

    const seatsCount = Number(totalSeats);
    const seatPrice = Number(pricePerSeat);

    if (!Number.isInteger(seatsCount) || seatsCount < 1) {
      return res.status(400).json({ message: 'Total seats must be a whole number of at least 1' });
    }
    if (!Number.isFinite(seatPrice) || seatPrice < 0) {
      return res.status(400).json({ message: 'Price per seat cannot be negative' });
    }

    const trimmedFrom = from.trim();
    const trimmedTo = to.trim();
    const trimmedTime = time.trim();

    // Preserve existing single-ride behaviour when repeatType is omitted or 'none'
    if (!repeatType || repeatType === 'none') {
      if (!date) {
        return res.status(400).json({ message: 'Please fill in all ride details' });
      }

      // Calculate optional route estimate & coords once (returns nulls gracefully if routing fails)
      const routeInfo = await getRouteDetails(trimmedFrom, trimmedTo);
      const fromCoords = routeInfo.pickup
        ? { lat: routeInfo.pickup.lat, lon: routeInfo.pickup.lon }
        : getCachedCoords(trimmedFrom) || null;
      const toCoords = routeInfo.destination
        ? { lat: routeInfo.destination.lat, lon: routeInfo.destination.lon }
        : getCachedCoords(trimmedTo) || null;

      const ride = await Ride.create({
        driver: req.user._id,
        from: trimmedFrom,
        to: trimmedTo,
        date: date.trim(),
        time: trimmedTime,
        totalSeats: seatsCount,
        availableSeats: seatsCount,
        pricePerSeat: seatPrice,
        distanceKm: routeInfo.distanceKm,
        durationMinutes: routeInfo.durationMinutes,
        fromCoords,
        toCoords,
        status: 'open',
        journeyStatus: 'upcoming',
      });

      return res.status(201).json(ride);
    }

    // Recurring ride flow
    const effectiveStartDate = (startDate || date || '').trim();
    const effectiveEndDate = (endDate || '').trim();

    const { dates, error: dateError } = generateRecurringDates({
      repeatType,
      startDate: effectiveStartDate,
      endDate: effectiveEndDate,
      customDays,
    });

    if (dateError) {
      return res.status(400).json({ message: dateError });
    }

    // Estimate route and coords once for the whole recurring batch
    const routeInfo = await getRouteDetails(trimmedFrom, trimmedTo);
    const fromCoords = routeInfo.pickup
      ? { lat: routeInfo.pickup.lat, lon: routeInfo.pickup.lon }
      : getCachedCoords(trimmedFrom) || null;
    const toCoords = routeInfo.destination
      ? { lat: routeInfo.destination.lat, lon: routeInfo.destination.lon }
      : getCachedCoords(trimmedTo) || null;

    const createdRides = [];
    const failedDates = [];

    for (const rideDate of dates) {
      try {
        // Prevent duplicate ride creation for the same driver, route, date, and time
        const existing = await Ride.findOne({
          driver: req.user._id,
          from: trimmedFrom,
          to: trimmedTo,
          date: rideDate,
          time: trimmedTime,
          status: { $ne: 'deleting' },
        });

        if (existing) {
          failedDates.push({
            date: rideDate,
            reason: 'A matching ride for this date and time already exists',
          });
          continue;
        }

        const ride = await Ride.create({
          driver: req.user._id,
          from: trimmedFrom,
          to: trimmedTo,
          date: rideDate,
          time: trimmedTime,
          totalSeats: seatsCount,
          availableSeats: seatsCount,
          pricePerSeat: seatPrice,
          distanceKm: routeInfo.distanceKm,
          durationMinutes: routeInfo.durationMinutes,
          fromCoords,
          toCoords,
          status: 'open',
          journeyStatus: 'upcoming',
        });

        createdRides.push(ride);
      } catch (err) {
        failedDates.push({
          date: rideDate,
          reason: err.message || 'Could not create ride for this date',
        });
      }
    }

    if (createdRides.length === 0) {
      return res.status(400).json({
        message: 'No rides were created. All selected dates failed or already exist.',
        createdCount: 0,
        rides: [],
        failedDates,
      });
    }

    const message =
      failedDates.length > 0
        ? `Successfully created ${createdRides.length} ride${createdRides.length === 1 ? '' : 's'}! ${failedDates.length} date(s) could not be created.`
        : `Successfully created ${createdRides.length} ride${createdRides.length === 1 ? '' : 's'}!`;

    return res.status(201).json({
      message,
      createdCount: createdRides.length,
      rides: createdRides,
      failedDates,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error creating ride', error: error.message });
  }
};

// GET /api/rides
// Lists publicly discoverable & bookable upcoming rides with optional query filters: ?from=...&to=...&date=...
const getRides = async (req, res) => {
  try {
    const { from, to, date } = req.query;
    const todayStr = getTodayDateString();

    // Past-date searches cannot return upcoming available rides
    if (date && date < todayStr) {
      return res.status(200).json([]);
    }

    const filter = {
      status: 'open',
      availableSeats: { $gte: 1 },
      $or: [{ journeyStatus: 'upcoming' }, { journeyStatus: { $exists: false } }],
      date: date ? date : { $gte: todayStr },
    };

    // Case-insensitive partial match for "from" and "to"
    if (from) {
      filter.from = { $regex: escapeRegex(from.trim()), $options: 'i' };
    }
    if (to) {
      filter.to = { $regex: escapeRegex(to.trim()), $options: 'i' };
    }

    const rides = await Ride.find(filter)
      .select('-locationTracking')
      .populate('driver', 'name email phone usn')
      .sort({ createdAt: -1 });

    res.status(200).json(rides);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching rides', error: error.message });
  }
};

// Helper: extract userId from optional Bearer token (never throws on guest requests)
const getOptionalUserId = (req) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    return decoded?.id || null;
  } catch {
    return null;
  }
};

// GET /api/rides/recommendations
// Recommends compatible nearby rides scored 0-100 based on route, time, seats, and price
const getRecommendedRides = async (req, res) => {
  try {
    const {
      from = '',
      to = '',
      date = '',
      time = '',
      seats = 1,
      maxTimeDiff = 60,
      excludeIds = '',
    } = req.query;

    const trimmedFrom = from.trim();
    const trimmedTo = to.trim();
    if (!trimmedFrom && !trimmedTo) {
      return res.status(200).json({ recommendations: [] });
    }

    const now = new Date();
    const todayStr = getTodayDateString();
    if (date && date < todayStr) {
      return res.status(200).json({ recommendations: [] });
    }
    const currentTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const currentUserId = getOptionalUserId(req);
    const requestedSeats = Math.max(1, Number(seats) || 1);
    const maxTimeDiffMinutes = Math.max(1, Number(maxTimeDiff) || 60);

    const excludeSet = new Set(
      excludeIds
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    );

    // Fetch only open, upcoming rides with enough seats (and exclude completed/started/current user's rides)
    const dbFilter = {
      status: 'open',
      availableSeats: { $gte: requestedSeats },
      date: date ? date : { $gte: todayStr },
      $or: [{ journeyStatus: 'upcoming' }, { journeyStatus: { $exists: false } }],
    };
    if (currentUserId && mongoose.isValidObjectId(currentUserId)) {
      dbFilter.driver = { $ne: currentUserId };
    }

    const candidates = await Ride.find(dbFilter)
      .select('-locationTracking')
      .populate('driver', 'name email phone usn')
      .lean();

    if (candidates.length === 0) {
      return res.status(200).json({ recommendations: [] });
    }

    // Geocode search query endpoints once (uses Nominatim cache)
    const queryFromCoords = trimmedFrom ? await geocodeLocation(trimmedFrom) : null;
    const queryToCoords = trimmedTo ? await geocodeLocation(trimmedTo) : null;

    // Resolve missing coordinates for candidate rides from cache (or lazily persist once)
    let lazyGeocodeBudget = 6;
    for (const ride of candidates) {
      let updated = {};
      if (!ride.fromCoords) {
        const cachedFrom = getCachedCoords(ride.from);
        if (cachedFrom) {
          ride.fromCoords = cachedFrom;
        } else if (lazyGeocodeBudget > 0) {
          lazyGeocodeBudget--;
          const resolvedFrom = await geocodeLocation(ride.from);
          if (resolvedFrom) {
            ride.fromCoords = { lat: resolvedFrom.lat, lon: resolvedFrom.lon };
            updated.fromCoords = ride.fromCoords;
          }
        }
      }
      if (!ride.toCoords) {
        const cachedTo = getCachedCoords(ride.to);
        if (cachedTo) {
          ride.toCoords = cachedTo;
        } else if (lazyGeocodeBudget > 0) {
          lazyGeocodeBudget--;
          const resolvedTo = await geocodeLocation(ride.to);
          if (resolvedTo) {
            ride.toCoords = { lat: resolvedTo.lat, lon: resolvedTo.lon };
            updated.toCoords = ride.toCoords;
          }
        }
      }
      if (updated.fromCoords || updated.toCoords) {
        Ride.updateOne({ _id: ride._id }, { $set: updated }).catch(() => {});
      }
    }

    const recommendations = scoreAndFilterRides({
      rides: candidates,
      queryFrom: trimmedFrom,
      queryTo: trimmedTo,
      queryFromCoords,
      queryToCoords,
      queryDate: date.trim(),
      queryTime: time.trim(),
      requestedSeats,
      maxTimeDiffMinutes,
      todayStr,
      currentTimeStr,
      currentUserId,
      excludeRideIds: excludeSet,
    });

    res.status(200).json({ recommendations });
  } catch (error) {
    res.status(500).json({ message: 'Server error matching rides', error: error.message });
  }
};

// GET /api/rides/mine
// Lists all rides posted by the logged-in driver
const getMyRides = async (req, res) => {
  try {
    const rides = await Ride.find({ driver: req.user._id }).sort({ createdAt: -1 }).lean();
    const safeRides = rides.map((r) =>
      sanitizeRideTrackingForViewer(r, { canViewLiveLocation: true })
    );
    res.status(200).json(safeRides);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching your rides', error: error.message });
  }
};

// GET /api/rides/:id
// Gets details of a single ride along with driver info (live location shared ONLY with driver & accepted passengers)
const getRideById = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const ride = await Ride.findById(req.params.id)
      .populate('driver', 'name email phone usn')
      .lean();

    if (!ride || ride.status === 'deleting') {
      return res.status(404).json({ message: 'Ride not found' });
    }

    const viewerId = getOptionalUserId(req);
    let canViewLiveLocation = false;

    if (viewerId && mongoose.isValidObjectId(viewerId)) {
      if (String(ride.driver?._id || ride.driver) === String(viewerId)) {
        canViewLiveLocation = true;
      } else {
        const accepted = await Booking.exists({
          ride: ride._id,
          rider: viewerId,
          status: 'accepted',
        });
        canViewLiveLocation = Boolean(accepted);
      }
    }

    res.status(200).json(sanitizeRideTrackingForViewer(ride, { canViewLiveLocation }));
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching ride details', error: error.message });
  }
};

// GET /api/rides/:id/route
// Calculates or returns cached geocoded coordinates + OSRM driving polyline for a ride
const getRideRoute = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const ride = await Ride.findById(req.params.id);
    if (!ride || ride.status === 'deleting') {
      return res.status(404).json({ message: 'Ride not found' });
    }

    const routeDetails = await getRouteDetails(ride.from, ride.to);
    res.status(200).json(routeDetails);
  } catch (error) {
    res.status(500).json({ message: 'Server error loading ride route', error: error.message });
  }
};

// DELETE /api/rides/:id
// Safely deletes a ride while preserving passenger booking history
const deleteRide = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const ride = await Ride.findById(req.params.id);

    if (!ride) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Check that the logged-in user is the driver of this ride
    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the driver can delete this ride' });
    }

    // Lock the ride first so concurrent bookings/accepts/reopens cannot slip in
    const lockedRide = await Ride.findOneAndUpdate(
      { _id: ride._id, driver: req.user._id },
      { $set: { status: 'deleting' } },
      { new: true }
    );

    if (!lockedRide) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Transition active bookings to cancelled while preserving every Booking document
    const updateResult = await Booking.updateMany(
      { ride: ride._id, status: { $in: ['pending', 'accepted'] } },
      {
        $set: {
          status: 'cancelled',
          pendingOperation: 'none',
          activeAttemptId: null,
          operationStartedAt: null,
        },
      }
    );

    // Clear any in-flight cancelling flags on already-cancelled bookings without touching status
    await Booking.updateMany(
      { ride: ride._id, status: 'cancelled', pendingOperation: { $ne: 'none' } },
      { $set: { pendingOperation: 'none', operationStartedAt: null } }
    );

    // Delete only the Ride document after handling active bookings
    const deleteResult = await Ride.deleteOne({ _id: ride._id, driver: req.user._id });
    if (deleteResult.deletedCount === 0) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    res.status(200).json({
      message: 'Ride deleted successfully',
      cancelledBookings: updateResult.modifiedCount,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error deleting ride', error: error.message });
  }
};

const STAGE_NOTIFICATION_CONFIG = {
  started: {
    type: 'journey_started',
    title: 'Ride Departed',
    buildMessage: (ride) =>
      `Your driver ${ride.driver?.name || 'has'} departed from ${ride.from} toward ${ride.to} (${ride.date}).`,
  },
  in_progress: {
    type: 'journey_in_progress',
    title: 'Ride In Progress',
    buildMessage: (ride) =>
      `Your ride ${ride.from} → ${ride.to} is now actively in progress.`,
  },
  completed: {
    type: 'journey_completed',
    title: 'Ride Completed',
    buildMessage: (ride) =>
      `Your ride ${ride.from} → ${ride.to} (${ride.date}) has arrived and is marked completed.`,
  },
};

// Notify all accepted passengers once per journey stage (idempotent via Notification unique index)
const notifyAcceptedPassengersForStage = async (ride, stage) => {
  const cfg = STAGE_NOTIFICATION_CONFIG[stage];
  if (!cfg || !ride) return;

  const acceptedBookings = await Booking.find({
    ride: ride._id,
    status: 'accepted',
  })
    .select('_id rider')
    .lean();

  if (acceptedBookings.length === 0) return;

  await Promise.all(
    acceptedBookings.map((booking) =>
      createNotificationSafe({
        recipient: booking.rider,
        title: cfg.title,
        message: cfg.buildMessage(ride),
        type: cfg.type,
        booking: booking._id,
        ride: ride._id,
      })
    )
  );
};

// Transition leftover unreviewed pending requests cleanly when a ride completes
const closePendingBookingsOnCompletion = async (ride) => {
  const stalePendingBookings = await Booking.find({
    ride: ride._id,
    status: 'pending',
    pendingOperation: 'none',
  })
    .select('_id rider seats')
    .lean();

  if (stalePendingBookings.length === 0) return 0;

  const closeRes = await Booking.updateMany(
    {
      ride: ride._id,
      status: 'pending',
      pendingOperation: 'none',
    },
    {
      $set: {
        status: 'cancelled',
        pendingOperation: 'none',
        activeAttemptId: null,
        operationStartedAt: null,
      },
    }
  );

  await Promise.all(
    stalePendingBookings.map((b) =>
      Notification.create({
        recipient: b.rider,
        title: 'Seat Request Closed',
        message: `The ride ${ride.from} → ${ride.to} (${ride.date}) was completed before your request for ${b.seats} seat(s) was reviewed.`,
        type: 'moderation_notice',
        booking: null,
        ride: ride._id,
      }).catch(() => null)
    )
  );

  return closeRes.modifiedCount || 0;
};

// POST /api/rides/:id/location
// Receives driver browser GPS telemetry, validates geofences, and advances journeyStatus automatically
const updateRideLocation = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const lat = Number(req.body.lat);
    const lon = Number(req.body.lon);
    const accuracy =
      req.body.accuracy === undefined || req.body.accuracy === null
        ? null
        : Number(req.body.accuracy);

    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return res.status(400).json({ message: 'Please provide valid GPS coordinates (lat, lon)' });
    }
    if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0)) {
      return res.status(400).json({ message: 'Invalid GPS accuracy value' });
    }

    const ride = await Ride.findById(req.params.id);
    if (!ride || ride.status === 'deleting') {
      return res.status(404).json({ message: 'Ride not found' });
    }

    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the driver can submit live location for this ride' });
    }

    const currentStatus = ride.journeyStatus || 'upcoming';
    if (currentStatus === 'completed') {
      return res.status(400).json({ message: 'Completed rides cannot accept location updates' });
    }

    const now = new Date();

    // Wait for monitoring window around scheduled departure before initiating journey
    if (!isWithinMonitoringWindow(ride, now)) {
      const updatedEarly = await Ride.findByIdAndUpdate(
        ride._id,
        {
          $set: {
            'locationTracking.permissionState': 'granted',
            'locationTracking.isSharing': true,
            'locationTracking.statusNote': `Monitoring ready; departure detection begins ${CONFIG.monitorLeadMinutes} mins before ${ride.time}.`,
          },
        },
        { new: true }
      )
        .populate('driver', 'name email phone usn')
        .lean();

      return res.status(200).json({
        ride: sanitizeRideTrackingForViewer(updatedEarly, { canViewLiveLocation: true }),
        transitioned: false,
        ignored: true,
        reason: 'Before scheduled departure monitoring window',
      });
    }

    // Lazily resolve missing endpoint coordinates so geofences work on legacy rides too
    if (!ride.fromCoords || !ride.toCoords) {
      const updates = {};
      if (!ride.fromCoords) {
        const resolvedFrom = await geocodeLocation(ride.from);
        if (resolvedFrom) {
          ride.fromCoords = { lat: resolvedFrom.lat, lon: resolvedFrom.lon };
          updates.fromCoords = ride.fromCoords;
        }
      }
      if (!ride.toCoords) {
        const resolvedTo = await geocodeLocation(ride.to);
        if (resolvedTo) {
          ride.toCoords = { lat: resolvedTo.lat, lon: resolvedTo.lon };
          updates.toCoords = ride.toCoords;
        }
      }
      if (Object.keys(updates).length > 0) {
        await Ride.updateOne({ _id: ride._id }, { $set: updates });
      }
    }

    const decision = evaluateTelemetry({ ride, lat, lon, accuracy, now });

    if (decision.ignored) {
      const updatedIgnored = await Ride.findByIdAndUpdate(
        ride._id,
        {
          $set: {
            'locationTracking.permissionState': decision.geofenceUnavailable ? 'granted' : 'granted',
            'locationTracking.isSharing': !decision.geofenceUnavailable,
            'locationTracking.statusNote': decision.statusNote || decision.reason,
          },
        },
        { new: true }
      )
        .populate('driver', 'name email phone usn')
        .lean();

      return res.status(200).json({
        ride: sanitizeRideTrackingForViewer(updatedIgnored, { canViewLiveLocation: true }),
        transitioned: false,
        ignored: true,
        reason: decision.reason,
      });
    }

    // Throttled live OSRM ETA calculation only while journey is active (never fabricated)
    let nextEta = ride.locationTracking?.estimatedArrivalMinutes ?? null;
    let nextEtaAt = ride.locationTracking?.etaUpdatedAt ?? null;
    const isNowActive =
      decision.nextJourneyStatus === 'started' || decision.nextJourneyStatus === 'in_progress';
    const etaDue =
      !nextEtaAt || now.getTime() - new Date(nextEtaAt).getTime() >= CONFIG.etaThrottleMs;

    if (isNowActive && etaDue) {
      const liveEta = await fetchLiveOsrmEtaMinutes({ lat, lon }, ride.toCoords);
      nextEta = liveEta;
      nextEtaAt = now;
    }

    const isCompleting = decision.nextJourneyStatus === 'completed';
    const updateSet = {
      journeyStatus: decision.nextJourneyStatus,
      'locationTracking.permissionState': 'granted',
      'locationTracking.isSharing': !isCompleting,
      'locationTracking.departureStreak': decision.departureStreak,
      'locationTracking.arrivalFirstSeenAt': decision.arrivalFirstSeenAt,
      'locationTracking.arrivalPending': decision.arrivalPending,
      'locationTracking.statusNote': decision.statusNote,
      'locationTracking.lastCandidateCoords': decision.candidateCoords,
      'locationTracking.lastLocation': isCompleting
        ? null
        : { lat, lon, accuracy, updatedAt: now },
      'locationTracking.estimatedArrivalMinutes': isCompleting ? null : nextEta,
      'locationTracking.etaUpdatedAt': isCompleting ? null : nextEtaAt,
    };

    const statusCondition =
      currentStatus === 'upcoming'
        ? { $or: [{ journeyStatus: 'upcoming' }, { journeyStatus: { $exists: false } }] }
        : { journeyStatus: currentStatus };

    const updatedRide = await Ride.findOneAndUpdate(
      {
        _id: ride._id,
        driver: req.user._id,
        status: { $ne: 'deleting' },
        ...statusCondition,
      },
      { $set: updateSet },
      { new: true }
    )
      .populate('driver', 'name email phone usn')
      .lean();

    if (!updatedRide) {
      // Concurrent update already changed stage — return latest state without duplicate transition
      const latest = await Ride.findById(ride._id)
        .populate('driver', 'name email phone usn')
        .lean();
      return res.status(200).json({
        ride: sanitizeRideTrackingForViewer(latest, { canViewLiveLocation: true }),
        transitioned: false,
      });
    }

    let closedPendingCount = 0;
    if (decision.transitioned) {
      await notifyAcceptedPassengersForStage(updatedRide, decision.nextJourneyStatus);
      if (isCompleting) {
        closedPendingCount = await closePendingBookingsOnCompletion(updatedRide);
      }
    }

    res.status(200).json({
      ride: sanitizeRideTrackingForViewer(updatedRide, { canViewLiveLocation: true }),
      transitioned: decision.transitioned,
      closedPendingCount,
      metrics: {
        distFromPickupM: decision.distFromPickupM,
        distToDestM: decision.distToDestM,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error processing location update', error: error.message });
  }
};

// PATCH /api/rides/:id/tracking-state
// Records explicit driver consent/permission status (denied/unavailable/paused) and clears stale coords
const updateTrackingState = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const { isSharing = false, permissionState = 'unknown', statusNote = '' } = req.body;
    if (!['unknown', 'granted', 'denied', 'unavailable'].includes(permissionState)) {
      return res.status(400).json({ message: 'Invalid permissionState' });
    }

    const ride = await Ride.findById(req.params.id);
    if (!ride || ride.status === 'deleting') {
      return res.status(404).json({ message: 'Ride not found' });
    }
    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the driver can update tracking status' });
    }

    const currentStatus = ride.journeyStatus || 'upcoming';
    if (currentStatus === 'completed') {
      return res.status(200).json({
        ride: sanitizeRideTrackingForViewer(ride.toObject(), { canViewLiveLocation: true }),
      });
    }

    const sharingActive = Boolean(isSharing) && permissionState === 'granted';
    const isActiveTrip = currentStatus === 'started' || currentStatus === 'in_progress';
    const cleanNote = typeof statusNote === 'string' ? statusNote.trim().slice(0, 200) : '';

    const updateSet = {
      'locationTracking.permissionState': permissionState,
      'locationTracking.isSharing': sharingActive,
      'locationTracking.statusNote':
        cleanNote ||
        (permissionState === 'denied'
          ? 'Location permission denied by driver; automatic detection unavailable.'
          : permissionState === 'unavailable'
          ? 'Browser GPS signal is currently unavailable.'
          : !sharingActive && isActiveTrip
          ? 'Driver paused location sharing; arrival confirmation pending.'
          : ''),
    };

    if (!sharingActive) {
      updateSet['locationTracking.lastLocation'] = null;
      updateSet['locationTracking.estimatedArrivalMinutes'] = null;
      if (isActiveTrip) {
        updateSet['locationTracking.arrivalPending'] = true;
      }
    }

    const updated = await Ride.findByIdAndUpdate(
      ride._id,
      { $set: updateSet },
      { new: true }
    )
      .populate('driver', 'name email phone usn')
      .lean();

    res.status(200).json({
      ride: sanitizeRideTrackingForViewer(updated, { canViewLiveLocation: true }),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error updating tracking status', error: error.message });
  }
};

// POST /api/rides/:id/confirm-arrival
// Honest fallback: allows driver to confirm arrival ONLY when an active ride (started/in_progress)
// could not confirm arrival automatically due to GPS denial/loss/timeout
const confirmRideArrival = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const ride = await Ride.findById(req.params.id);
    if (!ride || ride.status === 'deleting') {
      return res.status(404).json({ message: 'Ride not found' });
    }
    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the driver can confirm ride arrival' });
    }

    const currentStatus = ride.journeyStatus || 'upcoming';
    if (currentStatus === 'completed') {
      return res.status(400).json({ message: 'This ride is already marked completed' });
    }
    if (currentStatus !== 'started' && currentStatus !== 'in_progress') {
      return res.status(400).json({
        message: 'Arrival confirmation is only available after the journey has departed',
      });
    }

    const updatedRide = await Ride.findOneAndUpdate(
      {
        _id: ride._id,
        driver: req.user._id,
        status: { $ne: 'deleting' },
        journeyStatus: { $in: ['started', 'in_progress'] },
      },
      {
        $set: {
          journeyStatus: 'completed',
          'locationTracking.isSharing': false,
          'locationTracking.lastLocation': null,
          'locationTracking.estimatedArrivalMinutes': null,
          'locationTracking.etaUpdatedAt': null,
          'locationTracking.arrivalPending': false,
          'locationTracking.statusNote': 'Arrival confirmed by driver (automatic GPS confirmation unavailable).',
        },
      },
      { new: true }
    )
      .populate('driver', 'name email phone usn')
      .lean();

    if (!updatedRide) {
      return res.status(400).json({ message: 'Ride arrival could not be confirmed' });
    }

    await notifyAcceptedPassengersForStage(updatedRide, 'completed');
    const closedPendingCount = await closePendingBookingsOnCompletion(updatedRide);

    res.status(200).json({
      message: 'Arrival confirmed and journey completed.',
      ride: sanitizeRideTrackingForViewer(updatedRide, { canViewLiveLocation: true }),
      closedPendingCount,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error confirming ride arrival', error: error.message });
  }
};

// PATCH /api/rides/:id/status
// Disabled for arbitrary client stage overrides; journey lifecycle is telemetry-driven
const updateRideJourneyStatus = async (req, res) => {
  return res.status(403).json({
    message:
      'Journey stages update automatically via driver location monitoring. Use arrival confirmation only when GPS arrival cannot be verified on an active ride.',
  });
};

module.exports = {
  createRide,
  getRides,
  getRecommendedRides,
  getMyRides,
  getRideById,
  getRideRoute,
  deleteRide,
  updateRideLocation,
  updateTrackingState,
  confirmRideArrival,
  updateRideJourneyStatus,
};
