export const CAMPUS_LOCATION = 'Atria Institute of Technology';

export const RIDE_CATEGORIES = [
  { key: 'all', label: 'All Rides' },
  { key: 'leaving', label: 'Leaving Campus' },
  { key: 'to_campus', label: 'Going to Campus' },
  { key: 'other', label: 'Other Routes' },
];

/**
 * Normalizes a location string for reliable case- and whitespace-insensitive comparison.
 */
export const normalizeLocation = (value = '') =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const NORMALIZED_CAMPUS = normalizeLocation(CAMPUS_LOCATION);

/**
 * Checks whether a normalized location refers strictly to Atria Institute of Technology
 * (exact match or with a trailing comma/city suffix such as ", Bengaluru").
 */
export const isCampusLocation = (location) => {
  const normalized = normalizeLocation(location);
  if (!normalized) return false;
  return normalized === NORMALIZED_CAMPUS || normalized.startsWith(`${NORMALIZED_CAMPUS},`);
};

/**
 * Classifies a ride relative to the Atria Institute of Technology campus.
 * Returns one of: 'leaving' | 'to_campus' | 'other'.
 */
export const classifyRideRoute = (ride) => {
  const fromCampus = isCampusLocation(ride?.from);
  const toCampus = isCampusLocation(ride?.to);

  if (fromCampus && !toCampus) return 'leaving';
  if (!fromCampus && toCampus) return 'to_campus';
  return 'other';
};

/**
 * Applies price/seat filters, computes category counts, filters by active category,
 * removes any duplicate ride IDs, and sorts according to sortBy.
 */
export const organizeRides = (
  rides = [],
  { maxPrice = '', minSeats = '', activeCategory = 'all', sortBy = 'default' } = {}
) => {
  // Deduplicate by _id while preserving original order
  const seenIds = new Set();
  const uniqueRides = rides.filter((ride) => {
    if (!ride || !ride._id) return true;
    if (seenIds.has(ride._id)) return false;
    seenIds.add(ride._id);
    return true;
  });

  // Apply frontend price and seat filters first so category counts stay accurate
  const filteredByControls = uniqueRides.filter((ride) => {
    if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
      if (Number(ride.pricePerSeat) > Number(maxPrice)) return false;
    }
    if (minSeats !== '' && !Number.isNaN(Number(minSeats))) {
      if (Number(ride.availableSeats) < Number(minSeats)) return false;
    }
    return true;
  });

  const categoryCounts = {
    all: filteredByControls.length,
    leaving: 0,
    to_campus: 0,
    other: 0,
  };

  for (const ride of filteredByControls) {
    const category = classifyRideRoute(ride);
    categoryCounts[category] += 1;
  }

  const categoryRides =
    activeCategory === 'all'
      ? filteredByControls
      : filteredByControls.filter((ride) => classifyRideRoute(ride) === activeCategory);

  const displayedRides = [...categoryRides].sort((a, b) => {
    if (sortBy === 'price_asc') {
      return Number(a.pricePerSeat) - Number(b.pricePerSeat);
    }
    if (sortBy === 'price_desc') {
      return Number(b.pricePerSeat) - Number(a.pricePerSeat);
    }
    if (sortBy === 'departure_asc') {
      const depA = `${a.date || ''} ${a.time || ''}`;
      const depB = `${b.date || ''} ${b.time || ''}`;
      return depA.localeCompare(depB);
    }
    if (sortBy === 'seats_desc') {
      return Number(b.availableSeats) - Number(a.availableSeats);
    }
    return 0;
  });

  return {
    uniqueRides,
    filteredByControls,
    categoryCounts,
    displayedRides,
  };
};
