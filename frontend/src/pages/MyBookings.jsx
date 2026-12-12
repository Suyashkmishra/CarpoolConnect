import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import RideChat from '../components/RideChat';
import JourneyTracker from '../components/JourneyTracker';
import EmergencySOS from '../components/EmergencySOS';
import ReportModal from '../components/ReportModal';

function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState(null);
  const [activeChatBookingId, setActiveChatBookingId] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);

  // Load all seat requests made by the logged-in student
  const loadMyBookings = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    if (!silent) setError('');
    try {
      const res = await axios.get('/api/bookings/mine');
      setBookings(res.data);
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.message || 'Failed to load your bookings.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Load on mount and poll silently every 10s for live journey status updates
  useEffect(() => {
    loadMyBookings();
    const intervalId = setInterval(() => {
      loadMyBookings({ silent: true });
    }, 10000);

    return () => clearInterval(intervalId);
  }, []);

  // Cancel a pending or accepted booking
  const handleCancel = async (bookingId) => {
    if (cancellingId === bookingId) return;

    setError('');
    setCancellingId(bookingId);
    try {
      await axios.patch(`/api/bookings/${bookingId}/cancel`);
      await loadMyBookings();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to cancel booking.');
    } finally {
      setCancellingId(null);
    }
  };

  if (loading) {
    return (
      <div aria-busy="true" aria-label="Loading your bookings">
        <div className="page-header">
          <div>
            <h1 className="page-title">My Bookings</h1>
            <p className="page-subtitle">Track seat requests, live ride progress, and driver chats.</p>
          </div>
        </div>
        {[1, 2].map((item) => (
          <div key={item} className="skeleton-card" style={{ marginBottom: '16px' }}>
            <div className="skeleton skeleton-line skeleton-line-lg" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line skeleton-line-sm" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Bookings</h1>
          <p className="page-subtitle">Track seat requests, live ride progress, and driver chats.</p>
        </div>
        <Link to="/" className="btn btn-outline btn-sm">
          Browse Rides
        </Link>
      </div>

      {error && <div className="error-msg">{error}</div>}

      {bookings.length === 0 ? (
        <div className="empty-state">
          <h3>No bookings yet</h3>
          <p>You haven&apos;t requested any seats yet. Search available campus rides to join one.</p>
          <Link to="/" className="btn btn-primary btn-sm">
            Browse Rides
          </Link>
        </div>
      ) : (
        bookings.map((booking) => {
          const isCancelling = cancellingId === booking._id;
          const isCompletedRide = booking.ride?.journeyStatus === 'completed';

          return (
            <div
              key={booking._id}
              className={`dashboard-card ${isCompletedRide ? 'dashboard-card-completed' : ''}`}
            >
              <div className="dashboard-card-header">
                <div>
                  <h3>
                    {booking.ride ? (
                      <>
                        {booking.ride.from} <span className="ride-route-arrow">→</span>{' '}
                        {booking.ride.to}
                      </>
                    ) : (
                      'Ride removed by driver'
                    )}
                  </h3>

                  {booking.ride ? (
                    <div className="dashboard-meta-strip">
                      <span><strong>Date:</strong> {booking.ride.date}</span>
                      <span><strong>Time:</strong> {booking.ride.time}</span>
                      <span><strong>Seats:</strong> {booking.seats}</span>
                      <span>
                        <strong>Total Price:</strong> ₹{booking.seats * booking.ride.pricePerSeat}
                      </span>
                      {booking.ride.driver && (
                        <span>
                          <strong>Driver:</strong> {booking.ride.driver.name} ({booking.ride.driver.phone})
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="dashboard-meta-strip">
                      <span><strong>Seats Requested:</strong> {booking.seats}</span>
                    </div>
                  )}
                </div>

                <div className="actions-row">
                  {isCompletedRide && (
                    <span className="journey-badge journey-badge-completed">
                      Journey Completed
                    </span>
                  )}
                  <span className={`badge badge-${booking.status}`}>{booking.status}</span>
                </div>
              </div>

              {booking.ride ? (
                <JourneyTracker
                  journeyStatus={booking.ride.journeyStatus || 'upcoming'}
                  locationTracking={booking.ride.locationTracking}
                  showLiveInfo={booking.status === 'accepted'}
                />
              ) : (
                <p className="muted" style={{ marginTop: '12px' }}>
                  This ride was removed by the driver. Your booking record is preserved.
                </p>
              )}

              {booking.ride && (
                <div className="actions-row" style={{ marginTop: '12px' }}>
                  {(booking.status === 'pending' || booking.status === 'accepted') && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveChatBookingId(booking._id)}
                        className="btn btn-primary btn-sm"
                      >
                        Chat with Driver
                      </button>
                      <EmergencySOS booking={booking} ride={booking.ride} />
                      {!isCompletedRide && (
                        <button
                          onClick={() => handleCancel(booking._id)}
                          className="btn btn-danger btn-sm"
                          disabled={isCancelling}
                        >
                          {isCancelling ? 'Cancelling...' : 'Cancel Booking'}
                        </button>
                      )}
                    </>
                  )}
                  <Link to={`/rides/${booking.ride._id}`} className="btn btn-outline btn-sm">
                    View Ride
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      setReportTarget({
                        targetType: 'ride',
                        targetId: booking.ride._id,
                        targetLabel: `${booking.ride.from} → ${booking.ride.to} (${booking.ride.date})`,
                        relatedRideId: booking.ride._id,
                        relatedBookingId: booking._id,
                      })
                    }
                    className="btn btn-outline btn-sm"
                  >
                    Report Ride
                  </button>
                  {booking.ride.driver?._id && (
                    <button
                      type="button"
                      onClick={() =>
                        setReportTarget({
                          targetType: 'user',
                          targetId: booking.ride.driver._id,
                          targetLabel: `Driver: ${booking.ride.driver.name} (${booking.ride.driver.usn})`,
                          relatedRideId: booking.ride._id,
                          relatedBookingId: booking._id,
                        })
                      }
                      className="btn btn-outline btn-sm"
                    >
                      Report Driver
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}

      {activeChatBookingId && (
        <RideChat
          bookingId={activeChatBookingId}
          onClose={() => setActiveChatBookingId(null)}
        />
      )}

      {reportTarget && (
        <ReportModal
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetLabel={reportTarget.targetLabel}
          relatedRideId={reportTarget.relatedRideId || null}
          relatedBookingId={reportTarget.relatedBookingId || null}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}

export default MyBookings;
