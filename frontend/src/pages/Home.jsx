import { useEffect, useState } from 'react';
import axios from 'axios';
import RideCard from '../components/RideCard';

function Home() {
  const [rides, setRides] = useState([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Fetch rides from backend (optionally with search filters)
  const fetchRides = async (filters = {}) => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (filters.from) params.from = filters.from;
      if (filters.to) params.to = filters.to;
      if (filters.date) params.date = filters.date;

      const res = await axios.get('/api/rides', { params });
      setRides(res.data);
    } catch (err) {
      setError('Failed to load rides. Make sure the backend server is running.');
    } finally {
      setLoading(false);
    }
  };

  // Load all rides when the page opens
  useEffect(() => {
    fetchRides();
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    fetchRides({ from, to, date });
  };

  const handleClear = () => {
    setFrom('');
    setTo('');
    setDate('');
    fetchRides();
  };

  return (
    <div>
      {/* Aesthetic hero banner with search bar */}
      <div className="home-hero">
        <h1>Smart Campus Ride Sharing</h1>
        <p>Find empty seats from fellow students or share your daily commute.</p>

        <div className="search-box">
          <form onSubmit={handleSearch} className="search-form">
            <input
              type="text"
              placeholder="From (e.g. Main Campus)"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <input
              type="text"
              placeholder="To (e.g. Majestic Metro)"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <button type="submit" className="btn">
              Search
            </button>
            <button type="button" onClick={handleClear} className="btn btn-secondary">
              Clear
            </button>
          </form>
        </div>
      </div>

      <h2 style={{ marginBottom: '14px' }}>Available Campus Rides</h2>

      {error && <div className="error-msg">{error}</div>}

      {loading ? (
        <p className="muted">Loading rides...</p>
      ) : rides.length === 0 ? (
        <div className="card">
          <p className="muted">No rides found. Try clearing filters or post a new ride!</p>
        </div>
      ) : (
        <div className="rides-grid">
          {rides.map((ride) => (
            <RideCard key={ride._id} ride={ride} />
          ))}
        </div>
      )}
    </div>
  );
}

export default Home;
