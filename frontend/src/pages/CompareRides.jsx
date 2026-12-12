import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useCompareRides } from '../context/CompareRidesContext';
import {
  formatCompareDuration,
  getComparisonHighlights,
} from '../utils/compareRides';

const formatCompareDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return 'N/A';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  const localDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(localDate.getTime())) return dateStr;
  return localDate.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

function CompareRides() {
  const {
    selectedRides,
    selectedCount,
    removeCompareRide,
    clearCompareRides,
    refreshComparedRides,
    refreshingCompare,
  } = useCompareRides();

  useEffect(() => {
    refreshComparedRides();
  }, [refreshComparedRides]);

  const { lowestPriceIds, shortestDurationIds } = getComparisonHighlights(selectedRides);

  return (
    <div>
      <Link to="/" className="back-link">
        ← Back to all rides
      </Link>

      <div className="page-header">
        <div>
          <h1 className="page-title">Compare Rides</h1>
          <p className="page-subtitle">
            Side-by-side comparison of selected rides (informational only — select up to 3 rides).
          </p>
        </div>

        {selectedCount > 0 && (
          <div className="actions-row">
            <Link to="/" className="btn btn-outline btn-sm">
              Browse Rides
            </Link>
            <button
              type="button"
              onClick={clearCompareRides}
              className="btn btn-danger btn-sm"
            >
              Clear All
            </button>
          </div>
        )}
      </div>

      {refreshingCompare && selectedCount > 0 && (
        <p className="muted" style={{ fontSize: '13px', marginBottom: '12px' }}>
          Refreshing live ride details...
        </p>
      )}

      {selectedCount === 0 ? (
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
              <rect x="3" y="4" width="7" height="16" rx="1.5" />
              <rect x="14" y="4" width="7" height="16" rx="1.5" />
            </svg>
          </div>
          <h3>No rides selected to compare</h3>
          <p>
            Select 2 or 3 rides using the Compare checkbox on any ride card to view fares, departure
            times, seats, and route distances side by side.
          </p>
          <Link to="/" className="btn btn-primary btn-sm">
            Explore Available Rides
          </Link>
        </div>
      ) : (
        <>
          {selectedCount === 1 && (
            <div className="info-msg">
              Only 1 ride is selected. Pick at least 1 more ride from{' '}
              <Link to="/" style={{ fontWeight: 700 }}>
                Available Rides
              </Link>{' '}
              to compare side by side.
            </div>
          )}

          {/* Desktop & Tablet Side-by-Side Comparison Table */}
          <div className="compare-desktop-wrap">
            <div className="compare-table-card">
              <table className="compare-table">
                <thead>
                  <tr>
                    <th scope="col" className="compare-attr-col">
                      Attribute
                    </th>
                    {selectedRides.map((ride) => (
                      <th key={ride._id} scope="col" className="compare-ride-col">
                        <div className="compare-col-head">
                          <div className="compare-col-route">
                            {ride.from} <span className="ride-route-arrow">→</span> {ride.to}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeCompareRide(ride._id)}
                            className="compare-remove-btn"
                          >
                            Remove
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Driver Name</th>
                    {selectedRides.map((ride) => (
                      <td key={ride._id}>{ride.driverName || 'Verified Driver'}</td>
                    ))}
                  </tr>

                  <tr>
                    <th scope="row">Source</th>
                    {selectedRides.map((ride) => (
                      <td key={ride._id}>{ride.from}</td>
                    ))}
                  </tr>

                  <tr>
                    <th scope="row">Destination</th>
                    {selectedRides.map((ride) => (
                      <td key={ride._id}>{ride.to}</td>
                    ))}
                  </tr>

                  <tr>
                    <th scope="row">Departure Date &amp; Time</th>
                    {selectedRides.map((ride) => (
                      <td key={ride._id}>
                        <div>{formatCompareDate(ride.date)}</div>
                        <div className="muted" style={{ fontSize: '12.5px' }}>
                          {ride.time}
                        </div>
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <th scope="row">Price per Seat</th>
                    {selectedRides.map((ride) => {
                      const isBestPrice = lowestPriceIds.has(String(ride._id));
                      return (
                        <td
                          key={ride._id}
                          className={isBestPrice ? 'compare-cell-best' : undefined}
                        >
                          <div className="compare-value-stack">
                            <strong style={{ fontSize: '16px', color: 'var(--navy-900)' }}>
                              {ride.pricePerSeat != null ? `₹${ride.pricePerSeat}` : 'Unavailable'}
                            </strong>
                            {isBestPrice && (
                              <span className="compare-best-badge compare-best-price">
                                Lowest Price
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <th scope="row">Available Seats</th>
                    {selectedRides.map((ride) => (
                      <td key={ride._id}>
                        {ride.availableSeats} / {ride.totalSeats} seats
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <th scope="row">Estimated Distance</th>
                    {selectedRides.map((ride) => (
                      <td key={ride._id}>
                        {ride.distanceKm != null ? (
                          `~${ride.distanceKm} km`
                        ) : (
                          <span className="muted">Unavailable</span>
                        )}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <th scope="row">Estimated Duration</th>
                    {selectedRides.map((ride) => {
                      const formatted = formatCompareDuration(ride.durationMinutes);
                      const isShortest = shortestDurationIds.has(String(ride._id));
                      return (
                        <td
                          key={ride._id}
                          className={isShortest ? 'compare-cell-best' : undefined}
                        >
                          <div className="compare-value-stack">
                            {formatted ? (
                              <span>~{formatted}</span>
                            ) : (
                              <span className="muted">Unavailable</span>
                            )}
                            {isShortest && (
                              <span className="compare-best-badge compare-best-duration">
                                Shortest Duration
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <th scope="row">Ride Status</th>
                    {selectedRides.map((ride) => (
                      <td key={ride._id}>
                        <div className="actions-row">
                          <span className={`badge badge-${ride.status}`}>{ride.status}</span>
                          {ride.journeyStatus && ride.journeyStatus !== 'upcoming' && (
                            <span className="badge badge-pending">
                              {ride.journeyStatus.replace(/_/g, ' ')}
                            </span>
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <th scope="row">Details</th>
                    {selectedRides.map((ride) => (
                      <td key={ride._id}>
                        <Link to={`/rides/${ride._id}`} className="btn btn-primary btn-sm">
                          View Ride
                        </Link>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Stacked Comparison Cards */}
          <div className="compare-mobile-list">
            {selectedRides.map((ride) => {
              const isBestPrice = lowestPriceIds.has(String(ride._id));
              const isShortest = shortestDurationIds.has(String(ride._id));
              const formattedDuration = formatCompareDuration(ride.durationMinutes);

              return (
                <article key={ride._id} className="compare-mobile-card">
                  <div className="compare-mobile-head">
                    <div>
                      <div className="compare-col-route">
                        {ride.from} <span className="ride-route-arrow">→</span> {ride.to}
                      </div>
                      <div className="muted" style={{ fontSize: '12.5px', marginTop: '2px' }}>
                        Driver: {ride.driverName || 'Verified Driver'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCompareRide(ride._id)}
                      className="compare-remove-btn"
                    >
                      Remove
                    </button>
                  </div>

                  {(isBestPrice || isShortest) && (
                    <div className="actions-row" style={{ marginBottom: '10px' }}>
                      {isBestPrice && (
                        <span className="compare-best-badge compare-best-price">Lowest Price</span>
                      )}
                      {isShortest && (
                        <span className="compare-best-badge compare-best-duration">
                          Shortest Duration
                        </span>
                      )}
                    </div>
                  )}

                  <dl className="compare-mobile-grid">
                    <div>
                      <dt>Departure</dt>
                      <dd>
                        {formatCompareDate(ride.date)} · {ride.time}
                      </dd>
                    </div>
                    <div>
                      <dt>Price / Seat</dt>
                      <dd>{ride.pricePerSeat != null ? `₹${ride.pricePerSeat}` : 'Unavailable'}</dd>
                    </div>
                    <div>
                      <dt>Seats</dt>
                      <dd>
                        {ride.availableSeats} / {ride.totalSeats}
                      </dd>
                    </div>
                    <div>
                      <dt>Distance</dt>
                      <dd>{ride.distanceKm != null ? `~${ride.distanceKm} km` : 'Unavailable'}</dd>
                    </div>
                    <div>
                      <dt>Duration</dt>
                      <dd>{formattedDuration ? `~${formattedDuration}` : 'Unavailable'}</dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>
                        <span className={`badge badge-${ride.status}`}>{ride.status}</span>
                      </dd>
                    </div>
                  </dl>

                  <div className="actions-row" style={{ marginTop: '12px' }}>
                    <Link to={`/rides/${ride._id}`} className="btn btn-primary btn-sm">
                      View Ride
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export default CompareRides;
