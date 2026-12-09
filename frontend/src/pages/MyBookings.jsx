import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load all seat requests made by the logged-in student
  const loadMyBookings = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get('/api/bookings/mine');
      setBookings(res.data);
    } catch (err) {
      setError('Failed to load your bookings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMyBookings();
  }, []);

  // Cancel a pending or accepted booking
  const handleCancel = async (bookingId) => {
    setError('');
    try {
      await axios.patch(`/api/bookings/${bookingId}/cancel`);
      loadMyBookings();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to cancel booking.');
    }
  };

  if (loading) return <p className="muted">Loading your bookings...</p>;

  return (
    <div>
      <h2 style={{ marginBottom: '16px' }}>My Bookings</h2>
      {error && <div className="error-msg">{error}</div>}

      {bookings.length === 0 ? (
        <div className="card">
          <p className="muted">
            You haven't requested any seats yet. <Link to="/">Browse rides</Link>
          </p>
        </div>
      ) : (
        bookings.map((booking) => (
          <div key={booking._id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h3>
                {booking.ride ? `${booking.ride.from} → ${booking.ride.to}` : 'Ride removed'}
              </h3>
              <span className={`badge badge-${booking.status}`}>{booking.status}</span>
            </div>

            {booking.ride && (
              <>
                <p style={{ marginTop: '6px' }}>
                  <strong>Date:</strong> {booking.ride.date} | <strong>Time:</strong> {booking.ride.time}
                </p>
                <p>
                  <strong>Seats Requested:</strong> {booking.seats} |{' '}
                  <strong>Total Price:</strong> ₹{booking.seats * booking.ride.pricePerSeat}
                </p>
                {booking.ride.driver && (
                  <p className="muted" style={{ marginTop: '4px' }}>
                    Driver: {booking.ride.driver.name} ({booking.ride.driver.phone})
                  </p>
                )}
              </>
            )}

            {(booking.status === 'pending' || booking.status === 'accepted') && (
              <div className="actions-row">
                <button
                  onClick={() => handleCancel(booking._id)}
                  className="btn btn-danger"
                >
                  Cancel Booking
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export default MyBookings;
