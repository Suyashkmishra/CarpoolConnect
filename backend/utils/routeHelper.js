// Free route estimation using OpenStreetMap Nominatim (geocoding) + OSRM (driving route)
// Respects Nominatim's 1 request/second policy with a sequential queue and versioned in-memory caching.

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const OSRM_URL = 'https://router.project-osrm.org/route/v1/driving';
const USER_AGENT = 'CarpoolConnect/1.0 (Smart Campus Ride Sharing College Project)';
const REQUEST_TIMEOUT_MS = 5000;
const NOMINATIM_MIN_GAP_MS = 1100;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_CACHE_ENTRIES = 500;
const CACHE_VERSION = 'v2';

// Plausible geographic bounds for Bengaluru metropolitan area
const BENGALURU_BOUNDS = {
  minLat: 12.7,
  maxLat: 13.25,
  minLon: 77.35,
  maxLon: 77.88,
};
const BENGALURU_VIEWBOX = `${BENGALURU_BOUNDS.minLon},${BENGALURU_BOUNDS.maxLat},${BENGALURU_BOUNDS.maxLon},${BENGALURU_BOUNDS.minLat}`;

const geocodeCache = new Map();
const routeCache = new Map();
const routeDetailsCache = new Map();

let lastNominatimCallAt = 0;
let nominatimQueue = Promise.resolve();

const debugLog = (...args) => {
  if (process.env.DEBUG_ROUTE === 'true') {
    console.log('[routeHelper]', ...args);
  }
};

// Helper to store in bounded Map cache with timestamp
const setBoundedCache = (cache, key, value) => {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(key, { value, cachedAt: Date.now() });
};

const getCachedValue = (cache, key) => {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
};

const getCachedCoords = (placeText) => {
  const normalized = (placeText || '').trim().toLowerCase();
  if (!normalized) return undefined;
  const cached = getCachedValue(geocodeCache, `${CACHE_VERSION}::${normalized}`);
  if (!cached) return cached;
  return { lat: cached.lat, lon: cached.lon };
};

