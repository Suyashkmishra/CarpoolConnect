const { haversineKm } = require('./routeHelper');

const OSRM_URL = 'https://router.project-osrm.org/route/v1/driving';
const USER_AGENT = 'CarpoolConnect/1.0 (Smart Campus Ride Sharing College Project)';

// Configurable geofence & telemetry thresholds
const CONFIG = {
  monitorLeadMinutes: Number(process.env.JOURNEY_MONITOR_LEAD_MINUTES) || 30,
  maxGpsAccuracyMeters: Number(process.env.JOURNEY_MAX_GPS_ACCURACY_M) || 150,
  pickupGeofenceMeters: Number(process.env.JOURNEY_PICKUP_RADIUS_M) || 250,
  departureDistanceMeters: Number(process.env.JOURNEY_DEPARTURE_M) || 300,
  inProgressDistanceMeters: Number(process.env.JOURNEY_IN_PROGRESS_M) || 600,
  destinationGeofenceMeters: Number(process.env.JOURNEY_DEST_RADIUS_M) || 250,
  departureConfirmCount: Number(process.env.JOURNEY_DEPARTURE_STREAK) || 2,
  arrivalDwellMs: Number(process.env.JOURNEY_ARRIVAL_DWELL_MS) || 15000,
  minMovementMeters: Number(process.env.JOURNEY_MIN_MOVEMENT_M) || 40,
  maxPlausibleSpeedKmh: Number(process.env.JOURNEY_MAX_SPEED_KMH) || 150,
  etaThrottleMs: Number(process.env.JOURNEY_ETA_THROTTLE_MS) || 60000,
  staleLocationMs: Number(process.env.JOURNEY_STALE_MS) || 180000, // 3 minutes
};

const parseRideScheduledDateTime = (dateStr, timeStr) => {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return null;
  const dMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tMatch = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (!dMatch || !tMatch) return null;
  const dt = new Date(
    Number(dMatch[1]),
    Number(dMatch[2]) - 1,
    Number(dMatch[3]),
    Number(tMatch[1]),
    Number(tMatch[2]),
    0,
    0
  );
  return Number.isNaN(dt.getTime()) ? null : dt;
};

/**
 * Checks whether a ride is currently inside its departure monitoring window
 * (from `monitorLeadMinutes` before scheduled departure onward, provided it isn't deleted/completed).
 */
const isWithinMonitoringWindow = (ride, now = new Date()) => {
  if (!ride) return false;
  if (ride.status === 'deleting' || ride.journeyStatus === 'completed') return false;
  const currentJourney = ride.journeyStatus || 'upcoming';
  if (currentJourney === 'started' || currentJourney === 'in_progress') return true;

  const scheduled = parseRideScheduledDateTime(ride.date, ride.time);
  if (!scheduled) return true;

  const windowStartMs = scheduled.getTime() - CONFIG.monitorLeadMinutes * 60 * 1000;
  return now.getTime() >= windowStartMs;
};

/**
 * Computes straight-line distance in meters between two { lat, lon } points.
 */
const distanceMeters = (a, b) => {
  const km = haversineKm(a, b);
  return Number.isFinite(km) ? Math.round(km * 1000) : Infinity;
};

/**
 * Checks if movement from prevSample to currentSample exceeds physically plausible road speed.
 */
const isPlausibleMovement = (prevSample, currPoint, nowMs) => {
  if (!prevSample || !Number.isFinite(prevSample.lat) || !Number.isFinite(prevSample.lon) || !prevSample.timestamp) {
    return true;
  }
  const elapsedHours = (nowMs - new Date(prevSample.timestamp).getTime()) / (1000 * 60 * 60);
  if (elapsedHours <= 0) return true;
  // Allow minimum 2s jitter tolerance before speed clamping
  if (elapsedHours * 3600 < 2) return true;
  const km = haversineKm({ lat: prevSample.lat, lon: prevSample.lon }, currPoint);
  // Allow small GPS jitter (up to 80m) regardless of tiny time intervals
  if (km * 1000 <= 80) return true;
  const speedKmh = km / elapsedHours;
  return speedKmh <= CONFIG.maxPlausibleSpeedKmh;
};

