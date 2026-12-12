import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useSavedRides } from '../context/SavedRidesContext';
import RouteMap from '../components/RouteMap';
import JourneyTracker from '../components/JourneyTracker';
import AutoJourneyMonitor from '../components/AutoJourneyMonitor';
import EmergencySOS from '../components/EmergencySOS';
import ReportModal from '../components/ReportModal';

const getTodayDateString = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

function RideDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const { isRideSaved, isTogglingSave, toggleSaveRide } = useSavedRides();

  const [ride, setRide] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [existingBooking, setExistingBooking] = useState(null);
  const [seats, setSeats] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [reportTarget, setReportTarget] = useState(null);

  useEffect(() => {
    let isCancelled = false;

    const fetchRideAndDetails = async () => {
      setLoading(true);
      setError('');
      setRouteData(null);

      try {
        const res = await axios.get(`/api/rides/${id}`);
        if (isCancelled) return;
        setRide(res.data);

        // If logged in, check whether this rider already has an active booking on this ride
        if (user) {
          try {
            const bookingsRes = await axios.get('/api/bookings/mine');
            if (!isCancelled) {
              const active = bookingsRes.data.find(
                (b) =>
                  (b.ride?._id || b.ride) === id &&
                  (b.status === 'pending' || b.status === 'accepted')
              );
              setExistingBooking(active || null);
            }
          } catch {
            // Non-fatal: backend still enforces duplicate prevention
          }
        } else {
          setExistingBooking(null);
        }

        // Load interactive route map data when RideDetails is opened
        setRouteLoading(true);
        try {
          const routeRes = await axios.get(`/api/rides/${id}/route`);
          if (!isCancelled) {
            setRouteData(routeRes.data);
          }
        } catch {
          if (!isCancelled) {
            setRouteData(null);
          }
        } finally {
          if (!isCancelled) {
            setRouteLoading(false);
          }
        }
      } catch (err) {
        if (!isCancelled) {
          setError(err.response?.data?.message || 'Ride not found.');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    fetchRideAndDetails();

    return () => {
      isCancelled = true;
    };
  }, [id, user]);

  // Poll ride status every 10 seconds while RideDetails is open (stops when completed or unmounted)
  useEffect(() => {
    if (!ride || ride.journeyStatus === 'completed') return undefined;

    const intervalId = setInterval(async () => {
      try {
        const res = await axios.get(`/api/rides/${id}`);
        setRide(res.data);
      } catch {
        // Non-fatal background refresh
      }
    }, 10000);

    return () => clearInterval(intervalId);
  }, [id, ride?.journeyStatus]);

  // Send seat booking request to backend
  const handleRequestSeats = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      const res = await axios.post('/api/bookings', {
        rideId: ride._id,
        seats: Number(seats),
      });
      setExistingBooking(res.data);
      setSuccess('Seat request sent! Check My Bookings for status updates.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not request seats.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="ride-details-layout" aria-busy="true" aria-label="Loading ride details">
        <div className="skeleton-card">
          <div className="skeleton skeleton-line skeleton-line-lg" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line skeleton-line-sm" />
        </div>
        <div className="skeleton-card">
          <div className="skeleton skeleton-line skeleton-line-lg" />
          <div className="skeleton skeleton-line" />
        </div>
      </div>
    );
  }
  if (!ride) return <div className="error-msg">{error || 'Ride not found.'}</div>;

  const isDriver = user && ride.driver && user.id === ride.driver._id;

  // Use saved distance/duration on ride, or freshly calculated values for older rides
  const displayDistanceKm =
    ride.distanceKm != null ? ride.distanceKm : routeData?.distanceKm ?? null;
  const displayDurationMinutes =
    ride.durationMinutes != null ? ride.durationMinutes : routeData?.durationMinutes ?? null;
  const hasRouteEstimate = displayDistanceKm != null && displayDurationMinutes != null;

  const hasMapRoute =
    routeData &&
    routeData.pickup &&
    routeData.destination &&
    Array.isArray(routeData.polyline) &&
    routeData.polyline.length >= 2;

  const formatDuration = (minutes) => {
    if (minutes < 60) return `${minutes} min${minutes === 1 ? '' : 's'}`;
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min${mins === 1 ? '' : 's'}`;
  };

  const currentJourney = ride.journeyStatus || 'upcoming';
  const canViewLiveLocation = Boolean(isDriver || existingBooking?.status === 'accepted');
  const saved = isRideSaved(ride._id);
  const togglingSave = isTogglingSave(ride._id);
  const isRideAvailableToSave =
    ride.status === 'open' &&
    ride.availableSeats >= 1 &&
    currentJourney === 'upcoming' &&
    ride.date >= getTodayDateString();

  const handleToggleSaveRide = async () => {
    setError('');
    const result = await toggleSaveRide(ride);
    if (!result?.ok && result?.error) {
      setError(result.error);
    }
  };

  return (
    <div>
      <Link to="/" className="back-link">
        ← Back to all rides
      </Link>

      <div className="ride-details-layout">
        {/* Main Column: Overview, Journey Progress & Interactive Route Map */}
        <div>
          <div className="card">
            <div className="dashboard-card-header">
              <div>
                <h1 className="page-title" style={{ fontSize: '21px' }}>
                  {ride.from} <span className="ride-route-arrow">→</span> {ride.to}
                </h1>
                <p className="page-subtitle">Scheduled campus carpool trip</p>
              </div>
              <div className="actions-row">
                <span className={`badge badge-${ride.status}`}>{ride.status}</span>
                {user && (saved || isRideAvailableToSave) && (
                  <button
                    type="button"
                    onClick={handleToggleSaveRide}
                    disabled={togglingSave}
                    aria-pressed={saved}
                    className={`btn btn-outline btn-sm save-inline-btn ${
                      saved ? 'save-inline-btn-active' : ''
                    }`}
                  >
                    <svg
                      width="14"
                      height="14"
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
                    {saved ? 'Saved' : 'Save Ride'}
                  </button>
                )}
              </div>
            </div>

            <div className="detail-summary-grid">
              <div className="detail-stat-box">
                <div className="detail-stat-label">Date</div>
                <div className="detail-stat-value">{ride.date}</div>
              </div>
              <div className="detail-stat-box">
                <div className="detail-stat-label">Departure Time</div>
                <div className="detail-stat-value">{ride.time}</div>
              </div>
              <div className="detail-stat-box">
                <div className="detail-stat-label">Available Seats</div>
                <div className="detail-stat-value">
                  {ride.availableSeats} / {ride.totalSeats}
                </div>
              </div>
              <div className="detail-stat-box">
                <div className="detail-stat-label">Price per Seat</div>
                <div className="detail-stat-value">₹{ride.pricePerSeat}</div>
              </div>
              <div className="detail-stat-box">
                <div className="detail-stat-label">Estimated Distance</div>
                <div className="detail-stat-value">
                  {hasRouteEstimate
                    ? `~${displayDistanceKm} km`
                    : routeLoading
                    ? 'Calculating...'
                    : 'Distance unavailable'}
                </div>
              </div>
              <div className="detail-stat-box">
                <div className="detail-stat-label">Estimated Travel Time</div>
                <div className="detail-stat-value">
                  {hasRouteEstimate
                    ? `~${formatDuration(displayDurationMinutes)}`
                    : routeLoading
                    ? 'Calculating...'
                    : 'Unavailable'}
                </div>
              </div>
            </div>

            {hasRouteEstimate && (
              <p className="map-attribution">Route data © OpenStreetMap contributors / OSRM</p>
            )}

            {/* Automatic Journey Progress & Live Tracking Status */}
            <div style={{ marginTop: '16px' }}>
              <JourneyTracker
                journeyStatus={currentJourney}
                locationTracking={ride.locationTracking}
                showLiveInfo={canViewLiveLocation}
              />

              {isDriver && (
                <AutoJourneyMonitor
                  ride={ride}
                  onRideUpdated={(updatedRide) => setRide(updatedRide)}
                />
              )}
            </div>
          </div>

          {/* Interactive driving route map */}
          <div className="card">
            <h3 style={{ marginBottom: '10px' }}>Interactive Route Map</h3>
            {routeLoading ? (
              <p className="muted">Loading interactive route map...</p>
            ) : hasMapRoute ? (
              <RouteMap
                pickup={routeData.pickup}
                destination={routeData.destination}
                polyline={routeData.polyline}
                fromLabel={ride.from}
                toLabel={ride.to}
                driverLocation={canViewLiveLocation ? ride.locationTracking?.lastLocation : null}
              />
            ) : (
              <div className="card-subtle">
                <p className="muted">Map unavailable for these locations</p>
              </div>
            )}
          </div>
        </div>

        {/* Side Column: Driver Details & Booking / Safety Controls */}
        <div>
          {ride.driver && (
            <div className="card">
              <h3>Driver Information</h3>
              <div className="driver-contact-card">
                <div className="driver-avatar-md">
                  {ride.driver.name?.charAt(0).toUpperCase() || 'D'}
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--navy-900)' }}>
                    {ride.driver.name}
                  </div>
                  <div className="muted" style={{ fontSize: '13px' }}>
                    USN: {ride.driver.usn}
                  </div>
                </div>
              </div>

              <div className="profile-info-grid" style={{ gridTemplateColumns: '1fr', marginTop: '12px' }}>
                <div className="profile-info-item">
                  <div className="profile-info-label">Phone</div>
                  <div className="profile-info-value">{ride.driver.phone}</div>
                </div>
                <div className="profile-info-item">
                  <div className="profile-info-label">Email</div>
                  <div className="profile-info-value" style={{ wordBreak: 'break-word' }}>
                    {ride.driver.email}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <h3 style={{ marginBottom: '12px' }}>Seat Reservation</h3>

            {error && <div className="error-msg">{error}</div>}
            {success && (
              <div className="success-msg">
                {success} <Link to="/my-bookings">Go to My Bookings</Link>
              </div>
            )}

            {!user ? (
              <div className="card-subtle">
                <p className="muted" style={{ marginBottom: '10px' }}>
                  Sign in with your student account to request seats on this ride.
                </p>
                <Link to="/login" className="btn btn-primary btn-sm">
                  Login to Book
                </Link>
              </div>
            ) : isDriver ? (
              <div className="info-msg" style={{ marginBottom: 0 }}>
                You are the driver of this ride. Manage incoming requests on{' '}
                <Link to="/my-rides">My Rides</Link>.
              </div>
            ) : existingBooking ? (
              <div>
                <div className="card-subtle" style={{ marginBottom: '12px' }}>
                  <p style={{ fontSize: '14px', marginBottom: '8px' }}>
                    You have an active booking for{' '}
                    <strong>{existingBooking.seats}</strong> seat(s):
                  </p>
                  <span className={`badge badge-${existingBooking.status}`}>
                    {existingBooking.status}
                  </span>
                </div>

                <div className="actions-row">
                  <Link to="/my-bookings" className="btn btn-outline btn-sm">
                    Go to My Bookings
                  </Link>
                  <EmergencySOS booking={existingBooking} ride={ride} />
                </div>
              </div>
            ) : (ride.journeyStatus || 'upcoming') === 'completed' ? (
              <div className="card-subtle">
                <p className="muted">
                  This journey has been completed and is no longer accepting bookings.
                </p>
              </div>
            ) : ride.journeyStatus === 'started' || ride.journeyStatus === 'in_progress' ? (
              <div className="card-subtle">
                <p className="muted">
                  This ride has already started and is no longer accepting new seat requests.
                </p>
              </div>
            ) : ride.date < getTodayDateString() ? (
              <div className="card-subtle">
                <p className="muted">This ride&apos;s scheduled date has passed.</p>
              </div>
            ) : ride.status !== 'open' || ride.availableSeats === 0 ? (
              <div className="card-subtle">
                <p className="muted">This ride is currently full.</p>
              </div>
            ) : (
              <form onSubmit={handleRequestSeats}>
                <div className="form-group">
                  <label htmlFor="booking-seats">Seats to Request</label>
                  <input
                    id="booking-seats"
                    type="number"
                    min="1"
                    step="1"
                    max={ride.availableSeats}
                    value={seats}
                    onChange={(e) => setSeats(e.target.value)}
                    required
                  />
                  <span className="form-hint">
                    Max {ride.availableSeats} seat{ride.availableSeats === 1 ? '' : 's'} available
                  </span>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={submitting}
                >
                  {submitting ? 'Requesting...' : 'Request Seats'}
                </button>
              </form>
            )}
          </div>

          {user && !isDriver && (
            <div className="card">
              <h3 style={{ fontSize: '15px', marginBottom: '6px' }}>Safety &amp; Moderation</h3>
              <p className="muted" style={{ fontSize: '13px', marginBottom: '12px' }}>
                Notice misleading ride details or unsafe conduct? Submit a confidential report for
                campus administrators.
              </p>
              <div className="actions-row">
                <button
                  type="button"
                    onClick={() =>
                      setReportTarget({
                        targetType: 'ride',
                        targetId: ride._id,
                        targetLabel: `${ride.from} → ${ride.to} (${ride.date} ${ride.time})`,
                        relatedRideId: ride._id,
                        relatedBookingId: existingBooking?._id || null,
                      })
                    }
                    className="btn btn-outline btn-sm"
                  >
                    Report Ride
                  </button>
                  {ride.driver && (
                    <button
                      type="button"
                      onClick={() =>
                        setReportTarget({
                          targetType: 'user',
                          targetId: ride.driver._id,
                          targetLabel: `Driver: ${ride.driver.name} (${ride.driver.usn})`,
                          relatedRideId: ride._id,
                          relatedBookingId: existingBooking?._id || null,
                        })
                      }
                      className="btn btn-outline btn-sm"
                    >
                      Report Driver
                    </button>
                  )}
                </div>
              </div>
            )}
        </div>
      </div>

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

export default RideDetails;