// Haversine straight-line distance in kilometres between two { lat, lon } points
const haversineKm = (a, b) => {
  if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(a.lon) || !Number.isFinite(b.lat) || !Number.isFinite(b.lon)) {
    return Infinity;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

const clearRouteCache = () => {
  geocodeCache.clear();
  routeCache.clear();
  routeDetailsCache.clear();
};

// Serialize Nominatim requests so at most 1 request per second is ever sent
const scheduleNominatimFetch = (task) => {
  const run = nominatimQueue.then(async () => {
    const elapsed = Date.now() - lastNominatimCallAt;
    if (elapsed < NOMINATIM_MIN_GAP_MS) {
      await new Promise((resolve) => setTimeout(resolve, NOMINATIM_MIN_GAP_MS - elapsed));
    }
    lastNominatimCallAt = Date.now();
    return task();
  });

  // Keep queue healthy even if one task rejects
  nominatimQueue = run.catch(() => {});
  return run;
};

const isWithinBengaluruBounds = (lat, lon) => {
  return (
    lat >= BENGALURU_BOUNDS.minLat &&
    lat <= BENGALURU_BOUNDS.maxLat &&
    lon >= BENGALURU_BOUNDS.minLon &&
    lon <= BENGALURU_BOUNDS.maxLon
  );
};

const parseValidIndianResult = (item, requireBengaluruBounds) => {
  if (!item) return null;

  const countryCode = item.address?.country_code?.toLowerCase();
  if (countryCode !== 'in') {
    return null;
  }

  const lat = Number(item.lat);
  const lon = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  if (requireBengaluruBounds && !isWithinBengaluruBounds(lat, lon)) {
    return null;
  }

  return {
    lat,
    lon,
    displayName: item.display_name || '',
    placeClass: item.class || '',
    placeType: item.type || '',
  };
};

// Perform a rate-limited Nominatim search restricted to India
const queryNominatim = async (queryText, { useBengaluruViewbox = false, limit = 1 } = {}) => {
  return scheduleNominatimFetch(async () => {
    const params = new URLSearchParams({
      format: 'json',
      limit: String(limit),
      countrycodes: 'in',
      addressdetails: '1',
      q: queryText,
    });
    if (useBengaluruViewbox) {
      params.set('viewbox', BENGALURU_VIEWBOX);
    }

    const url = `${NOMINATIM_URL}?${params.toString()}`;
    debugLog('Nominatim URL:', url);

    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  });
};

// Convert a place name string into { lat, lon, displayName } or null if not found / unreliable
const geocodeLocation = async (placeText) => {
  const trimmed = (placeText || '').trim();
  const normalized = trimmed.toLowerCase();
  if (!normalized) return null;

  const cacheKey = `${CACHE_VERSION}::${normalized}`;
  const cached = getCachedValue(geocodeCache, cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  try {
    // Map campus name to OpenStreetMap's indexed campus name when Nominatim doesn't index "Atria Institute of Technology"
    const effectiveInput = /^atria\s+institute(\s+of\s+technology)?(\s*,.*)?$/i.test(trimmed)
      ? 'Atria University, Hebbal, Bengaluru, Karnataka, India'
      : trimmed;

    const mentionsBengaluru = /\b(bengaluru|bangalore)\b/i.test(effectiveInput);
    const hasRegionQualifier = effectiveInput.includes(',') || /\b(karnataka|india)\b/i.test(effectiveInput);

    let resolved = null;

    if (mentionsBengaluru) {
      // Input explicitly specifies Bengaluru/Bangalore: use Bengaluru viewbox and enforce Bengaluru bounds
      const query = /\b(karnataka|india)\b/i.test(effectiveInput)
        ? effectiveInput
        : `${effectiveInput}, Karnataka, India`;
      const results = await queryNominatim(query, { useBengaluruViewbox: true, limit: 3 });
      for (const item of results) {
        resolved = parseValidIndianResult(item, true);
        if (resolved) break;
      }
    } else if (hasRegionQualifier) {
      // Input specifies another city/state/country qualifier (e.g. "Mysuru, Karnataka")
      const results = await queryNominatim(effectiveInput, { useBengaluruViewbox: false, limit: 3 });
      for (const item of results) {
        resolved = parseValidIndianResult(item, false);
        if (resolved) break;
      }
    } else {
      // Short plain name without city (e.g. "rt nagar", "Majestic", "Mysuru"):
      // First check if it directly matches an Indian city/town/administrative boundary
      const directResults = await queryNominatim(effectiveInput, { useBengaluruViewbox: false, limit: 3 });
      const cityMatch = directResults.find((item) => {
        const isMajorPlace =
          item.class === 'boundary' ||
          (item.class === 'place' && ['city', 'town', 'district', 'state'].includes(item.type));
        return isMajorPlace && parseValidIndianResult(item, false);
      });

      if (cityMatch) {
        resolved = parseValidIndianResult(cityMatch, false);
      } else {
        // Treat as a local Bengaluru area/landmark and validate Bengaluru bounds
        const localQuery = `${effectiveInput}, Bengaluru, Karnataka, India`;
        const localResults = await queryNominatim(localQuery, { useBengaluruViewbox: true, limit: 3 });
        for (const item of localResults) {
          resolved = parseValidIndianResult(item, true);
          if (resolved) break;
        }
      }
    }

    debugLog('Geocode result:', trimmed, '->', resolved);
    setBoundedCache(geocodeCache, cacheKey, resolved);
    return resolved;
  } catch (err) {
    debugLog('Geocode error:', trimmed, err.message);
    return null;
  }
};

// Fetch full route details (distance, duration, pickup/destination coords, and Leaflet [lat, lon] polyline)
const getRouteDetails = async (fromText, toText) => {
  const fromTrimmed = (fromText || '').trim();
  const toTrimmed = (toText || '').trim();
  const fromKey = fromTrimmed.toLowerCase();
  const toKey = toTrimmed.toLowerCase();

  const emptyResult = {
    distanceKm: null,
    durationMinutes: null,
    pickup: null,
    destination: null,
    polyline: null,
  };

  if (!fromKey || !toKey || fromKey === toKey) {
    return emptyResult;
  }

  const routeKey = `${CACHE_VERSION}::${fromKey}::${toKey}`;
  const cachedDetails = getCachedValue(routeDetailsCache, routeKey);
  if (cachedDetails !== undefined) {
    return cachedDetails;
  }

  try {
    debugLog('Fetching full route details for:', { from: fromTrimmed, to: toTrimmed });

    // Geocode sequentially (never concurrently) to respect Nominatim's 1 req/sec limit
    const fromCoords = await geocodeLocation(fromTrimmed);
    if (!fromCoords) {
      setBoundedCache(routeDetailsCache, routeKey, emptyResult);
      setBoundedCache(routeCache, routeKey, { distanceKm: null, durationMinutes: null });
      return emptyResult;
    }

    const toCoords = await geocodeLocation(toTrimmed);
    if (!toCoords) {
      setBoundedCache(routeDetailsCache, routeKey, emptyResult);
      setBoundedCache(routeCache, routeKey, { distanceKm: null, durationMinutes: null });
      return emptyResult;
    }

    // OSRM requires longitude,latitude coordinate order
    const osrmCoords = `${fromCoords.lon},${fromCoords.lat};${toCoords.lon},${toCoords.lat}`;
    const osrmEndpoint = `${OSRM_URL}/${osrmCoords}?overview=full&geometries=geojson`;
    debugLog('OSRM route details request:', osrmEndpoint);

    const res = await fetch(osrmEndpoint, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      return emptyResult;
    }

    const data = await res.json();
    const route = data?.code === 'Ok' && Array.isArray(data.routes) ? data.routes[0] : null;
    debugLog('OSRM response:', {
      code: data?.code,
      distanceMeters: route?.distance,
      durationSeconds: route?.duration,
      geometryPoints: route?.geometry?.coordinates?.length || 0,
    });

    if (
      !route ||
      !Number.isFinite(route.distance) ||
      !Number.isFinite(route.duration) ||
      route.distance < 0 ||
      route.duration < 0
    ) {
      return emptyResult;
    }

    const rawCoords =
      route.geometry?.type === 'LineString' && Array.isArray(route.geometry.coordinates)
        ? route.geometry.coordinates
        : [];

    // Convert OSRM [longitude, latitude] coordinates to Leaflet [latitude, longitude]
    const polyline = rawCoords
      .filter((pair) => Array.isArray(pair) && pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]))
      .map(([lon, lat]) => [lat, lon]);

    if (polyline.length < 2) {
      return emptyResult;
    }

    const distanceKm = Math.round((route.distance / 1000) * 10) / 10;
    const durationMinutes = Math.max(1, Math.round(route.duration / 60));

    if (!Number.isFinite(distanceKm) || !Number.isFinite(durationMinutes)) {
      return emptyResult;
    }

    const details = {
      distanceKm,
      durationMinutes,
      pickup: {
        lat: fromCoords.lat,
        lon: fromCoords.lon,
        label: fromTrimmed,
        displayName: fromCoords.displayName,
      },
      destination: {
        lat: toCoords.lat,
        lon: toCoords.lon,
        label: toTrimmed,
        displayName: toCoords.displayName,
      },
      polyline,
    };

    setBoundedCache(routeDetailsCache, routeKey, details);
    setBoundedCache(routeCache, routeKey, { distanceKm, durationMinutes });
    return details;
  } catch (err) {
    debugLog('Route details error:', err.message);
    return emptyResult;
  }
};

// Estimate driving distance (km) and duration (minutes) between two place strings
const estimateRoute = async (fromText, toText) => {
  const fromKey = (fromText || '').trim().toLowerCase();
  const toKey = (toText || '').trim().toLowerCase();

  if (!fromKey || !toKey || fromKey === toKey) {
    return { distanceKm: null, durationMinutes: null };
  }

  const routeKey = `${CACHE_VERSION}::${fromKey}::${toKey}`;
  const cachedRoute = getCachedValue(routeCache, routeKey);
  if (cachedRoute !== undefined) {
    return cachedRoute;
  }

  const details = await getRouteDetails(fromText, toText);
  return {
    distanceKm: details.distanceKm,
    durationMinutes: details.durationMinutes,
  };
};

module.exports = {
  estimateRoute,
  getRouteDetails,
  geocodeLocation,
  getCachedCoords,
  haversineKm,
  clearRouteCache,
};
