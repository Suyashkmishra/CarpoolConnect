import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import RideChat from '../components/RideChat';
import JourneyTracker, { getJourneyStageLabel } from '../components/JourneyTracker';
import AutoJourneyMonitor from '../components/AutoJourneyMonitor';
import ReportModal from '../components/ReportModal';

function MyRides() {
  const [rides, setRides] = useState([]);
  // Stores booking requests per rideId: { [rideId]: [...] }
  const [bookingsByRide, setBookingsByRide] = useState({});
  const [bookingErrorsByRide, setBookingErrorsByRide] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingRideId, setDeletingRideId] = useState(null);
  const [busyBooking, setBusyBooking] = useState(null);
  const [activeChatBookingId, setActiveChatBookingId] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);

  // Load driver's rides and the booking requests for each ride in parallel
  const loadMyRides = async () => {
    setLoading(true);
    setError('');
    try {
      const ridesRes = await axios.get('/api/rides/mine');
      const myRides = ridesRes.data;
      setRides(myRides);

      const results = await Promise.all(
        myRides.map(async (ride) => {
          try {
            const bookingsRes = await axios.get(`/api/bookings/ride/${ride._id}`);
            return { rideId: ride._id, bookings: bookingsRes.data, err: '' };
          } catch (err) {
            return {
              rideId: ride._id,
              bookings: [],
              err: err.response?.data?.message || 'Failed to load requests for this ride.',
            };
          }
        })
      );

      const requestsMap = {};
      const errorsMap = {};
      for (const item of results) {
        requestsMap[item.rideId] = item.bookings;
        if (item.err) {
          errorsMap[item.rideId] = item.err;
        }
      }
      setBookingsByRide(requestsMap);
      setBookingErrorsByRide(errorsMap);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load your rides.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMyRides();
  }, []);

  // Delete a ride posted by the driver after confirming
  const handleDeleteRide = async (rideId) => {
    if (deletingRideId === rideId) return;

    const requests = bookingsByRide[rideId] || [];
    const activeCount = requests.filter(
      (b) => b.status === 'pending' || b.status === 'accepted'
    ).length;

    const confirmMessage =
      activeCount > 0
        ? `This ride has ${activeCount} active (pending or accepted) booking(s). Deleting it will cancel those bookings, and passengers will retain their booking history. Continue?`
        : 'Are you sure you want to delete this ride?';

    if (!window.confirm(confirmMessage)) {
      return;
    }

    setError('');
    setDeletingRideId(rideId);
    try {
      await axios.delete(`/api/rides/${rideId}`);
      await loadMyRides();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete ride.');
    } finally {
      setDeletingRideId(null);
    }
  };

  // Accept or reject a pending booking request
  const handleBookingAction = async (bookingId, action) => {
    if (busyBooking?.id === bookingId) return;

    setError('');
    setBusyBooking({ id: bookingId, action });
    try {
      await axios.patch(`/api/bookings/${bookingId}/${action}`);
      await loadMyRides();
    } catch (err) {
      setError(err.response?.data?.message || `Failed to ${action} booking.`);
    } finally {
      setBusyBooking(null);
    }
  };

  // Sync ride and closed pending bookings when automatic geolocation detection updates the ride
  const handleAutoRideUpdated = (updatedRide) => {
    if (!updatedRide) return;
    setRides((prev) => prev.map((r) => (r._id === updatedRide._id ? updatedRide : r)));
    if (updatedRide.journeyStatus === 'completed') {
      setBookingsByRide((prev) => ({
        ...prev,
        [updatedRide._id]: (prev[updatedRide._id] || []).map((b) =>
          b.status === 'pending' ? { ...b, status: 'cancelled' } : b
        ),
      }));
    }
  };

  if (loading) {
    return (
      <div aria-busy="true" aria-label="Loading your rides">
        <div className="page-header">
          <div>
            <h1 className="page-title">My Posted Rides</h1>
            <p className="page-subtitle">Manage passenger requests and update live journey status.</p>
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
          <h1 className="page-title">My Posted Rides</h1>
          <p className="page-subtitle">Manage passenger requests and update live journey status.</p>
        </div>
        <Link to="/post-ride" className="btn btn-primary">
          + Post New Ride
        </Link>
      </div>

      {error && <div className="error-msg">{error}</div>}

      {rides.length === 0 ? (
        <div className="empty-state">
          <h3>No rides posted yet</h3>
          <p>Share your campus commute with classmates by posting your first ride.</p>
          <Link to="/post-ride" className="btn btn-primary btn-sm">
            Post a Ride
          </Link>
        </div>
      ) : (
        rides.map((ride) => {
          const requests = bookingsByRide[ride._id] || [];
          const rideBookingError = bookingErrorsByRide[ride._id];
          const isDeleting = deletingRideId === ride._id;
          const currentJourney = ride.journeyStatus || 'upcoming';
          const isCompletedRide = currentJourney === 'completed';

          return (
            <div
              key={ride._id}
              className={`dashboard-card ${isCompletedRide ? 'dashboard-card-completed' : ''}`}
            >
              <div className="dashboard-card-header">
                <div>
                  <h3>
                    {ride.from} <span className="ride-route-arrow">→</span> {ride.to}
                  </h3>
                  <div className="dashboard-meta-strip">
                    <span><strong>Date:</strong> {ride.date}</span>
                    <span><strong>Time:</strong> {ride.time}</span>
                    <span><strong>Seats Left:</strong> {ride.availableSeats} / {ride.totalSeats}</span>
                    <span><strong>Price:</strong> ₹{ride.pricePerSeat}</span>
                  </div>
                </div>

                <div className="actions-row">
                  <span className={`journey-badge journey-badge-${currentJourney}`}>
                    {getJourneyStageLabel(currentJourney)}
                  </span>
                  <span className={`badge badge-${ride.status}`}>{ride.status}</span>
                  <Link to={`/rides/${ride._id}`} className="btn btn-outline btn-sm">
                    Details
                  </Link>
                  <button
                    onClick={() => handleDeleteRide(ride._id)}
                    className="btn btn-danger btn-sm"
                    disabled={isDeleting}
                  >
                    {isDeleting ? 'Deleting...' : 'Delete Ride'}
                  </button>
                </div>
              </div>

              {ride.status === 'deleting' && (
                <div className="error-msg" style={{ marginTop: '12px' }}>
                  Previous deletion did not complete. Click Delete Ride to finish deleting.
                </div>
              )}

              {/* Automatic Journey Progress & Consent-Based GPS Monitor */}
              {ride.status !== 'deleting' && (
                <div style={{ marginTop: '12px' }}>
                  <JourneyTracker
                    journeyStatus={currentJourney}
                    locationTracking={ride.locationTracking}
                    showLiveInfo
                  />
                  <AutoJourneyMonitor ride={ride} onRideUpdated={handleAutoRideUpdated} />
                </div>
              )}

              {/* Seat requests for this ride */}
              <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid var(--border-subtle)' }}>
                <h4 style={{ fontSize: '14px', color: 'var(--navy-800)' }}>
                  Seat Requests ({requests.length})
                </h4>

                {rideBookingError ? (
                  <div className="error-msg" style={{ marginTop: '10px' }}>
                    {rideBookingError}
                  </div>
                ) : requests.length === 0 ? (
                  <p className="muted" style={{ marginTop: '6px' }}>
                    No seat requests yet.
                  </p>
                ) : (
                  <div className="booking-list">
                    {requests.map((booking) => {
                      const isBusy = busyBooking?.id === booking._id;

                      return (
                        <div key={booking._id} className="booking-row">
                          <div className="booking-row-info">
                            <div>
                              <strong>{booking.rider?.name}</strong> ({booking.rider?.usn}) ·{' '}
                              <strong>{booking.seats}</strong> seat(s)
                            </div>
                            <span className="booking-row-sub">
                              Phone: {booking.rider?.phone}
                            </span>
                          </div>

                          <div className="actions-row">
                            <span className={`badge badge-${booking.status}`}>
                              {booking.status}
                            </span>

                            {(booking.status === 'pending' || booking.status === 'accepted') &&
                              ride.status !== 'deleting' && (
                                <button
                                  type="button"
                                  onClick={() => setActiveChatBookingId(booking._id)}
                                  className="btn btn-outline btn-sm"
                                >
                                  Chat
                                </button>
                              )}

                            {booking.rider?._id && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReportTarget({
                                    targetType: 'user',
                                    targetId: booking.rider._id,
                                    targetLabel: `Passenger: ${booking.rider.name} (${booking.rider.usn})`,
                                    relatedRideId: ride._id,
                                    relatedBookingId: booking._id,
                                  })
                                }
                                className="btn btn-outline btn-sm"
                              >
                                Report
                              </button>
                            )}

                            {booking.status === 'pending' && (
                              <>
                                <button
                                  onClick={() => handleBookingAction(booking._id, 'accept')}
                                  className="btn btn-success btn-sm"
                                  disabled={isBusy}
                                >
                                  {isBusy && busyBooking.action === 'accept'
                                    ? 'Accepting...'
                                    : 'Accept'}
                                </button>
                                <button
                                  onClick={() => handleBookingAction(booking._id, 'reject')}
                                  className="btn btn-danger btn-sm"
                                  disabled={isBusy}
                                >
                                  {isBusy && busyBooking.action === 'reject'
                                    ? 'Rejecting...'
                                    : 'Reject'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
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

export default MyRides;
