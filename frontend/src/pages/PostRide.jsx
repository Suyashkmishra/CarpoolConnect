import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';

const MAX_RECURRING_RIDES = 30;
const WEEKDAYS = [
  { label: 'Mon', value: 1 },
  { label: 'Tue', value: 2 },
  { label: 'Wed', value: 3 },
  { label: 'Thu', value: 4 },
  { label: 'Fri', value: 5 },
  { label: 'Sat', value: 6 },
  { label: 'Sun', value: 0 },
];

// Get today's local date string in YYYY-MM-DD without UTC shift
const getTodayLocalString = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Parse YYYY-MM-DD in UTC so day-of-week math never shifts across timezones
const parseDateUTC = (dateStr) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== dateStr) return null;
  return dt;
};

// Compute matching dates client-side for live preview & validation
const getPreviewDates = ({ repeatType, startDate, endDate, customDays }) => {
  if (repeatType === 'none' || !startDate || !endDate) return { dates: [], error: '' };
  const todayStr = getTodayLocalString();
  if (startDate < todayStr) return { dates: [], error: 'Start date cannot be in the past.' };
  if (endDate < startDate) return { dates: [], error: 'End date cannot be before start date.' };
  if (repeatType === 'custom' && customDays.length === 0) {
    return { dates: [], error: 'Select at least one weekday.' };
  }

  const startUTC = parseDateUTC(startDate);
  const endUTC = parseDateUTC(endDate);
  if (!startUTC || !endUTC) return { dates: [], error: 'Invalid date.' };

  const allowed =
    repeatType === 'weekdays'
      ? new Set([1, 2, 3, 4, 5])
      : repeatType === 'custom'
      ? new Set(customDays)
      : null;

  const dates = [];
  const cursor = new Date(startUTC.getTime());
  while (cursor.getTime() <= endUTC.getTime()) {
    if (!allowed || allowed.has(cursor.getUTCDay())) {
      dates.push(cursor.toISOString().slice(0, 10));
      if (dates.length > MAX_RECURRING_RIDES) {
        return {
          dates,
          error: `Maximum ${MAX_RECURRING_RIDES} rides allowed per submission.`,
        };
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  if (dates.length === 0) {
    return { dates: [], error: 'No matching dates in the selected range.' };
  }

  return { dates, error: '' };
};

function PostRide() {
  const [formData, setFormData] = useState({
    from: '',
    to: '',
    date: '',
    time: '',
    totalSeats: 3,
    pricePerSeat: '',
  });
  const [repeatType, setRepeatType] = useState('none');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [customDays, setCustomDays] = useState([1, 2, 3, 4, 5]);

  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [failedDates, setFailedDates] = useState([]);
  const [loading, setLoading] = useState(false);

  const isSubmittingRef = useRef(false);
  const navigate = useNavigate();

  const todayStr = getTodayLocalString();
  const isRecurring = repeatType !== 'none';
  const preview = getPreviewDates({ repeatType, startDate, endDate, customDays });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleRepeatChange = (nextType) => {
    setRepeatType(nextType);
    setError('');
    setSuccessMessage('');
    setFailedDates([]);
    if (nextType !== 'none' && !startDate && formData.date) {
      setStartDate(formData.date);
    }
  };

  const toggleWeekday = (dayValue) => {
    setCustomDays((prev) =>
      prev.includes(dayValue) ? prev.filter((d) => d !== dayValue) : [...prev, dayValue]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;

    setError('');
    setSuccessMessage('');
    setFailedDates([]);

    if (isRecurring && preview.error) {
      setError(preview.error);
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      const payload = isRecurring
        ? {
            from: formData.from,
            to: formData.to,
            time: formData.time,
            totalSeats: formData.totalSeats,
            pricePerSeat: formData.pricePerSeat,
            repeatType,
            startDate,
            endDate,
            customDays: repeatType === 'custom' ? customDays : [],
          }
        : formData;

      const res = await axios.post('/api/rides', payload);

      if (!isRecurring) {
        navigate('/my-rides');
        return;
      }

      setSuccessMessage(
        res.data.message || `Successfully created ${res.data.createdCount} ride(s)!`
      );
      setFailedDates(res.data.failedDates || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to post ride.');
      if (err.response?.data?.failedDates) {
        setFailedDates(err.response.data.failedDates);
      }
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="form-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Post a Ride</h1>
          <p className="page-subtitle">
            Share empty seats along your campus route for a single trip or recurring schedule.
          </p>
        </div>
      </div>

      <div className="card">
        {error && <div className="error-msg">{error}</div>}
        {successMessage && (
          <div className="success-msg">
            <p>{successMessage}</p>
            <p style={{ marginTop: '6px' }}>
              <Link to="/my-rides">View in My Rides</Link>
            </p>
          </div>
        )}
        {failedDates.length > 0 && (
          <div className="warning-msg">
            <strong>Skipped / Failed Dates:</strong>
            <ul style={{ marginLeft: '18px', marginTop: '4px' }}>
              {failedDates.map((item) => (
                <li key={item.date}>
                  {item.date} — {item.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-section">
            <div className="form-section-title">Route Details</div>
            <div className="form-grid-2">
              <div className="form-group">
                <label htmlFor="post-from">Pickup Location (From)</label>
                <input
                  id="post-from"
                  type="text"
                  name="from"
                  value={formData.from}
                  onChange={handleChange}
                  placeholder="e.g. RT Nagar, Bengaluru"
                  required
                />
                <span className="form-hint">Include area &amp; city for accurate route map</span>
              </div>

              <div className="form-group">
                <label htmlFor="post-to">Destination (To)</label>
                <input
                  id="post-to"
                  type="text"
                  name="to"
                  value={formData.to}
                  onChange={handleChange}
                  placeholder="e.g. Majestic Metro, Bengaluru"
                  required
                />
                <span className="form-hint">Example: Atria Institute of Technology</span>
              </div>
            </div>
          </div>

          <div className="form-section">
            <div className="form-section-title">Schedule, Capacity &amp; Fare</div>
            <div className="form-grid-2">
              {!isRecurring && (
                <div className="form-group">
                  <label htmlFor="post-date">Date</label>
                  <input
                    id="post-date"
                    type="date"
                    name="date"
                    value={formData.date}
                    onChange={handleChange}
                    required
                  />
                </div>
              )}

              <div className="form-group">
                <label htmlFor="post-time">Departure Time</label>
                <input
                  id="post-time"
                  type="time"
                  name="time"
                  value={formData.time}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="post-seats">Total Seats</label>
                <input
                  id="post-seats"
                  type="number"
                  name="totalSeats"
                  min="1"
                  step="1"
                  value={formData.totalSeats}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="post-price">Price per Seat (₹)</label>
                <input
                  id="post-price"
                  type="number"
                  name="pricePerSeat"
                  min="0"
                  value={formData.pricePerSeat}
                  onChange={handleChange}
                  placeholder="e.g. 50"
                  required
                />
              </div>
            </div>
          </div>

          {/* Repeat Ride section */}
          <div className="repeat-card">
            <label htmlFor="repeat-type" className="repeat-card-title" style={{ display: 'block' }}>
              Repeat Ride
            </label>
            <select
              id="repeat-type"
              value={repeatType}
              onChange={(e) => handleRepeatChange(e.target.value)}
              className="repeat-select"
            >
              <option value="none">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekdays">Weekdays (Monday to Friday)</option>
              <option value="custom">Custom days</option>
            </select>

            {isRecurring && (
              <div className="repeat-dates-row">
                <div className="form-group">
                  <label htmlFor="repeat-start">Start Date</label>
                  <input
                    id="repeat-start"
                    type="date"
                    min={todayStr}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="repeat-end">End Date</label>
                  <input
                    id="repeat-end"
                    type="date"
                    min={startDate || todayStr}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            {repeatType === 'custom' && (
              <div className="weekday-pills">
                {WEEKDAYS.map((day) => {
                  const selected = customDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleWeekday(day.value)}
                      className={`weekday-pill ${selected ? 'weekday-pill-active' : ''}`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            )}

            {isRecurring && startDate && endDate && (
              <p className={`repeat-preview ${preview.error ? 'repeat-preview-error' : ''}`}>
                {preview.error
                  ? preview.error
                  : `Will create ${preview.dates.length} ride${preview.dates.length === 1 ? '' : 's'} (max ${MAX_RECURRING_RIDES}).`}
              </p>
            )}
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Posting...' : isRecurring ? 'Post Recurring Rides' : 'Post Ride'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default PostRide;
