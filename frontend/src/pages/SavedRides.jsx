import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import RideCard from '../components/RideCard';
import { useSavedRides } from '../context/SavedRidesContext';

function SavedRides() {
  const {
    savedRides,
    hiddenUnavailableCount,
    loadingSaved,
    savedError,
    refreshSavedRides,
  } = useSavedRides();

  // Refresh on page visit so rides that became completed, full, or past disappear promptly
  useEffect(() => {
    refreshSavedRides();
  }, [refreshSavedRides]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Saved Rides</h1>
          <p className="page-subtitle">
            Quick access to your bookmarked campus rides. Click the heart icon on any card to remove it.
          </p>
        </div>

        <Link to="/" className="btn btn-outline btn-sm">
          Browse All Rides
        </Link>
      </div>

      {hiddenUnavailableCount > 0 && !loadingSaved && (
        <div className="info-msg">
          {hiddenUnavailableCount} previously saved{' '}
          {hiddenUnavailableCount === 1 ? 'ride is' : 'rides are'} hidden because{' '}
          {hiddenUnavailableCount === 1 ? 'it has' : 'they have'} been completed, cancelled, filled, or passed.
        </div>
      )}

      {savedError && (
        <div className="error-msg" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <span>{savedError}</span>
          <button type="button" onClick={refreshSavedRides} className="btn btn-outline btn-sm">
            Retry
          </button>
        </div>
      )}

      {loadingSaved ? (
        <div className="rides-grid" aria-busy="true" aria-label="Loading saved rides">
          {[1, 2, 3].map((item) => (
            <div key={item} className="skeleton-ride-card">
              <div className="skeleton-row-between">
                <div className="skeleton skeleton-line" style={{ width: '42%', height: '20px' }} />
                <div className="skeleton skeleton-line" style={{ width: '22%', height: '22px' }} />
              </div>
              <div className="skeleton-route-block">
                <div className="skeleton skeleton-line" style={{ width: '78%' }} />
                <div className="skeleton skeleton-line" style={{ width: '64%' }} />
              </div>
            </div>
          ))}
        </div>
      ) : savedRides.length === 0 ? (
        <div className="empty-state-modern">
          <div className="empty-state-icon" aria-hidden="true">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          </div>
          <h3>No saved rides yet</h3>
          <p>
            Tap the heart icon on any available ride card on the Home page to bookmark it for later.
          </p>
          <Link to="/" className="btn btn-primary btn-sm">
            Explore Rides
          </Link>
        </div>
      ) : (
        <>
          <p className="muted" style={{ fontSize: '13.5px', marginBottom: '14px' }}>
            Showing {savedRides.length} available saved {savedRides.length === 1 ? 'ride' : 'rides'}
          </p>
          <div className="rides-grid">
            {savedRides.map((ride) => (
              <RideCard key={ride._id} ride={ride} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default SavedRides;
