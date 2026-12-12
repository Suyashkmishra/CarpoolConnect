import { useEffect, useState } from 'react';
import axios from 'axios';
import RideCard from '../components/RideCard';
import { CAMPUS_LOCATION, RIDE_CATEGORIES, organizeRides } from '../utils/rideCategories';

function Home() {
  const [rides, setRides] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [recLoading, setRecLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [sortBy, setSortBy] = useState('default');
  const [maxPrice, setMaxPrice] = useState('');
  const [minSeats, setMinSeats] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Fetch exact search rides from backend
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
      return res.data;
    } catch (err) {
      setError('Failed to load rides. Make sure the backend server is running.');
      return [];
    } finally {
      setLoading(false);
    }
  };

  // Fetch smart recommended rides when user searches by pickup or destination
  const fetchRecommendations = async (filters, exactRides) => {
    if (!filters.from?.trim() && !filters.to?.trim()) {
      setRecommendations([]);
      return;
    }

    setRecLoading(true);
    try {
      const excludeIds = exactRides.map((r) => r._id).join(',');
      const res = await axios.get('/api/rides/recommendations', {
        params: {
          from: filters.from,
          to: filters.to,
          date: filters.date,
          time: filters.time,
          seats: filters.seats || 1,
          excludeIds,
        },
      });
      setRecommendations(res.data.recommendations || []);
    } catch {
      setRecommendations([]);
    } finally {
      setRecLoading(false);
    }
  };

  // Load all rides when the page opens
  useEffect(() => {
    fetchRides();
  }, []);

  const handleSearch = async (e) => {
    e.preventDefault();
    const trimmedFrom = from.trim();
    const trimmedTo = to.trim();
    const searching = Boolean(trimmedFrom || trimmedTo || date || time);
    setHasSearched(searching);

    const exactRides = await fetchRides({ from: trimmedFrom, to: trimmedTo, date });
    if (trimmedFrom || trimmedTo) {
      fetchRecommendations(
        { from: trimmedFrom, to: trimmedTo, date, time, seats: minSeats || 1 },
        exactRides
      );
    } else {
      setRecommendations([]);
    }
  };

  const handleClear = () => {
    setFrom('');
    setTo('');
    setDate('');
    setTime('');
    setActiveCategory('all');
    setHasSearched(false);
    setRecommendations([]);
    fetchRides();
  };

  const handleClearFilters = () => {
    setSortBy('default');
    setMaxPrice('');
    setMinSeats('');
  };

  const hasActiveFilters = sortBy !== 'default' || maxPrice !== '' || minSeats !== '';

  const { filteredByControls, categoryCounts, displayedRides } = organizeRides(rides, {
    maxPrice,
    minSeats,
    activeCategory,
    sortBy,
  });

  const activeCategoryObj =
    RIDE_CATEGORIES.find((cat) => cat.key === activeCategory) || RIDE_CATEGORIES[0];

  // Guarantee zero duplicates between exact search results and recommended rides
  const exactResultIds = new Set(rides.map((r) => r._id));
  const uniqueRecommendations = recommendations.filter(
    (rec) => rec.ride && !exactResultIds.has(rec.ride._id)
  );

  const hasSearchInput = Boolean(from || to || date || time || hasSearched);

  return (
    <div className="home-page">
      {/* Full-Bleed Dark Navy Hero Band + Anchored Travel Search Dock */}
      <section className="hero-band">
        <div className="hero-inner">
          <div className="hero-copy-row">
            <div className="hero-copy">
              <div className="hero-brand-tag">
                <img src="/logo-icon.svg" alt="" aria-hidden="true" className="hero-brand-icon" />
                <span>Share Rides. Travel Together.</span>
              </div>
              <h1>Campus commutes, shared effortlessly.</h1>
              <p>
                Find open seats with verified students on your route or split daily travel across Bengaluru.
              </p>
            </div>

            <ul className="hero-highlights" aria-label="Platform highlights">
              <li>
                <span className="hero-highlight-dot" aria-hidden="true" />
                Verified USN profiles
              </li>
              <li>
                <span className="hero-highlight-dot" aria-hidden="true" />
                Upfront per-seat pricing
              </li>
              <li>
                <span className="hero-highlight-dot" aria-hidden="true" />
                Live status &amp; route map
              </li>
            </ul>
          </div>
        </div>

        <div className="search-dock-anchor">
          <div className="search-dock-container">
            <form onSubmit={handleSearch} className="search-dock" role="search">
              <div className="search-segment search-segment-location">
                <span className="search-seg-icon search-seg-origin" aria-hidden="true" />
                <div className="search-seg-input-wrap">
                  <label htmlFor="search-from">Pickup</label>
                  <input
                    id="search-from"
                    type="text"
                    placeholder={CAMPUS_LOCATION}
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </div>
              </div>

              <div className="search-segment search-segment-location">
                <span className="search-seg-icon search-seg-dest" aria-hidden="true" />
                <div className="search-seg-input-wrap">
                  <label htmlFor="search-to">Destination</label>
                  <input
                    id="search-to"
                    type="text"
                    placeholder="Majestic, Hebbal, Whitefield..."
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </div>
              </div>

              <div className="search-segment">
                <div className="search-seg-input-wrap">
                  <label htmlFor="search-date">Date</label>
                  <input
                    id="search-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    title="Preferred date (optional)"
                  />
                </div>
              </div>

              <div className="search-segment">
                <div className="search-seg-input-wrap">
                  <label htmlFor="search-time">Departure</label>
                  <input
                    id="search-time"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    title="Preferred departure time (optional)"
                  />
                </div>
              </div>

              <div className="search-dock-actions">
                <button type="submit" className="search-dock-submit">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <span>Search</span>
                </button>
                {hasSearchInput && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="search-dock-clear"
                    title="Reset search"
                  >
                    Clear
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* Main Content Body */}
      <div className="home-content">
        {/* Integrated Results Header + Compact Filter/Sort Toolbar */}
        <section className="rides-section">
          <div className="rides-toolbar">
            <div className="rides-toolbar-title">
              <h2>{hasSearched ? 'Matching Search Results' : 'Available Campus Rides'}</h2>
              {!loading && (
                <p className="rides-toolbar-sub">
                  Showing {displayedRides.length} of {filteredByControls.length}{' '}
                  {filteredByControls.length === 1 ? 'ride' : 'rides'}
                  {activeCategory !== 'all' ? ` in ${activeCategoryObj.label}` : ''}
                </p>
              )}
            </div>

            <div className="toolbar-controls" aria-label="Filter and sort rides">
              <div className="toolbar-control">
                <label htmlFor="sort-rides">Sort</label>
                <select
                  id="sort-rides"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="default">Newest First</option>
                  <option value="price_asc">Cheapest First</option>
                  <option value="price_desc">Most Expensive</option>
                  <option value="departure_asc">Earliest Departure</option>
                  <option value="seats_desc">Most Seats</option>
                </select>
              </div>

              <div className="toolbar-control toolbar-control-compact">
                <label htmlFor="max-price">Max ₹</label>
                <input
                  id="max-price"
                  type="number"
                  min="0"
                  placeholder="Any"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                />
              </div>

              <div className="toolbar-control toolbar-control-compact">
                <label htmlFor="min-seats">Min seats</label>
                <input
                  id="min-seats"
                  type="number"
                  min="1"
                  step="1"
                  placeholder="1+"
                  value={minSeats}
                  onChange={(e) => setMinSeats(e.target.value)}
                />
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="toolbar-clear-btn"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {/* Campus Route Category Tabs */}
          <div className="category-tabs-bar" role="tablist" aria-label="Filter rides by campus route">
            {RIDE_CATEGORIES.map((category) => {
              const isSelected = activeCategory === category.key;
              return (
                <button
                  key={category.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveCategory(category.key)}
                  className={`category-tab ${isSelected ? 'category-tab-active' : ''}`}
                >
                  <span>{category.label}</span>
                  <span className="category-tab-count">{categoryCounts[category.key]}</span>
                </button>
              );
            })}
          </div>

          {error && <div className="error-msg">{error}</div>}

          {loading ? (
            <div className="rides-grid" aria-busy="true" aria-label="Loading rides">
              {[1, 2, 3, 4, 5, 6].map((item) => (
                <div key={item} className="skeleton-ride-card">
                  <div className="skeleton-row-between">
                    <div className="skeleton skeleton-line" style={{ width: '42%', height: '20px' }} />
                    <div className="skeleton skeleton-line" style={{ width: '22%', height: '22px' }} />
                  </div>
                  <div className="skeleton-route-block">
                    <div className="skeleton skeleton-line" style={{ width: '78%' }} />
                    <div className="skeleton skeleton-line" style={{ width: '64%' }} />
                  </div>
                  <div className="skeleton-row-between" style={{ paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
                    <div className="skeleton skeleton-line" style={{ width: '44%', height: '14px' }} />
                    <div className="skeleton skeleton-line" style={{ width: '26%', height: '28px', borderRadius: '8px' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : rides.length === 0 ? (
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
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </div>
              <h3>{hasSearched ? 'No exact route matches' : 'No rides posted yet'}</h3>
              <p>
                {hasSearched
                  ? 'No exact route matches found. Check recommended nearby rides below or reset your search.'
                  : 'There are no active campus rides listed right now. Check back soon or offer seats on your commute.'}
              </p>
              {hasSearched && (
                <button type="button" onClick={handleClear} className="btn btn-outline btn-sm">
                  Reset Search
                </button>
              )}
            </div>
          ) : filteredByControls.length === 0 ? (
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
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                </svg>
              </div>
              <h3>No rides match your filters</h3>
              <p>Try increasing the maximum price or lowering the minimum available seats.</p>
              <button type="button" onClick={handleClearFilters} className="btn btn-outline btn-sm">
                Clear Filters
              </button>
            </div>
          ) : displayedRides.length === 0 ? (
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
                  <circle cx="6" cy="19" r="3" />
                  <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
                  <circle cx="18" cy="5" r="3" />
                </svg>
              </div>
              <h3>No rides in {activeCategoryObj.label}</h3>
              <p>
                {activeCategory === 'leaving'
                  ? `No rides currently departing from ${CAMPUS_LOCATION}.`
                  : activeCategory === 'to_campus'
                  ? `No rides currently heading to ${CAMPUS_LOCATION}.`
                  : `No non-campus city routes found matching your current search.`}
              </p>
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className="btn btn-outline btn-sm"
              >
                View All Rides
              </button>
            </div>
          ) : (
            <div className="rides-grid">
              {displayedRides.map((ride) => (
                <RideCard key={ride._id} ride={ride} />
              ))}
            </div>
          )}
        </section>

        {/* Smart Ride Recommendations Section */}
        {hasSearched && (from.trim() || to.trim()) && (
          <section className="recommended-section">
            <div className="recommended-banner">
              <div className="recommended-title-group">
                <span className="recommended-kicker">Smart Match</span>
                <h2>Recommended Rides For You</h2>
                <p>
                  Nearby pickup or similar destination matches ranked by route proximity, departure time, seats, and fare.
                </p>
              </div>
              {!recLoading && uniqueRecommendations.length > 0 && (
                <span className="results-count">
                  {uniqueRecommendations.length}{' '}
                  {uniqueRecommendations.length === 1 ? 'recommendation' : 'recommendations'}
                </span>
              )}
            </div>

            {recLoading ? (
              <div className="rides-grid" aria-busy="true" aria-label="Finding nearby matches">
                {[1, 2].map((item) => (
                  <div key={item} className="skeleton-ride-card">
                    <div className="skeleton-row-between">
                      <div className="skeleton skeleton-line" style={{ width: '40%', height: '20px' }} />
                      <div className="skeleton skeleton-line" style={{ width: '20%', height: '22px' }} />
                    </div>
                    <div className="skeleton-route-block">
                      <div className="skeleton skeleton-line" style={{ width: '75%' }} />
                      <div className="skeleton skeleton-line" style={{ width: '60%' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : uniqueRecommendations.length === 0 ? (
              <div className="empty-state-modern">
                <h3>No nearby recommendations</h3>
                <p>No additional nearby rides matched within your departure time window.</p>
              </div>
            ) : (
              <div className="rides-grid">
                {uniqueRecommendations.map((rec) => (
                  <RideCard
                    key={rec.ride._id}
                    ride={rec.ride}
                    matchInfo={{ score: rec.score, reasons: rec.reasons }}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export default Home;
