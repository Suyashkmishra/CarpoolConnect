import { Link, useLocation } from 'react-router-dom';
import { useCompareRides } from '../context/CompareRidesContext';

// Persistent floating bar showing currently selected rides for side-by-side comparison
function CompareTray() {
  const { pathname } = useLocation();
  const {
    selectedRides,
    selectedCount,
    maxCompare,
    limitMessage,
    dismissLimitMessage,
    removeCompareRide,
    clearCompareRides,
  } = useCompareRides();

  if (pathname === '/compare') {
    return null;
  }

  if (selectedCount === 0 && !limitMessage) {
    return null;
  }

  const canCompare = selectedCount >= 2;

  return (
    <aside className="compare-tray" aria-label="Ride comparison selection">
      <div className="compare-tray-inner">
        {limitMessage && (
          <div className="compare-tray-warning" role="alert">
            <span>{limitMessage}</span>
            <button
              type="button"
              onClick={dismissLimitMessage}
              className="compare-tray-dismiss"
              aria-label="Dismiss limit notice"
            >
              ×
            </button>
          </div>
        )}

        <div className="compare-tray-row">
          <div className="compare-tray-meta">
            <span className="compare-tray-count">
              Compare ({selectedCount}/{maxCompare})
            </span>

            <div className="compare-tray-chips">
              {selectedRides.map((ride) => (
                <span key={ride._id} className="compare-chip">
                  <span className="compare-chip-text" title={`${ride.from} → ${ride.to}`}>
                    {ride.from} → {ride.to}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeCompareRide(ride._id)}
                    className="compare-chip-remove"
                    aria-label={`Remove ${ride.from} to ${ride.to} from comparison`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="compare-tray-actions">
            {selectedCount > 0 && (
              <button
                type="button"
                onClick={clearCompareRides}
                className="btn btn-outline btn-sm"
              >
                Clear All
              </button>
            )}

            {canCompare ? (
              <Link to="/compare" className="btn btn-primary btn-sm">
                Compare Rides ({selectedCount})
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="btn btn-primary btn-sm"
                title="Select at least 2 rides to compare"
              >
                Select 2+ to Compare
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}

export default CompareTray;
