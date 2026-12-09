import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

function RideDetails() {
  const { id } = useParams();
  const { user } = useAuth();

  const [ride, setRide] = useState(null);
  const [seats, setSeats] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const fetchRide = async () => {
      try {
        const res = await axios.get(`/api/rides/${id}`);
        setRide(res.data);
      } catch (err) {
        setError('Ride not found.');
      } finally {
        setLoading(false);
      }
    };

    fetchRide();
  }, [id]);

  // Send seat booking request to backend
  const handleRequestSeats = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      await axios.post('/api/bookings', {
        rideId: ride._id,
        seats: Number(seats),
      });
      setSuccess('Seat request sent! Check My Bookings for status updates.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not request seats.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <p className="muted">Loading ride details...</p>;
  if (!ride) return <div className="error-msg">{error || 'Ride not found.'}</div>;

  const isDriver = user && ride.driver && user.id === ride.driver._id;

  return (
    <div className="card" style={{ maxWidth: '600px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h2>
          {ride.from} → {ride.to}
        </h2>
        <span className={`badge badge-${ride.status}`}>{ride.status}</span>
      </div>

      <p><strong>Date:</strong> {ride.date}</p>
      <p><strong>Time:</strong> {ride.time}</p>
      <p><strong>Available Seats:</strong> {ride.availableSeats} / {ride.totalSeats}</p>
      <p><strong>Price per Seat:</strong> ₹{ride.pricePerSeat}</p>

      {ride.driver && (
        <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
          <h3>Driver Details</h3>
          <p><strong>Name:</strong> {ride.driver.name}</p>
          <p><strong>USN:</strong> {ride.driver.usn}</p>
          <p><strong>Phone:</strong> {ride.driver.phone}</p>
          <p><strong>Email:</strong> {ride.driver.email}</p>
        </div>
      )}

      <div style={{ marginTop: '18px', paddingTop: '14px', borderTop: '1px solid #e2e8f0' }}>
        {error && <div className="error-msg">{error}</div>}
        {success && (
          <div className="success-msg">
            {success} <Link to="/my-bookings">Go to My Bookings</Link>
          </div>
        )}

        {!user ? (
          <p className="muted">
            Please <Link to="/login">login</Link> to request seats on this ride.
          </p>
        ) : isDriver ? (
          <p className="muted">
            You are the driver of this ride. Manage requests on{' '}
            <Link to="/my-rides">My Rides</Link>.
          </p>
        ) : ride.status === 'full' || ride.availableSeats === 0 ? (
          <p className="muted">This ride is currently full.</p>
        ) : (
          <form onSubmit={handleRequestSeats}>
            <div className="form-group" style={{ maxWidth: '180px' }}>
              <label>Seats to Request</label>
              <input
                type="number"
                min="1"
                max={ride.availableSeats}
                value={seats}
                onChange={(e) => setSeats(e.target.value)}
                required
              />
            </div>

            <button type="submit" className="btn" disabled={submitting}>
              {submitting ? 'Requesting...' : 'Request Seats'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default RideDetails;
