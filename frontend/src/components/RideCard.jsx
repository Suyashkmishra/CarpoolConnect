import { Link } from 'react-router-dom';

// Displays a summary card for a single ride
function RideCard({ ride }) {
  return (
    <div className="card ride-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <h3>
          {ride.from} → {ride.to}
        </h3>
        <span className={`badge badge-${ride.status}`}>{ride.status}</span>
      </div>

      <p>
        <strong>Date:</strong> {ride.date} | <strong>Time:</strong> {ride.time}
      </p>
      <p>
        <strong>Available Seats:</strong> {ride.availableSeats} / {ride.totalSeats}
      </p>
      <p>
        <strong>Price per Seat:</strong> ₹{ride.pricePerSeat}
      </p>
      {ride.driver && (
        <p className="muted" style={{ marginTop: '6px' }}>
          Driver: {ride.driver.name} ({ride.driver.usn})
        </p>
      )}

      <div className="actions-row">
        <Link to={`/rides/${ride._id}`} className="btn">
          View Details
        </Link>
      </div>
    </div>
  );
}

export default RideCard;
