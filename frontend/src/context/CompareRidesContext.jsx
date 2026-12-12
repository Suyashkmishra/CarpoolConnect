import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { MAX_COMPARE_RIDES, sanitizeRideForComparison } from '../utils/compareRides';

const STORAGE_KEY = 'carpool_compare_rides_v1';

const loadStoredRides = () => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const valid = [];
    for (const item of parsed) {
      const sanitized = sanitizeRideForComparison(item);
      if (sanitized && !seen.has(sanitized._id)) {
        seen.add(sanitized._id);
        valid.push(sanitized);
      }
      if (valid.length >= MAX_COMPARE_RIDES) break;
    }
    return valid;
  } catch {
    return [];
  }
};

const CompareRidesContext = createContext();

export function CompareRidesProvider({ children }) {
  const [selectedRides, setSelectedRides] = useState(loadStoredRides);
  const [limitMessage, setLimitMessage] = useState('');
  const [refreshingCompare, setRefreshingCompare] = useState(false);

  // Sync comparison selection in sessionStorage so /compare survives reloads cleanly
  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(selectedRides));
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedRides]);

  // Clear limit warning automatically once a slot opens up or after a few seconds
  useEffect(() => {
    if (!limitMessage) return undefined;
    const timer = setTimeout(() => setLimitMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [limitMessage]);

  const selectedIdSet = useMemo(
    () => new Set(selectedRides.map((r) => String(r._id))),
    [selectedRides]
  );

  const isRideCompared = useCallback(
    (rideId) => Boolean(rideId && selectedIdSet.has(String(rideId))),
    [selectedIdSet]
  );

  const removeCompareRide = useCallback((rideId) => {
    const targetId = String(rideId || '');
    if (!targetId) return;
    setLimitMessage('');
    setSelectedRides((prev) => prev.filter((r) => String(r._id) !== targetId));
  }, []);

  const clearCompareRides = useCallback(() => {
    setLimitMessage('');
    setSelectedRides([]);
  }, []);

  const toggleCompareRide = useCallback(
    (ride) => {
      const sanitized = sanitizeRideForComparison(ride);
      if (!sanitized) return { ok: false };

      const exists = selectedIdSet.has(sanitized._id);
      if (exists) {
        setLimitMessage('');
        setSelectedRides((prev) => prev.filter((r) => String(r._id) !== sanitized._id));
        return { ok: true, selected: false };
      }

      if (selectedRides.length >= MAX_COMPARE_RIDES) {
        const msg = `You can compare up to ${MAX_COMPARE_RIDES} rides at a time. Remove one before adding another.`;
        setLimitMessage(msg);
        return { ok: false, limitReached: true, message: msg };
      }

      setLimitMessage('');
      setSelectedRides((prev) => {
        if (prev.some((r) => String(r._id) === sanitized._id)) return prev;
        if (prev.length >= MAX_COMPARE_RIDES) return prev;
        return [...prev, sanitized];
      });
      return { ok: true, selected: true };
    },
    [selectedIdSet, selectedRides.length]
  );

  // Refresh already-selected ride records using existing public ride API (handles deleted/updated rides safely)
  const refreshComparedRides = useCallback(async () => {
    if (selectedRides.length === 0) return;
    setRefreshingCompare(true);
    try {
      const results = await Promise.allSettled(
        selectedRides.map((r) => axios.get(`/api/rides/${r._id}`))
      );
      const nextRides = [];
      const seen = new Set();

      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value?.data) {
          const clean = sanitizeRideForComparison(res.value.data);
          if (clean && !seen.has(clean._id)) {
            seen.add(clean._id);
            nextRides.push(clean);
          }
        } else if (res.status === 'rejected') {
          const status = res.reason?.response?.status;
          // Drop rides that were deleted (404), preserve existing data on transient network errors
          if (status !== 404) {
            const fallback = selectedRides[idx];
            if (fallback && !seen.has(fallback._id)) {
              seen.add(fallback._id);
              nextRides.push(fallback);
            }
          }
        }
      });

      setSelectedRides(nextRides);
    } finally {
      setRefreshingCompare(false);
    }
  }, [selectedRides.map((r) => r._id).join(',')]);

  return (
    <CompareRidesContext.Provider
      value={{
        selectedRides,
        selectedCount: selectedRides.length,
        maxCompare: MAX_COMPARE_RIDES,
        limitMessage,
        refreshingCompare,
        dismissLimitMessage: () => setLimitMessage(''),
        isRideCompared,
        toggleCompareRide,
        removeCompareRide,
        clearCompareRides,
        refreshComparedRides,
      }}
    >
      {children}
    </CompareRidesContext.Provider>
  );
}

export function useCompareRides() {
  return useContext(CompareRidesContext);
}
