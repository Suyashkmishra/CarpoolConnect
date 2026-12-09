import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

function MyRides() {
  const [rides, setRides] = useState([]);
  // Stores booking requests per rideId: { [rideId]: [...] }
  const [bookingsByRide, setBookingsByRide] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load driver's rides and the booking requests for each ride
  const loadMyRides = async () => {
    setLoading(true);
    setError('');
    try {
      const ridesRes = await axios.get('/api/rides/mine');
      const myRides = ridesRes.data;
      setRides(myRides);

      const requestsMap = {};
      for (const ride of myRides) {
        const bookingsRes = await axios.get(`/api/bookings/ride/${ride._id}`);
        requestsMap[ride._id] = bookingsRes.data;
      }
      setBookingsByRide(requestsMap);
    } catch (err) {
      setError('Failed to load your rides.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMyRides();
  }, []);

  // Delete a ride posted by the driver
  const handleDeleteRide = async (rideId) => {
    setError('');
    try {
      await axios.delete(`/api/rides/${rideId}`);
      loadMyRides();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete ride.');
    }
  };

  // Accept or reject a pending booking request
  const handleBookingAction = async (bookingId, action) => {
    setError('');
    try {
      await axios.patch(`/api/bookings/${bookingId}/${action}`);
      loadMyRides();
    } catch (err) {
      setError(err.response?.data?.message || `Failed to ${action} booking.`);
    }
  };

  if (loading) return <p className="muted">Loading your rides...</p>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <h2>My Posted Rides</h2>
        <Link to="/post-ride" className="btn">
          + Post New Ride
        </Link>
      </div>

      {error && <div className="error-msg">{error}</div>}

      {rides.length === 0 ? (
        <div className="card">
          <p className="muted">You haven't posted any rides yet.</p>
        </div>
      ) : (
        rides.map((ride) => {
          const requests = bookingsByRide[ride._id] || [];

          return (
            <div key={ride._id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <h3>
                  {ride.from} → {ride.to}
                </h3>
                <div>
                  <span className={`badge badge-${ride.status}`} style={{ marginRight: '10px' }}>
                    {ride.status}
                  </span>
                  <button
                    onClick={() => handleDeleteRide(ride._id)}
                    className="btn btn-danger"
                  >
                    Delete Ride
                  </button>
                </div>
              </div>

              <p style={{ marginTop: '6px' }}>
                <strong>Date:</strong> {ride.date} | <strong>Time:</strong> {ride.time} |{' '}
                <strong>Seats Left:</strong> {ride.availableSeats} / {ride.totalSeats} |{' '}
                <strong>Price:</strong> ₹{ride.pricePerSeat}
              </p>

              {/* Seat requests for this ride */}
              <div style={{ marginTop: '14px', paddingTop: '10px', borderTop: '1px solid #e2e8f0' }}>
                <h4>Seat Requests ({requests.length})</h4>

                {requests.length === 0 ? (
                  <p className="muted" style={{ marginTop: '6px' }}>
                    No requests yet.
                  </p>
                ) : (
                  requests.map((booking) => (
                    <div
                      key={booking._id}
                      style={{
                        padding: '10px',
                        marginTop: '8px',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '4px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      <div>
                        <p>
                          <strong>{booking.rider?.name}</strong> ({booking.rider?.usn}) —{' '}
                          {booking.seats} seat(s)
                        </p>
                        <p className="muted">Phone: {booking.rider?.phone}</p>
                      </div>

                      <div className="actions-row" style={{ marginTop: 0, alignItems: 'center' }}>
                        <span className={`badge badge-${booking.status}`}>
                          {booking.status}
                        </span>

                        {booking.status === 'pending' && (
                          <>
                            <button
                              onClick={() => handleBookingAction(booking._id, 'accept')}
                              className="btn btn-success"
                            >
                              Accept
                            </button>
                            <button
                              onClick={() => handleBookingAction(booking._id, 'reject')}
                              className="btn btn-danger"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

export default MyRides;