/**
 * Evaluates a validated GPS reading against pickup/destination geofences and returns
 * the next tracking & journey transition decision without directly performing DB writes.
 */
const evaluateTelemetry = ({
  ride,
  lat,
  lon,
  accuracy,
  now = new Date(),
}) => {
  const currentJourney = ride.journeyStatus || 'upcoming';
  const tracking = ride.locationTracking || {};
  const nowMs = now.getTime();
  const currPoint = { lat, lon };

  if (currentJourney === 'completed') {
    return { ignored: true, reason: 'Ride is already completed', nextJourneyStatus: 'completed' };
  }

  if (Number.isFinite(accuracy) && accuracy > CONFIG.maxGpsAccuracyMeters) {
    return {
      ignored: true,
      reason: `GPS reading rejected (accuracy ${Math.round(accuracy)}m exceeds ${CONFIG.maxGpsAccuracyMeters}m threshold)`,
      statusNote: `Waiting for accurate GPS signal (current accuracy ~${Math.round(accuracy)}m)`,
    };
  }

  const hasPickupCoords =
    ride.fromCoords &&
    Number.isFinite(ride.fromCoords.lat) &&
    Number.isFinite(ride.fromCoords.lon);
  const hasDestCoords =
    ride.toCoords &&
    Number.isFinite(ride.toCoords.lat) &&
    Number.isFinite(ride.toCoords.lon);

  if (!hasPickupCoords || !hasDestCoords) {
    return {
      ignored: true,
      geofenceUnavailable: true,
      reason: 'Pickup or destination coordinates unavailable for geofencing',
      statusNote: 'Automatic geofence detection unavailable for these route locations.',
    };
  }

  const prevSample = tracking.lastCandidateCoords;
  if (!isPlausibleMovement(prevSample, currPoint, nowMs)) {
    return {
      ignored: true,
      reason: 'Unrealistic GPS jump rejected',
      statusNote: 'Ignoring anomalous GPS jump; awaiting steady signal.',
    };
  }

  const distFromPickupM = distanceMeters(currPoint, ride.fromCoords);
  const distToDestM = distanceMeters(currPoint, ride.toCoords);

  let nextJourneyStatus = currentJourney;
  let departureStreak = Number(tracking.departureStreak) || 0;
  let arrivalFirstSeenAt = tracking.arrivalFirstSeenAt ? new Date(tracking.arrivalFirstSeenAt) : null;
  let arrivalPending = Boolean(tracking.arrivalPending);
  let statusNote = tracking.statusNote || '';

  if (currentJourney === 'upcoming') {
    if (distFromPickupM > CONFIG.departureDistanceMeters) {
      const movedFromPrev =
        prevSample && Number.isFinite(prevSample.lat)
          ? distanceMeters({ lat: prevSample.lat, lon: prevSample.lon }, currPoint)
          : 0;

      // Require >= 2 valid readings away from pickup (and either moved or already confirmed outside)
      if (departureStreak === 0) {
        departureStreak = 1;
        statusNote = 'Movement outside pickup detected; confirming departure...';
      } else if (movedFromPrev >= CONFIG.minMovementMeters || distFromPickupM >= CONFIG.inProgressDistanceMeters) {
        departureStreak += 1;
      } else {
        departureStreak += 1;
      }

      if (departureStreak >= CONFIG.departureConfirmCount) {
        nextJourneyStatus = 'started';
        statusNote = 'Departure confirmed automatically near pickup.';
      }
    } else {
      departureStreak = 0;
      statusNote = 'At pickup area; awaiting departure.';
    }
  } else if (currentJourney === 'started') {
    // Advance from started -> in_progress once driver moves clearly along route (or reaches dest area)
    if (distFromPickupM >= CONFIG.inProgressDistanceMeters || distToDestM <= CONFIG.destinationGeofenceMeters) {
      nextJourneyStatus = 'in_progress';
      statusNote = 'Journey is actively in progress.';
    } else {
      statusNote = 'Departure detected; monitoring route progress.';
    }
  } else if (currentJourney === 'in_progress') {
    if (distToDestM <= CONFIG.destinationGeofenceMeters) {
      if (!arrivalFirstSeenAt) {
        arrivalFirstSeenAt = now;
        arrivalPending = true;
        statusNote = 'Entered destination area; confirming arrival dwell...';
      } else {
        const dwellElapsedMs = nowMs - arrivalFirstSeenAt.getTime();
        if (dwellElapsedMs >= CONFIG.arrivalDwellMs) {
          nextJourneyStatus = 'completed';
          arrivalPending = false;
          statusNote = 'Arrival at destination confirmed automatically.';
        } else {
          arrivalPending = true;
          statusNote = 'Confirming arrival at destination...';
        }
      }
    } else {
      arrivalFirstSeenAt = null;
      arrivalPending = false;
      statusNote = 'Journey in progress toward destination.';
    }
  }

  return {
    ignored: false,
    nextJourneyStatus,
    transitioned: nextJourneyStatus !== currentJourney,
    departureStreak,
    arrivalFirstSeenAt,
    arrivalPending,
    statusNote,
    distFromPickupM,
    distToDestM,
    candidateCoords: { lat, lon, timestamp: now },
  };
};

