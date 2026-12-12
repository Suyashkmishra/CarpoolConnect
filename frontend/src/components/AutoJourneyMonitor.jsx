import { useEffect, useRef, useState } from 'react';
import axios from 'axios';

const SEND_INTERVAL_MS = 8000;

/**
 * Consent-based browser geolocation monitor for drivers.
 * Watches foreground GPS only while enabled and active, detects departure/arrival via backend geofences,
 * and exposes honest fallback handling if permission is denied, GPS is inaccurate, or network drops.
 */
function AutoJourneyMonitor({ ride, onRideUpdated }) {
  const currentJourney = ride?.journeyStatus || 'upcoming';
  const isCompleted = currentJourney === 'completed';
  const isDeleting = ride?.status === 'deleting';
  const tracking = ride?.locationTracking || {};

  const [isWatching, setIsWatching] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [localStatus, setLocalStatus] = useState('');
  const [localError, setLocalError] = useState('');
  const [confirmingArrival, setConfirmingArrival] = useState(false);

  const watchIdRef = useRef(null);
  const lastSentAtRef = useRef(0);
  const sendingRef = useRef(false);

  const stopWatch = () => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsWatching(false);
  };

  // Monitor browser connectivity state cleanly
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setLocalError('');
    };
    const handleOffline = () => {
      setIsOnline(false);
      setLocalError('Internet connection lost. Live updates will resume once back online.');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Stop tracking automatically if ride becomes completed or deleted, or when component unmounts
  useEffect(() => {
    if (isCompleted || isDeleting) {
      stopWatch();
    }
  }, [isCompleted, isDeleting]);

  useEffect(() => {
    return () => {
      stopWatch();
    };
  }, []);

  const reportTrackingState = async (payload) => {
    try {
      const res = await axios.patch(`/api/rides/${ride._id}/tracking-state`, payload);
      if (res.data?.ride && onRideUpdated) {
        onRideUpdated(res.data.ride);
      }
    } catch {
      // Non-fatal UI sync
    }
  };

  const handleEnableTracking = () => {
    setLocalError('');
    setLocalStatus('');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocalError('GPS / Geolocation is not supported by this browser.');
      reportTrackingState({
        isSharing: false,
        permissionState: 'unavailable',
        statusNote: 'Geolocation API not supported in driver browser.',
      });
      return;
    }

    if (watchIdRef.current !== null) return;

    setLocalStatus('Requesting location permission...');
    setIsWatching(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (position) => {
        const nowMs = Date.now();
        if (nowMs - lastSentAtRef.current < SEND_INTERVAL_MS || sendingRef.current) {
          return;
        }
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          return;
        }

        const { latitude, longitude, accuracy } = position.coords;
        lastSentAtRef.current = nowMs;
        sendingRef.current = true;
        setLocalError('');

        try {
          const res = await axios.post(`/api/rides/${ride._id}/location`, {
            lat: latitude,
            lon: longitude,
            accuracy,
          });
          if (res.data?.ride && onRideUpdated) {
            onRideUpdated(res.data.ride, res.data);
          }
          if (res.data?.ignored) {
            setLocalStatus(res.data.reason || 'Monitoring location...');
          } else {
            setLocalStatus(res.data?.ride?.locationTracking?.statusNote || 'Live location updated.');
          }
          if (res.data?.ride?.journeyStatus === 'completed') {
            stopWatch();
          }
        } catch (err) {
          setLocalError(err.response?.data?.message || 'Failed to sync live location.');
        } finally {
          sendingRef.current = false;
        }
      },
      (geoErr) => {
        stopWatch();
        if (geoErr.code === 1) {
          setLocalError(
            'Location permission denied. Enable location access in browser settings to auto-detect departure and arrival.'
          );
          reportTrackingState({
            isSharing: false,
            permissionState: 'denied',
          });
        } else {
          setLocalError(
            'Unable to read GPS signal right now. Try again in an open area or check device location settings.'
          );
          reportTrackingState({
            isSharing: false,
            permissionState: 'unavailable',
          });
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      }
    );
  };

  const handlePauseTracking = () => {
    stopWatch();
    setLocalStatus('Location sharing paused.');
    reportTrackingState({
      isSharing: false,
      permissionState: tracking.permissionState === 'denied' ? 'denied' : 'granted',
      statusNote: 'Driver paused live location sharing.',
    });
  };

  const handleConfirmArrivalFallback = async () => {
    if (confirmingArrival) return;
    if (
      !window.confirm(
        'Confirm destination arrival? Use this only if automatic GPS arrival confirmation was unavailable after reaching your destination.'
      )
    ) {
      return;
    }

    setConfirmingArrival(true);
    setLocalError('');
    try {
      const res = await axios.post(`/api/rides/${ride._id}/confirm-arrival`);
      stopWatch();
      if (res.data?.ride && onRideUpdated) {
        onRideUpdated(res.data.ride, res.data);
      }
      setLocalStatus('Arrival confirmed and journey completed.');
    } catch (err) {
      setLocalError(err.response?.data?.message || 'Could not confirm arrival.');
    } finally {
      setConfirmingArrival(false);
    }
  };

  if (isDeleting || isCompleted) {
    return null;
  }

  const isActiveTrip = currentJourney === 'started' || currentJourney === 'in_progress';
  const showArrivalFallback =
    isActiveTrip &&
    (tracking.arrivalPending ||
      !isWatching ||
      !isOnline ||
      tracking.permissionState === 'denied' ||
      tracking.permissionState === 'unavailable');

  return (
    <div className="auto-monitor-box">
      <div className="auto-monitor-top">
        <div>
          <strong style={{ fontSize: '13.5px', color: 'var(--navy-900)' }}>
            Automatic Journey Detection
          </strong>
          <p className="muted" style={{ fontSize: '12.5px', marginTop: '2px' }}>
            Uses browser GPS while this tab stays open to detect departure and arrival automatically.
            Background GPS pauses if you close the browser or lock your phone.
          </p>
        </div>

        <span
          className={`monitor-pill ${
            isWatching && isOnline
              ? 'monitor-pill-active'
              : tracking.permissionState === 'denied' || tracking.permissionState === 'unavailable'
              ? 'monitor-pill-warn'
              : 'monitor-pill-idle'
          }`}
        >
          {isWatching && isOnline
            ? 'Location Sharing Active'
            : !isOnline
            ? 'Offline'
            : tracking.permissionState === 'denied'
            ? 'GPS Denied'
            : tracking.permissionState === 'unavailable'
            ? 'GPS Unavailable'
            : 'Sharing Off'}
        </span>
      </div>

      {(tracking.statusNote || localStatus) && !localError && (
        <p className="muted" style={{ fontSize: '12.5px', marginTop: '8px' }}>
          {localStatus || tracking.statusNote}
        </p>
      )}

      {localError && (
        <div className="warning-msg" style={{ marginTop: '8px', marginBottom: 0 }}>
          {localError}
        </div>
      )}

      <div className="actions-row" style={{ marginTop: '10px' }}>
        {!isWatching ? (
          <button
            type="button"
            onClick={handleEnableTracking}
            className="btn btn-primary btn-sm"
          >
            Enable Live Journey Tracking
          </button>
        ) : (
          <button
            type="button"
            onClick={handlePauseTracking}
            className="btn btn-outline btn-sm"
          >
            Pause Location Sharing
          </button>
        )}

        {showArrivalFallback && (
          <button
            type="button"
            onClick={handleConfirmArrivalFallback}
            className="btn btn-success btn-sm"
            disabled={confirmingArrival}
          >
            {confirmingArrival ? 'Confirming...' : 'Confirm Arrival (GPS Unavailable)'}
          </button>
        )}
      </div>
    </div>
  );
}

export default AutoJourneyMonitor;
