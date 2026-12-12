import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

// Derive 1-2 uppercase initials from student name
const getInitials = (name) => {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
};

function MyProfile() {
  const { updateUser } = useAuth();

  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState(null);
  const [myReports, setMyReports] = useState([]);
  const [reportsError, setReportsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');

  useEffect(() => {
    const fetchProfile = async () => {
      setLoading(true);
      setError('');
      setReportsError('');
      try {
        const [profileRes, reportsRes] = await Promise.allSettled([
          axios.get('/api/auth/profile'),
          axios.get('/api/reports/mine'),
        ]);

        if (profileRes.status === 'fulfilled') {
          const userData = profileRes.value.data.user;
          setProfile(userData);
          setStats(profileRes.value.data.stats);
          setNameInput(userData.name || '');
          setPhoneInput(userData.phone || '');
        } else {
          setError(
            profileRes.reason?.response?.data?.message || 'Failed to load profile.'
          );
        }

        if (reportsRes.status === 'fulfilled') {
          setMyReports(reportsRes.value.data.reports || []);
        } else {
          setReportsError('Could not load your submitted reports.');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []);

  const handleStartEdit = () => {
    setSaveError('');
    setSaveSuccess('');
    setNameInput(profile?.name || '');
    setPhoneInput(profile?.phone || '');
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setSaveError('');
    setIsEditing(false);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (saving) return;

    setSaveError('');
    setSaveSuccess('');
    setSaving(true);

    try {
      const res = await axios.patch('/api/auth/profile', {
        name: nameInput,
        phone: phoneInput,
      });
      setProfile(res.data.user);
      updateUser(res.data.user);
      setIsEditing(false);
      setSaveSuccess(res.data.message || 'Profile updated successfully!');
    } catch (err) {
      setSaveError(err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div aria-busy="true" aria-label="Loading profile">
        <div className="skeleton-card" style={{ marginBottom: '18px' }}>
          <div className="skeleton skeleton-line skeleton-line-lg" />
          <div className="skeleton skeleton-line" />
        </div>
        <div className="skeleton-card">
          <div className="skeleton skeleton-line skeleton-line-lg" />
          <div className="skeleton skeleton-line" />
        </div>
      </div>
    );
  }
  if (error) return <div className="error-msg">{error}</div>;
  if (!profile) return null;

  return (
    <div>
      {/* Balanced Dark Navy Profile Header */}
      <div className="profile-header-card">
        <div className="profile-identity">
          <div className="profile-avatar-lg">{getInitials(profile.name)}</div>
          <div>
            <h1>{profile.name}</h1>
            <p>
              {profile.usn} • Member since{' '}
              {profile.createdAt
                ? new Date(profile.createdAt).toLocaleDateString()
                : 'N/A'}
            </p>
          </div>
        </div>

        {!isEditing && (
          <button type="button" onClick={handleStartEdit} className="btn btn-primary btn-sm">
            Edit Profile
          </button>
        )}
      </div>

      {/* Student Profile Details Card */}
      <div className="card">
        <h2 style={{ fontSize: '18px', marginBottom: '12px' }}>Account Details</h2>

        {saveSuccess && <div className="success-msg">{saveSuccess}</div>}
        {saveError && <div className="error-msg">{saveError}</div>}

        {isEditing ? (
          <form onSubmit={handleSaveProfile}>
            <div className="form-grid-2">
              <div className="form-group">
                <label htmlFor="profile-name">Full Name</label>
                <input
                  id="profile-name"
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="profile-phone">Phone Number</label>
                <input
                  id="profile-phone"
                  type="text"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>College Email (Read-only)</label>
                <input
                  type="email"
                  value={profile.email}
                  readOnly
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                />
              </div>

              <div className="form-group">
                <label>USN (Read-only)</label>
                <input
                  type="text"
                  value={profile.usn}
                  readOnly
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                />
              </div>
            </div>

            <div className="actions-row" style={{ marginTop: '14px' }}>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="btn btn-outline btn-sm"
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="profile-info-grid">
            <div className="profile-info-item">
              <div className="profile-info-label">Full Name</div>
              <div className="profile-info-value">{profile.name}</div>
            </div>
            <div className="profile-info-item">
              <div className="profile-info-label">College Email</div>
              <div className="profile-info-value">{profile.email}</div>
            </div>
            <div className="profile-info-item">
              <div className="profile-info-label">USN</div>
              <div className="profile-info-value">{profile.usn}</div>
            </div>
            <div className="profile-info-item">
              <div className="profile-info-label">Phone Number</div>
              <div className="profile-info-value">{profile.phone}</div>
            </div>
          </div>
        )}
      </div>

      {/* Activity Statistics Dashboard */}
      {stats && (
        <div className="card">
          <div className="dashboard-card-header" style={{ paddingBottom: '12px' }}>
            <div>
              <h2 style={{ fontSize: '18px' }}>Ride Activity Dashboard</h2>
              <p className="page-subtitle">Live summary from your posted rides and bookings.</p>
            </div>
            <div className="actions-row">
              <Link to="/my-rides" className="btn btn-outline btn-sm">
                My Rides
              </Link>
              <Link to="/my-bookings" className="btn btn-outline btn-sm">
                My Bookings
              </Link>
            </div>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-card-value">{stats.totalRidesPosted}</div>
              <div className="stat-card-label">Rides Posted</div>
            </div>

            <div className="stat-card">
              <div className="stat-card-value">{stats.totalAvailableSeatsOpenRides}</div>
              <div className="stat-card-label">
                Available Seats ({stats.openRidesCount} open ride
                {stats.openRidesCount === 1 ? '' : 's'})
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-card-value">
                {stats.totalEstimatedRouteDistanceKm != null
                  ? `~${stats.totalEstimatedRouteDistanceKm} km`
                  : 'N/A'}
              </div>
              <div className="stat-card-label">
                Est. Route Distance ({stats.ridesWithDistanceCount} of{' '}
                {stats.totalRidesPosted} posted ride
                {stats.totalRidesPosted === 1 ? '' : 's'} with route data)
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-card-value">{stats.totalBookingRequestsMade}</div>
              <div className="stat-card-label">Booking Requests Made</div>
            </div>

            <div className="stat-card" style={{ borderLeft: '3px solid var(--success)' }}>
              <div className="stat-card-value" style={{ color: 'var(--success-text)' }}>
                {stats.acceptedBookingsCount}
              </div>
              <div className="stat-card-label">Accepted Bookings</div>
            </div>

            <div className="stat-card" style={{ borderLeft: '3px solid var(--warning)' }}>
              <div className="stat-card-value" style={{ color: 'var(--warning-text)' }}>
                {stats.pendingBookingsCount}
              </div>
              <div className="stat-card-label">Pending Bookings</div>
            </div>

            <div className="stat-card" style={{ borderLeft: '3px solid var(--danger-border)' }}>
              <div className="stat-card-value" style={{ color: 'var(--danger-text)' }}>
                {stats.rejectedBookingsCount}
              </div>
              <div className="stat-card-label">Rejected Bookings</div>
            </div>
          </div>
        </div>
      )}

      {/* Submitted Reports Status Section */}
      <div className="card" style={{ marginTop: '20px' }}>
        <div className="section-header" style={{ marginBottom: '12px' }}>
          <h2>My Submitted Reports</h2>
          <span className="muted" style={{ fontSize: '13px' }}>
            {myReports.length} total
          </span>
        </div>

        {reportsError && <div className="error-msg">{reportsError}</div>}

        {myReports.length === 0 ? (
          <p className="muted" style={{ fontSize: '14px' }}>
            You have not submitted any reports.
          </p>
        ) : (
          <div className="booking-list" style={{ marginTop: 0 }}>
            {myReports.map((rep) => {
              const statusClass =
                rep.status === 'resolved'
                  ? 'badge-accepted'
                  : rep.status === 'dismissed'
                    ? 'badge-cancelled'
                    : 'badge-pending';
              const targetSummary =
                rep.targetType === 'ride'
                  ? rep.targetRide
                    ? `Ride: ${rep.targetRide.from} → ${rep.targetRide.to} (${rep.targetRide.date})`
                    : 'Ride (removed)'
                  : rep.targetUser
                    ? `User: ${rep.targetUser.name} (${rep.targetUser.usn})`
                    : 'Reported User';

              return (
                <div key={rep._id} className="card-subtle" style={{ marginBottom: '10px' }}>
                  <div className="dashboard-card-header" style={{ marginBottom: '6px' }}>
                    <div className="actions-row">
                      <span className="badge badge-pending">
                        {String(rep.category || '').replace(/_/g, ' ')}
                      </span>
                      <span className={`badge ${statusClass}`}>
                        {String(rep.status || '').replace(/_/g, ' ')}
                      </span>
                    </div>
                    <span className="muted" style={{ fontSize: '12px' }}>
                      {new Date(rep.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <div style={{ fontWeight: 600, fontSize: '14px', marginBottom: '4px' }}>
                    {targetSummary}
                  </div>
                  <p style={{ fontSize: '13.5px', color: 'var(--navy-800)' }}>{rep.description}</p>

                  {rep.evidenceReference && (
                    <div className="muted" style={{ fontSize: '12px', marginTop: '6px' }}>
                      <strong>Reference:</strong> {rep.evidenceReference}
                    </div>
                  )}

                  {rep.adminAction && rep.adminAction !== 'none' && (
                    <div className="muted" style={{ fontSize: '12.5px', marginTop: '6px' }}>
                      <strong>Outcome:</strong>{' '}
                      {String(rep.adminAction).replace(/_/g, ' ')}
                      {rep.reviewedAt
                        ? ` · Updated ${new Date(rep.reviewedAt).toLocaleDateString()}`
                        : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default MyProfile;
