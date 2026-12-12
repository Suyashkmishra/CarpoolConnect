const { haversineKm } = require('./routeHelper');

// Common generic address words that should NOT establish similarity on their own
const LOCATION_STOP_WORDS = new Set([
  'main',
  'gate',
  'road',
  'rd',
  'street',
  'st',
  'cross',
  'phase',
  'sector',
  'stage',
  'block',
  'metro',
  'station',
  'flyover',
  'circle',
  'bus',
  'stop',
  'bengaluru',
  'bangalore',
  'karnataka',
  'india',
  'near',
  'layout',
  'nagar',
]);

const normalizePlace = (text) =>
  (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const extractMeaningfulTokens = (text) => {
  const norm = normalizePlace(text);
  if (!norm) return [];
  return norm
    .split(' ')
    .filter((token) => token.length >= 2 && !LOCATION_STOP_WORDS.has(token));
};

// Parse "HH:mm" time into minutes since midnight
const parseTimeToMinutes = (timeStr) => {
  if (typeof timeStr !== 'string' || !/^\d{1,2}:\d{2}$/.test(timeStr.trim())) {
    return null;
  }
  const [h, m] = timeStr.trim().split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
};

// Score a single endpoint (pickup or destination) out of 25 points
const scoreEndpoint = ({ queryText, queryCoords, rideText, rideCoords, kind }) => {
  const isPickup = kind === 'pickup';
  const exactReason = isPickup ? 'Exact pickup' : 'Exact destination';
  const closeReason = isPickup ? 'Nearby pickup' : 'Similar destination';

  // 1. Coordinate-based geographic proximity (preferred whenever both coords exist)
  if (
    queryCoords &&
    rideCoords &&
    Number.isFinite(queryCoords.lat) &&
    Number.isFinite(queryCoords.lon) &&
    Number.isFinite(rideCoords.lat) &&
    Number.isFinite(rideCoords.lon)
  ) {
    const km = haversineKm(queryCoords, rideCoords);
    if (km <= 0.5) return { points: 25, reason: exactReason, km };
    if (km <= 2.0) return { points: 21, reason: closeReason, km };
    if (km <= 5.0) return { points: 16, reason: closeReason, km };
    if (km <= 10.0) return { points: 9, reason: isPickup ? 'Pickup within 10 km' : 'Destination within 10 km', km };
    return { points: 0, reason: null, km };
  }

  // 2. Safe explainable text fallback ONLY when coordinates are missing
  const qNorm = normalizePlace(queryText);
  const rNorm = normalizePlace(rideText);
  if (!qNorm || !rNorm) return { points: 0, reason: null, km: null };

  if (qNorm === rNorm) {
    return { points: 25, reason: exactReason, km: null };
  }

  const qTokens = extractMeaningfulTokens(queryText);
  const rTokens = new Set(extractMeaningfulTokens(rideText));
  if (qTokens.length > 0 && qTokens.every((t) => rTokens.has(t))) {
    return { points: 18, reason: closeReason, km: null };
  }

  return { points: 0, reason: null, km: null };
};

// Score and rank candidate rides (0-100 compatibility)
const scoreAndFilterRides = ({
  rides,
  queryFrom,
  queryTo,
  queryFromCoords,
  queryToCoords,
  queryDate,
  queryTime,
  requestedSeats = 1,
  maxTimeDiffMinutes = 60,
  todayStr,
  currentTimeStr,
  currentUserId = null,
  excludeRideIds = new Set(),
}) => {
  const hasFrom = Boolean((queryFrom || '').trim());
  const hasTo = Boolean((queryTo || '').trim());
  if (!hasFrom && !hasTo) return [];

  const targetMinutes = parseTimeToMinutes(queryTime);
  const seatsNeeded = Math.max(1, Number(requestedSeats) || 1);

  const qualifying = [];

  for (const ride of rides) {
    const rideIdStr = String(ride._id);

    // Never duplicate exact-match rides already displayed in the main results section
    if (excludeRideIds.has(rideIdStr)) continue;

    // Exclude logged-in user's own rides
    const driverIdStr = String(ride.driver?._id || ride.driver);
    if (currentUserId && driverIdStr === String(currentUserId)) continue;

    // Exclude full, deleting, completed/started, or insufficient-seat rides
    const journeyStatus = ride.journeyStatus || 'upcoming';
    if (ride.status !== 'open' || journeyStatus !== 'upcoming' || ride.availableSeats < seatsNeeded) {
      continue;
    }

    // Exclude past-date and already-departed today rides
    if (todayStr) {
      if (ride.date < todayStr) continue;
      if (ride.date === todayStr && currentTimeStr && ride.time < currentTimeStr) continue;
    }

    // If user searched for a specific date, match that date
    if (queryDate && ride.date !== queryDate) continue;

    // Departure time check (up to maxTimeDiffMinutes when queryTime is provided)
    let timeScore = 15; // neutral baseline when user did not enter a preferred time
    let timeReason = null;
    if (targetMinutes !== null) {
      const rideMinutes = parseTimeToMinutes(ride.time);
      if (rideMinutes === null) continue;
      const diffMinutes = Math.abs(rideMinutes - targetMinutes);
      if (diffMinutes > maxTimeDiffMinutes) continue;

      timeScore = Math.round(25 * (1 - diffMinutes / maxTimeDiffMinutes));
      if (diffMinutes <= 30) {
        timeReason = 'Departure time close to yours';
      }
    }

    // Route similarity (max 50 pts: 25 pickup + 25 destination)
    let pickupMatch = { points: 0, reason: null };
    let destMatch = { points: 0, reason: null };

    if (hasFrom) {
      pickupMatch = scoreEndpoint({
        queryText: queryFrom,
        queryCoords: queryFromCoords,
        rideText: ride.from,
        rideCoords: ride.fromCoords,
        kind: 'pickup',
      });
      if (pickupMatch.points === 0) continue;
    }

    if (hasTo) {
      destMatch = scoreEndpoint({
        queryText: queryTo,
        queryCoords: queryToCoords,
        rideText: ride.to,
        rideCoords: ride.toCoords,
        kind: 'destination',
      });
      if (destMatch.points === 0) continue;
    }

    // Scale single-sided searches to /50 so searching only From or only To still evaluates route fairly
    const routeScore =
      hasFrom && hasTo
        ? pickupMatch.points + destMatch.points
        : (hasFrom ? pickupMatch.points : destMatch.points) * 2;

    if (routeScore <= 0) continue;

    // Seat availability score (max 15 pts)
    let seatScore = 9;
    if (ride.availableSeats >= seatsNeeded + 2) {
      seatScore = 15;
    } else if (ride.availableSeats === seatsNeeded + 1) {
      seatScore = 12;
    }

    const reasons = [];
    if (pickupMatch.reason) reasons.push(pickupMatch.reason);
    if (destMatch.reason) reasons.push(destMatch.reason);
    if (timeReason) reasons.push(timeReason);

    qualifying.push({
      ride,
      routeScore,
      timeScore,
      seatScore,
      reasons,
    });
  }

  if (qualifying.length === 0) return [];

  // Price score (max 10 pts) relative to qualifying matches
  const prices = qualifying.map((item) => Number(item.ride.pricePerSeat));
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);

  const scored = qualifying.map((item) => {
    const price = Number(item.ride.pricePerSeat);
    const priceScore =
      maxPrice === minPrice
        ? 10
        : Math.round(10 * (1 - (price - minPrice) / (maxPrice - minPrice)));

    const totalScore = Math.min(
      100,
      Math.max(0, item.routeScore + item.timeScore + item.seatScore + priceScore)
    );

    if (priceScore >= 8 && qualifying.length > 1) {
      item.reasons.push('Affordable fare');
    }

    return {
      ride: item.ride,
      score: totalScore,
      reasons: item.reasons,
      breakdown: {
        routeScore: item.routeScore,
        timeScore: item.timeScore,
        seatScore: item.seatScore,
        priceScore,
      },
    };
  });

  return scored.sort((a, b) => b.score - a.score);
};

module.exports = {
  scoreAndFilterRides,
  scoreEndpoint,
  parseTimeToMinutes,
  normalizePlace,
  extractMeaningfulTokens,
};
