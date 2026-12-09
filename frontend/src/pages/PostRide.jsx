import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

function PostRide() {
  const [formData, setFormData] = useState({
    from: '',
    to: '',
    date: '',
    time: '',
    totalSeats: 3,
    pricePerSeat: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await axios.post('/api/rides', formData);
      navigate('/my-rides');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to post ride.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card form-card">
      <h2>Post a New Ride</h2>
      {error && <div className="error-msg">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label>From</label>
          <input
            type="text"
            name="from"
            value={formData.from}
            onChange={handleChange}
            placeholder="e.g. Main Campus Gate"
            required
          />
        </div>

        <div className="form-group">
          <label>To</label>
          <input
            type="text"
            name="to"
            value={formData.to}
            onChange={handleChange}
            placeholder="e.g. Majestic Metro"
            required
          />
        </div>

        <div className="form-group">
          <label>Date</label>
          <input
            type="date"
            name="date"
            value={formData.date}
            onChange={handleChange}
            required
          />
        </div>

        <div className="form-group">
          <label>Time</label>
          <input
            type="time"
            name="time"
            value={formData.time}
            onChange={handleChange}
            required
          />
        </div>

        <div className="form-group">
          <label>Total Seats</label>
          <input
            type="number"
            name="totalSeats"
            min="1"
            value={formData.totalSeats}
            onChange={handleChange}
            required
          />
        </div>

        <div className="form-group">
          <label>Price per Seat (₹)</label>
          <input
            type="number"
            name="pricePerSeat"
            min="0"
            value={formData.pricePerSeat}
            onChange={handleChange}
            placeholder="e.g. 50"
            required
          />
        </div>

        <button type="submit" className="btn" disabled={loading}>
          {loading ? 'Posting...' : 'Post Ride'}
        </button>
      </form>
    </div>
  );
}

export default PostRide;