/**
 * Fetches live OSRM driving ETA in minutes from driver's current coordinates to destination.
 * Returns null reliably when OSRM cannot compute a valid route (never fabricates ETAs).
 */
const fetchLiveOsrmEtaMinutes = async (fromPoint, toPoint) => {
  try {
    if (
      !fromPoint ||
      !toPoint ||
      !Number.isFinite(fromPoint.lat) ||
      !Number.isFinite(fromPoint.lon) ||
      !Number.isFinite(toPoint.lat) ||
      !Number.isFinite(toPoint.lon)
    ) {
      return null;
    }
    const url = `${OSRM_URL}/${fromPoint.lon},${fromPoint.lat};${toPoint.lon},${toPoint.lat}?overview=false`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const durationSec = data?.code === 'Ok' ? data?.routes?.[0]?.duration : null;
    if (!Number.isFinite(durationSec) || durationSec < 0) return null;
    return Math.max(1, Math.round(durationSec / 60));
  } catch {
    return null;
  }
};

/**
 * Strips sensitive live GPS coordinates unless the viewer is the driver OR an accepted passenger
 * on a non-completed ride.
 */
const sanitizeRideTrackingForViewer = (rideObj, { canViewLiveLocation = false } = {}) => {
  if (!rideObj) return rideObj;
  const tracking = rideObj.locationTracking || {};
  const isCompleted = rideObj.journeyStatus === 'completed';

  const lastLocUpdatedAt = tracking.lastLocation?.updatedAt
    ? new Date(tracking.lastLocation.updatedAt)
    : null;
  const isStale =
    !lastLocUpdatedAt || Date.now() - lastLocUpdatedAt.getTime() > CONFIG.staleLocationMs;

  const safeTracking = {
    isSharing: isCompleted ? false : Boolean(tracking.isSharing),
    permissionState: tracking.permissionState || 'unknown',
    arrivalPending: Boolean(tracking.arrivalPending),
    statusNote: tracking.statusNote || '',
    lastUpdatedAt: lastLocUpdatedAt || null,
    isLocationStale: isStale,
    estimatedArrivalMinutes:
      canViewLiveLocation && !isCompleted && tracking.isSharing && !isStale
        ? tracking.estimatedArrivalMinutes ?? null
        : null,
    lastLocation:
      canViewLiveLocation && !isCompleted && tracking.isSharing && tracking.lastLocation
        ? {
            lat: tracking.lastLocation.lat,
            lon: tracking.lastLocation.lon,
            updatedAt: tracking.lastLocation.updatedAt,
          }
        : null,
  };

  return {
    ...rideObj,
    locationTracking: safeTracking,
  };
};

module.exports = {
  CONFIG,
  parseRideScheduledDateTime,
  isWithinMonitoringWindow,
  distanceMeters,
  evaluateTelemetry,
  fetchLiveOsrmEtaMinutes,
  sanitizeRideTrackingForViewer,
};
