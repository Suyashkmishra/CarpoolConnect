import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useAuth } from './AuthContext';

const SavedRidesContext = createContext();

export function SavedRidesProvider({ children }) {
  const { user } = useAuth();
  const [savedRides, setSavedRides] = useState([]);
  const [savedIds, setSavedIds] = useState([]);
  const [hiddenUnavailableCount, setHiddenUnavailableCount] = useState(0);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [savedError, setSavedError] = useState('');
  const [togglingMap, setTogglingMap] = useState({});

  const refreshSavedRides = useCallback(async () => {
    if (!user) {
      setSavedRides([]);
      setSavedIds([]);
      setHiddenUnavailableCount(0);
      setSavedError('');
      return;
    }

    setLoadingSaved(true);
    setSavedError('');
    try {
      const res = await axios.get('/api/saved-rides');
      setSavedRides(res.data.savedRides || []);
      setSavedIds(res.data.savedIds || []);
      setHiddenUnavailableCount(res.data.hiddenUnavailableCount || 0);
    } catch (err) {
      setSavedError(err.response?.data?.message || 'Failed to load saved rides.');
    } finally {
      setLoadingSaved(false);
    }
  }, [user]);

  // Load saved rides on login / reload and reset immediately on logout
  useEffect(() => {
    refreshSavedRides();
  }, [user?.id, refreshSavedRides]);

  const savedIdSet = useMemo(() => new Set(savedIds.map(String)), [savedIds]);

  const isRideSaved = useCallback(
    (rideId) => Boolean(rideId && savedIdSet.has(String(rideId))),
    [savedIdSet]
  );

  const isTogglingSave = useCallback(
    (rideId) => Boolean(rideId && togglingMap[String(rideId)]),
    [togglingMap]
  );

  // Toggle saved state in MongoDB without modifying any booking or ride seat count
  const toggleSaveRide = useCallback(
    async (rideOrId) => {
      if (!user) {
        return { ok: false, requiresAuth: true };
      }

      const rideObj = typeof rideOrId === 'object' && rideOrId !== null ? rideOrId : null;
      const rideId = String(rideObj ? rideObj._id : rideOrId || '');
      if (!rideId || togglingMap[rideId]) {
        return { ok: false, busy: true };
      }

      const currentlySaved = savedIdSet.has(rideId);
      setTogglingMap((prev) => ({ ...prev, [rideId]: true }));

      try {
        if (currentlySaved) {
          await axios.delete(`/api/saved-rides/${rideId}`);
          setSavedIds((prev) => prev.filter((id) => String(id) !== rideId));
          setSavedRides((prev) => prev.filter((r) => String(r._id) !== rideId));
          return { ok: true, saved: false };
        }

        const res = await axios.post(`/api/saved-rides/${rideId}`);
        const savedRide = res.data.ride || rideObj;
        setSavedIds((prev) => (prev.includes(rideId) ? prev : [rideId, ...prev]));
        if (savedRide && savedRide._id) {
          setSavedRides((prev) => {
            const exists = prev.some((r) => String(r._id) === rideId);
            return exists ? prev : [savedRide, ...prev];
          });
        }
        return { ok: true, saved: true };
      } catch (err) {
        const message = err.response?.data?.message || 'Could not update saved ride.';
        if (!currentlySaved && message.toLowerCase().includes('already saved')) {
          setSavedIds((prev) => (prev.includes(rideId) ? prev : [rideId, ...prev]));
          return { ok: true, saved: true };
        }
        if (currentlySaved && err.response?.status === 404) {
          setSavedIds((prev) => prev.filter((id) => String(id) !== rideId));
          setSavedRides((prev) => prev.filter((r) => String(r._id) !== rideId));
          return { ok: true, saved: false };
        }
        return { ok: false, error: message };
      } finally {
        setTogglingMap((prev) => {
          const next = { ...prev };
          delete next[rideId];
          return next;
        });
      }
    },
    [user, savedIdSet, togglingMap]
  );

  return (
    <SavedRidesContext.Provider
      value={{
        savedRides,
        savedIds,
        hiddenUnavailableCount,
        loadingSaved,
        savedError,
        isRideSaved,
        isTogglingSave,
        toggleSaveRide,
        refreshSavedRides,
      }}
    >
      {children}
    </SavedRidesContext.Provider>
  );
}

export function useSavedRides() {
  return useContext(SavedRidesContext);
}
