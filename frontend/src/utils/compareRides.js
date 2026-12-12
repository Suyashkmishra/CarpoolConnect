export const MAX_COMPARE_RIDES = 3;
export const MIN_COMPARE_RIDES = 2;

// Sanitize a ride object to keep only public, non-sensitive fields needed for comparison UI
export const sanitizeRideForComparison = (ride) => {
  if (!ride || !ride._id) return null;
  return {
    _id: String(ride._id),
    from: ride.from || '',
    to: ride.to || '',
    date: ride.date || '',
    time: ride.time || '',
    pricePerSeat: typeof ride.pricePerSeat === 'number' ? ride.pricePerSeat : null,
    availableSeats: typeof ride.availableSeats === 'number' ? ride.availableSeats : 0,
    totalSeats: typeof ride.totalSeats === 'number' ? ride.totalSeats : 0,
    distanceKm: typeof ride.distanceKm === 'number' && Number.isFinite(ride.distanceKm) ? ride.distanceKm : null,
    durationMinutes:
      typeof ride.durationMinutes === 'number' && Number.isFinite(ride.durationMinutes)
        ? ride.durationMinutes
        : null,
    status: ride.status || 'open',
    journeyStatus: ride.journeyStatus || 'upcoming',
    // Strictly expose driver display name only (no email, phone, or private metadata)
    driverName: ride.driverName || ride.driver?.name || 'Verified Driver',
  };
};

// Format travel duration cleanly or return null when unavailable
export const formatCompareDuration = (minutes) => {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return null;
  }
  if (minutes < 60) {
    return `${minutes} min${minutes === 1 ? '' : 's'}`;
  }
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min${mins === 1 ? '' : 's'}`;
};

// Identify lowest price and shortest valid travel duration across selected rides
export const getComparisonHighlights = (rides = []) => {
  if (!Array.isArray(rides) || rides.length < 2) {
    return {
      lowestPriceIds: new Set(),
      shortestDurationIds: new Set(),
      minPrice: null,
      minDuration: null,
    };
  }

  const validPrices = rides
    .filter((r) => typeof r.pricePerSeat === 'number' && Number.isFinite(r.pricePerSeat) && r.pricePerSeat >= 0)
    .map((r) => r.pricePerSeat);

  let minPrice = null;
  const lowestPriceIds = new Set();
  if (validPrices.length >= 2) {
    minPrice = Math.min(...validPrices);
    const maxPrice = Math.max(...validPrices);
    if (minPrice < maxPrice) {
      rides.forEach((r) => {
        if (r.pricePerSeat === minPrice) {
          lowestPriceIds.add(String(r._id));
        }
      });
    }
  }

  const validDurations = rides
    .filter((r) => typeof r.durationMinutes === 'number' && Number.isFinite(r.durationMinutes) && r.durationMinutes > 0)
    .map((r) => r.durationMinutes);

  let minDuration = null;
  const shortestDurationIds = new Set();
  if (validDurations.length >= 2) {
    minDuration = Math.min(...validDurations);
    const maxDuration = Math.max(...validDurations);
    if (minDuration < maxDuration) {
      rides.forEach((r) => {
        if (r.durationMinutes === minDuration) {
          shortestDurationIds.add(String(r._id));
        }
      });
    }
  }

  return {
    lowestPriceIds,
    shortestDurationIds,
    minPrice,
    minDuration,
  };
};
