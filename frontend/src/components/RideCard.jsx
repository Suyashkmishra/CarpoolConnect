import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSavedRides } from '../context/SavedRidesContext';
import { useCompareRides } from '../context/CompareRidesContext';

// Format travel duration nicely (e.g. "25 mins" or "1 hr 15 mins")
const formatDuration = (minutes) => {
  if (minutes < 60) return `${minutes} min${minutes === 1 ? '' : 's'}`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min${mins === 1 ? '' : 's'}`;
};

// Format YYYY-MM-DD locally without UTC timezone shift (falls back cleanly if unexpected)
const formatRideDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  const localDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(localDate.getTime())) return dateStr;
  return localDate.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
};

const getInitials = (name = '') => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

// Displays a modern scannable ride card (with optional smart-match compatibility info)
function RideCard({ ride, matchInfo = null }) {
  const { user } = useAuth();
  const { isRideSaved, isTogglingSave, toggleSaveRide } = useSavedRides();
  const { isRideCompared, toggleCompareRide } = useCompareRides();
  const navigate = useNavigate();
  const [saveError, setSaveError] = useState('');
  const [compareNotice, setCompareNotice] = useState('');

  const hasRouteEstimate = ride.distanceKm != null && ride.durationMinutes != null;
  const isOpen = ride.status === 'open' && ride.availableSeats > 0;
  const totalDots = Math.min(Math.max(Number(ride.totalSeats) || 0, 1), 6);
  const openDots = Math.min(Math.max(Number(ride.availableSeats) || 0, 0), totalDots);
  const saved = isRideSaved(ride._id);
  const toggling = isTogglingSave(ride._id);
  const compared = isRideCompared(ride._id);

  const handleToggleSave = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate('/login');
      return;
    }
    setSaveError('');
    const result = await toggleSaveRide(ride);
    if (!result?.ok && result?.error) {
      setSaveError(result.error);
    }
  };

  const handleToggleCompare = () => {
    setCompareNotice('');
    const result = toggleCompareRide(ride);
    if (result?.limitReached && result?.message) {
      setCompareNotice(result.message);
      setTimeout(() => setCompareNotice(''), 3500);
    }
  };

  return (
    <article
      className={`ride-card ${matchInfo ? 'ride-card-recommended' : ''} ${
        compared ? 'ride-card-comparing' : ''
      }`}
    >
      <div className="rc-body">
        {matchInfo && (
          <div className="rc-match-bar">
            <span className="match-score-pill">{matchInfo.score}% Match</span>
            {Array.isArray(matchInfo.reasons) &&
              matchInfo.reasons.map((reason) => (
                <span key={reason} className="match-reason-chip">
                  {reason}
                </span>
              ))}
          </div>
        )}

        {/* Top row: Departure time + date + status | Prominent price */}
        <div className="rc-top-row">
          <div className="rc-schedule">
            <div className="rc-time-group">
              <span className="rc-time">{ride.time}</span>
              <span className={`rc-status-pill ${isOpen ? 'rc-status-open' : 'rc-status-full'}`}>
                <span className="rc-status-dot" />
                {ride.status}
              </span>
            </div>
            <span className="rc-date">{formatRideDate(ride.date)}</span>
          </div>

          <div className="rc-top-actions">
            <div className="rc-price">
              <span className="rc-price-amount">₹{ride.pricePerSeat}</span>
              <span className="rc-price-unit">/ seat</span>
            </div>

            <button
              type="button"
              onClick={handleToggleSave}
              disabled={toggling}
              aria-pressed={saved}
              aria-label={
                !user
                  ? 'Login to save ride'
                  : saved
                  ? 'Remove from saved rides'
                  : 'Save ride'
              }
              title={
                !user
                  ? 'Login to save ride'
                  : saved
                  ? 'Remove from saved rides'
                  : 'Save ride to favourites'
              }
              className={`rc-save-btn ${saved ? 'rc-save-btn-active' : ''}`}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill={saved ? 'currentColor' : 'none'}
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </button>
          </div>
        </div>

        {saveError && <p className="rc-save-error">{saveError}</p>}

        {/* Visual Pickup -> Destination Route Timeline */}
        <div className="rc-route-timeline">
          <div className="rc-route-step">
            <span className="rc-node rc-node-origin" aria-hidden="true" />
            <div className="rc-route-text">
              <span className="rc-location" title={ride.from}>
                {ride.from}
              </span>
            </div>
          </div>

          <div className="rc-route-connector" aria-hidden="true">
            <span className="rc-route-line" />
          </div>

          <div className="rc-route-step">
            <span className="rc-node rc-node-dest" aria-hidden="true" />
            <div className="rc-route-text">
              <span className="rc-location" title={ride.to}>
                {ride.to}
              </span>
            </div>
          </div>
        </div>

        {/* Distance/Duration + Seat Availability Dots */}
        <div className="rc-insights">
          <span className="rc-distance">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="6" cy="19" r="3" />
              <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
              <circle cx="18" cy="5" r="3" />
            </svg>
            {hasRouteEstimate
              ? `~${ride.distanceKm} km · ${formatDuration(ride.durationMinutes)}`
              : 'Distance unavailable'}
          </span>

          <span className="rc-seats" title={`${ride.availableSeats} of ${ride.totalSeats} seats available`}>
            <span className="rc-seat-dots" aria-hidden="true">
              {Array.from({ length: totalDots }).map((_, idx) => (
                <span
                  key={idx}
                  className={`rc-seat-dot ${idx < openDots ? 'rc-seat-dot-open' : ''}`}
                />
              ))}
            </span>
            <span className="rc-seats-text">
              {ride.availableSeats > 0
                ? `${ride.availableSeats}/${ride.totalSeats} seats`
                : '0 seats left'}
            </span>
          </span>
        </div>
      </div>

      {/* Footer: Driver summary + Primary Details Action */}
      <div className="rc-footer">
        <div className="rc-driver">
          {ride.driver ? (
            <>
              <span className="rc-driver-avatar" aria-hidden="true">
                {getInitials(ride.driver.name)}
              </span>
              <div className="rc-driver-meta">
                <span className="rc-driver-name">{ride.driver.name}</span>
                <span className="rc-driver-usn">{ride.driver.usn}</span>
              </div>
            </>
          ) : (
            <span className="rc-driver-usn">Verified student driver</span>
          )}
        </div>

        <div className="rc-footer-actions">
          <label
            className={`rc-compare-toggle ${compared ? 'rc-compare-toggle-active' : ''}`}
            title={compared ? 'Remove from comparison' : 'Select ride to compare (max 3)'}
          >
            <input
              type="checkbox"
              checked={compared}
              onChange={handleToggleCompare}
              aria-label={`Compare ride ${ride.from} to ${ride.to}`}
            />
            <span>{compared ? 'Added' : 'Compare'}</span>
          </label>

          <Link to={`/rides/${ride._id}`} className="rc-cta">
            View Details
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </Link>
        </div>
      </div>

      {compareNotice && (
        <div className="rc-compare-limit-note" role="status">
          {compareNotice}
        </div>
      )}
    </article>
  );
}

export default RideCard;
