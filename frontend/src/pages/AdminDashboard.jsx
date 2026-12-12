import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

const ADMIN_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'users', label: 'Users' },
  { key: 'rides', label: 'Rides' },
  { key: 'reports', label: 'Reports' },
  { key: 'safety', label: 'Safety' },
];

const formatLabel = (value = '') =>
  String(value).replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

function AdminDashboard() {
  const { user: currentAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');

  // Shared feedback
  const [actionSuccess, setActionSuccess] = useState('');
  const [actionError, setActionError] = useState('');

  // Overview state
  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);

  // Users state
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [loadingUserDetail, setLoadingUserDetail] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [processingUserId, setProcessingUserId] = useState(null);

  // Rides state
  const [rides, setRides] = useState([]);
  const [ridesLoading, setRidesLoading] = useState(false);
  const [rideSearch, setRideSearch] = useState('');
  const [rideStatusFilter, setRideStatusFilter] = useState('all');
  const [rideReportedOnly, setRideReportedOnly] = useState(false);
  const [removeRideTarget, setRemoveRideTarget] = useState(null);
  const [removeRideReason, setRemoveRideReason] = useState('');
  const [removingRideId, setRemovingRideId] = useState(null);

  // Reports & Safety state
  const [reports, setReports] = useState([]);
  const [reportStatusCounts, setReportStatusCounts] = useState({
    pending: 0,
    under_review: 0,
    resolved: 0,
    dismissed: 0,
  });
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportSearch, setReportSearch] = useState('');
  const [reportStatusFilter, setReportStatusFilter] = useState('all');
  const [reportCategoryFilter, setReportCategoryFilter] = useState('all');
  const [reportTargetFilter, setReportTargetFilter] = useState('all');
  const [reviewReportTarget, setReviewReportTarget] = useState(null);
  const [reviewStatus, setReviewStatus] = useState('under_review');
  const [reviewAction, setReviewAction] = useState('none');
  const [reviewNote, setReviewNote] = useState('');
  const [savingReport, setSavingReport] = useState(false);

  const loadOverview = async () => {
    setOverviewLoading(true);
    try {
      const res = await axios.get('/api/admin/overview');
      setOverview(res.data);
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to load admin overview.');
    } finally {
      setOverviewLoading(false);
    }
  };

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const res = await axios.get('/api/admin/users', {
        params: {
          search: userSearch,
          status: userStatusFilter,
          role: userRoleFilter,
        },
      });
      setUsers(res.data.users || []);
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to load users.');
    } finally {
      setUsersLoading(false);
    }
  };

  const loadRides = async () => {
    setRidesLoading(true);
    try {
      const res = await axios.get('/api/admin/rides', {
        params: {
          search: rideSearch,
          status: rideStatusFilter,
          reportedOnly: rideReportedOnly ? 'true' : 'false',
        },
      });
      setRides(res.data.rides || []);
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to load rides.');
    } finally {
      setRidesLoading(false);
    }
  };

  const loadReports = async (safetyOnly = false) => {
    setReportsLoading(true);
    try {
      const res = await axios.get('/api/admin/reports', {
        params: {
          status: safetyOnly ? 'all' : reportStatusFilter,
          category: safetyOnly ? 'all' : reportCategoryFilter,
          targetType: safetyOnly ? 'all' : reportTargetFilter,
          safetyOnly: safetyOnly ? 'true' : 'false',
          search: safetyOnly ? '' : reportSearch,
        },
      });
      setReports(res.data.reports || []);
      if (res.data.statusCounts) {
        setReportStatusCounts(res.data.statusCounts);
      }
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to load reports.');
    } finally {
      setReportsLoading(false);
    }
  };

  useEffect(() => {
    setActionError('');
    setActionSuccess('');
    if (activeTab === 'overview') {
      loadOverview();
    } else if (activeTab === 'users') {
      loadUsers();
    } else if (activeTab === 'rides') {
      loadRides();
    } else if (activeTab === 'reports') {
      loadReports(false);
    } else if (activeTab === 'safety') {
      loadReports(true);
    }
  }, [activeTab]);

  // Refetch filtered queries when filters change inside active tab
  useEffect(() => {
    if (activeTab === 'users') loadUsers();
  }, [userStatusFilter, userRoleFilter]);

  useEffect(() => {
    if (activeTab === 'rides') loadRides();
  }, [rideStatusFilter, rideReportedOnly]);

  useEffect(() => {
    if (activeTab === 'reports') loadReports(false);
  }, [reportStatusFilter, reportCategoryFilter, reportTargetFilter]);

  const handleOpenUserDetail = async (userId) => {
    setLoadingUserDetail(true);
    setActionError('');
    try {
      const res = await axios.get(`/api/admin/users/${userId}`);
      setSelectedUserDetail(res.data);
    } catch (err) {
      setActionError(err.response?.data?.message || 'Could not load user details.');
    } finally {
      setLoadingUserDetail(false);
    }
  };

  const handleConfirmSuspend = async (e) => {
    e.preventDefault();
    if (!suspendTarget) return;
    setActionError('');
    setActionSuccess('');
    setProcessingUserId(suspendTarget._id);
    try {
      const res = await axios.patch(`/api/admin/users/${suspendTarget._id}/suspend`, {
        reason: suspendReason,
      });
      setActionSuccess(res.data.message);
      setSuspendTarget(null);
      setSuspendReason('');
      loadUsers();
      if (selectedUserDetail?.user?._id === suspendTarget._id) {
        handleOpenUserDetail(suspendTarget._id);
      }
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to suspend user.');
    } finally {
      setProcessingUserId(null);
    }
  };

  const handleReactivateUser = async (targetUser) => {
    const confirmed = window.confirm(
      `Reactivate ${targetUser.name} (${targetUser.usn})? They will be able to post and book rides again.`
    );
    if (!confirmed) return;

    setActionError('');
    setActionSuccess('');
    setProcessingUserId(targetUser._id);
    try {
      const res = await axios.patch(`/api/admin/users/${targetUser._id}/reactivate`, {
        reason: 'Reactivated after administrator review',
      });
      setActionSuccess(res.data.message);
      loadUsers();
      if (selectedUserDetail?.user?._id === targetUser._id) {
        handleOpenUserDetail(targetUser._id);
      }
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to reactivate user.');
    } finally {
      setProcessingUserId(null);
    }
  };

  const handleConfirmRemoveRide = async (e) => {
    e.preventDefault();
    if (!removeRideTarget) return;
    const confirmed = window.confirm(
      `Remove ride ${removeRideTarget.from} → ${removeRideTarget.to}? Any active passenger bookings will be cancelled while preserving booking history.`
    );
    if (!confirmed) return;

    setActionError('');
    setActionSuccess('');
    setRemovingRideId(removeRideTarget._id);
    try {
      const res = await axios.delete(`/api/admin/rides/${removeRideTarget._id}`, {
        data: { reason: removeRideReason },
      });
      setActionSuccess(
        `${res.data.message} (${res.data.cancelledBookingsCount} active booking(s) cancelled)`
      );
      setRemoveRideTarget(null);
      setRemoveRideReason('');
      loadRides();
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to remove ride.');
    } finally {
      setRemovingRideId(null);
    }
  };

  const openReportReview = (report) => {
    setReviewReportTarget(report);
    setReviewStatus(report.status === 'pending' ? 'under_review' : report.status);
    setReviewAction(report.adminAction || 'none');
    setReviewNote(report.adminNote || '');
  };

  const handleSaveReportDecision = async (e) => {
    e.preventDefault();
    if (!reviewReportTarget) return;
    if (
      (reviewStatus === 'resolved' || reviewStatus === 'dismissed') &&
      !window.confirm(
        `Confirm marking this report as ${formatLabel(reviewStatus)}? The reporter will receive a status notification.`
      )
    ) {
      return;
    }
    setActionError('');
    setActionSuccess('');
    setSavingReport(true);
    try {
      const res = await axios.patch(`/api/admin/reports/${reviewReportTarget._id}`, {
        status: reviewStatus,
        adminAction: reviewAction,
        adminNote: reviewNote,
      });
      setActionSuccess(res.data.message);
      setReviewReportTarget(null);
      loadReports(activeTab === 'safety');
      loadOverview();
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to update report.');
    } finally {
      setSavingReport(false);
    }
  };

  return (
    <div className="admin-shell">
      {/* Admin Sidebar Navigation */}
      <aside className="admin-sidebar">
        <div className="admin-sidebar-header">
          <span className="admin-role-pill">Admin Console</span>
          <h2>Moderation</h2>
          <p className="muted" style={{ fontSize: '12px', color: '#94a3b8' }}>
            Signed in as {currentAdmin?.name}
          </p>
        </div>

        <nav className="admin-nav" aria-label="Admin sections">
          {ADMIN_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`admin-nav-btn ${activeTab === tab.key ? 'active' : ''}`}
            >
              <span>{tab.label}</span>
              {tab.key === 'reports' && overview?.stats?.pendingReports > 0 && (
                <span className="admin-nav-badge">{overview.stats.pendingReports}</span>
              )}
              {tab.key === 'safety' && overview?.stats?.safetyPendingReports > 0 && (
                <span className="admin-nav-badge admin-nav-badge-alert">
                  {overview.stats.safetyPendingReports}
                </span>
              )}
            </button>
          ))}
        </nav>
      </aside>

      {/* Admin Workspace Panel */}
      <section className="admin-workspace">
        {actionSuccess && <div className="success-msg">{actionSuccess}</div>}
        {actionError && <div className="error-msg">{actionError}</div>}

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div>
            <div className="admin-welcome-banner">
              <div>
                <span className="admin-role-pill">Administrator Workspace</span>
                <h1>Welcome back, {currentAdmin?.name || 'Admin'}</h1>
                <p>
                  Monitor campus ride activity, review student reports, and manage platform safety from one place.
                </p>
              </div>
              <button type="button" onClick={loadOverview} className="btn btn-outline btn-sm" style={{ backgroundColor: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.22)' }}>
                Refresh Data
              </button>
            </div>

            {overviewLoading ? (
              <div className="admin-stats-grid">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="skeleton-card">
                    <div className="skeleton skeleton-line skeleton-line-lg" />
                    <div className="skeleton skeleton-line skeleton-line-sm" />
                  </div>
                ))}
              </div>
            ) : overview ? (
              <>
                {/* Real Database Statistics */}
                <div className="admin-stats-grid">
                  <div className="stat-card">
                    <div className="stat-card-value">{overview.stats.studentUsers}</div>
                    <div className="stat-card-label">
                      Registered Students ({overview.stats.suspendedUsers} suspended)
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-card-value">{overview.stats.totalRides}</div>
                    <div className="stat-card-label">Total Rides Posted</div>
                  </div>
                  <div className="stat-card" style={{ borderLeft: '3px solid var(--primary)' }}>
                    <div className="stat-card-value">{overview.stats.activeRides}</div>
                    <div className="stat-card-label">
                      Active Rides ({overview.stats.openRides} open · {overview.stats.fullRides} full)
                    </div>
                  </div>
                  <div className="stat-card" style={{ borderLeft: '3px solid var(--success)' }}>
                    <div className="stat-card-value">{overview.stats.completedRides}</div>
                    <div className="stat-card-label">Completed Rides</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-card-value">{overview.stats.totalBookings}</div>
                    <div className="stat-card-label">
                      Total Bookings ({overview.stats.acceptedBookings} accepted)
                    </div>
                  </div>
                  <div className="stat-card" style={{ borderLeft: '3px solid var(--warning)' }}>
                    <div className="stat-card-value">{overview.stats.pendingReports}</div>
                    <div className="stat-card-label">
                      Pending Reports ({overview.stats.safetyPendingReports} safety open)
                    </div>
                  </div>
                </div>

                {/* Quick Management Shortcuts */}
                <div className="admin-quick-section">
                  <h2 className="admin-section-heading">Quick Management Actions</h2>
                  <div className="admin-quick-actions">
                    <button
                      type="button"
                      onClick={() => setActiveTab('users')}
                      className="admin-quick-btn"
                    >
                      <span className="admin-quick-title">Manage Users</span>
                      <span className="admin-quick-sub">
                        {overview.stats.totalUsers} accounts · suspend or reactivate
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('rides')}
                      className="admin-quick-btn"
                    >
                      <span className="admin-quick-title">Manage Rides</span>
                      <span className="admin-quick-sub">
                        {overview.stats.activeRides} active rides · inspect &amp; moderate
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reports')}
                      className="admin-quick-btn"
                    >
                      <span className="admin-quick-title">Review Reports</span>
                      <span className="admin-quick-sub">
                        {overview.stats.pendingReports} pending · {overview.stats.underReviewReports} in review
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('safety')}
                      className="admin-quick-btn admin-quick-btn-safety"
                    >
                      <span className="admin-quick-title">Safety Center</span>
                      <span className="admin-quick-sub">
                        {overview.stats.safetyPendingReports} open safety incidents
                      </span>
                    </button>
                  </div>
                </div>

                {/* Recent Platform Activity */}
                <div className="admin-two-col">
                  {/* Pending Reports Requiring Attention */}
                  <div className="card">
                    <div className="dashboard-card-header" style={{ paddingBottom: '10px', marginBottom: '12px' }}>
                      <h3 style={{ fontSize: '16px' }}>Pending Reports</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('reports')}
                        className="btn btn-outline btn-sm"
                      >
                        Review All
                      </button>
                    </div>
                    {!overview.pendingReportsList || overview.pendingReportsList.length === 0 ? (
                      <p className="muted">No pending reports requiring attention.</p>
                    ) : (
                      <div className="admin-feed">
                        {overview.pendingReportsList.map((rep) => (
                          <div key={rep._id} className="admin-feed-item">
                            <div className="admin-feed-top">
                              <span className="badge badge-pending">{formatLabel(rep.category)}</span>
                              <button
                                type="button"
                                onClick={() => openReportReview(rep)}
                                className="toolbar-clear-btn"
                                style={{ padding: '2px 6px', fontSize: '12px' }}
                              >
                                Review
                              </button>
                            </div>
                            <p style={{ fontSize: '13px', marginTop: '6px' }}>{rep.description}</p>
                            <span className="muted" style={{ fontSize: '11.5px' }}>
                              By {rep.reporter?.name || 'Student'} ({rep.reporter?.usn}) ·{' '}
                              {new Date(rep.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recently Posted Rides */}
                  <div className="card">
                    <div className="dashboard-card-header" style={{ paddingBottom: '10px', marginBottom: '12px' }}>
                      <h3 style={{ fontSize: '16px' }}>Recently Posted Rides</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('rides')}
                        className="btn btn-outline btn-sm"
                      >
                        Manage Rides
                      </button>
                    </div>
                    {!overview.recentRides || overview.recentRides.length === 0 ? (
                      <p className="muted">No rides posted yet.</p>
                    ) : (
                      <div className="admin-feed">
                        {overview.recentRides.map((r) => (
                          <div key={r._id} className="admin-feed-item">
                            <div className="admin-feed-top">
                              <strong style={{ color: 'var(--navy-900)' }}>
                                {r.from} → {r.to}
                              </strong>
                              <span className={`badge badge-${r.status}`}>{r.status}</span>
                            </div>
                            <div className="muted" style={{ fontSize: '12px', marginTop: '4px' }}>
                              {r.date} at {r.time} · Driver: {r.driver?.name || 'Student'} ({r.driver?.usn}) · ₹{r.pricePerSeat}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recent Bookings */}
                  <div className="card">
                    <div className="dashboard-card-header" style={{ paddingBottom: '10px', marginBottom: '12px' }}>
                      <h3 style={{ fontSize: '16px' }}>Recent Bookings</h3>
                    </div>
                    {!overview.recentBookings || overview.recentBookings.length === 0 ? (
                      <p className="muted">No bookings recorded yet.</p>
                    ) : (
                      <div className="admin-feed">
                        {overview.recentBookings.map((b) => (
                          <div key={b._id} className="admin-feed-item">
                            <div className="admin-feed-top">
                              <strong>
                                {b.rider?.name || 'Student'} ({b.rider?.usn}) · {b.seats} seat(s)
                              </strong>
                              <span className={`badge badge-${b.status}`}>{b.status}</span>
                            </div>
                            <div className="muted" style={{ fontSize: '12px', marginTop: '4px' }}>
                              {b.ride
                                ? `${b.ride.from} → ${b.ride.to} (${b.ride.date})`
                                : 'Associated ride removed'}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recently Registered Students */}
                  <div className="card">
                    <div className="dashboard-card-header" style={{ paddingBottom: '10px', marginBottom: '12px' }}>
                      <h3 style={{ fontSize: '16px' }}>Recently Registered Students</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('users')}
                        className="btn btn-outline btn-sm"
                      >
                        Manage Users
                      </button>
                    </div>
                    {!overview.recentStudents || overview.recentStudents.length === 0 ? (
                      <p className="muted">No registered students yet.</p>
                    ) : (
                      <div className="admin-feed">
                        {overview.recentStudents.map((stu) => (
                          <div key={stu._id} className="admin-feed-item">
                            <div className="admin-feed-top">
                              <strong>
                                {stu.name} ({stu.usn})
                              </strong>
                              <span
                                className={`badge ${
                                  stu.accountStatus === 'suspended' ? 'badge-rejected' : 'badge-open'
                                }`}
                              >
                                {stu.accountStatus || 'active'}
                              </span>
                            </div>
                            <div className="muted" style={{ fontSize: '12px', marginTop: '4px' }}>
                              Joined {stu.createdAt ? new Date(stu.createdAt).toLocaleDateString() : 'N/A'}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}

        {/* USERS TAB */}
        {activeTab === 'users' && (
          <div>
            <div className="page-header" style={{ marginBottom: '16px' }}>
              <div>
                <h1 className="page-title">User Management</h1>
                <p className="page-subtitle">
                  Search student accounts, inspect activity, and manage suspensions safely.
                </p>
              </div>
            </div>

            <div className="card" style={{ padding: '14px 16px' }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadUsers();
                }}
                className="admin-filter-row"
              >
                <input
                  type="text"
                  placeholder="Search name, USN, or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
                <select
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                >
                  <option value="all">All Roles</option>
                  <option value="student">Students</option>
                  <option value="admin">Admins</option>
                </select>
                <button type="submit" className="btn btn-primary btn-sm">
                  Search
                </button>
              </form>
            </div>

            {usersLoading ? (
              <p className="muted">Loading users...</p>
            ) : users.length === 0 ? (
              <div className="empty-state">
                <h3>No matching users</h3>
                <p>Try adjusting your search query or account status filters.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Name &amp; Role</th>
                      <th>USN</th>
                      <th>Email</th>
                      <th>Registered</th>
                      <th>Status</th>
                      <th>Rides</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => {
                      const isSelf = currentAdmin?.id === u._id;
                      const isSuspended = u.accountStatus === 'suspended';
                      return (
                        <tr key={u._id}>
                          <td>
                            <strong>{u.name}</strong>
                            {u.role === 'admin' && (
                              <span className="badge badge-accepted" style={{ marginLeft: '6px' }}>
                                Admin
                              </span>
                            )}
                          </td>
                          <td>{u.usn}</td>
                          <td>{u.email}</td>
                          <td>{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : 'N/A'}</td>
                          <td>
                            <span className={`badge ${isSuspended ? 'badge-rejected' : 'badge-open'}`}>
                              {u.accountStatus}
                            </span>
                            {isSuspended && u.suspensionReason && (
                              <div className="muted" style={{ fontSize: '11.5px', marginTop: '3px' }}>
                                {u.suspensionReason}
                              </div>
                            )}
                          </td>
                          <td>{u.totalRidesPosted}</td>
                          <td>
                            <div className="actions-row" style={{ gap: '6px' }}>
                              <button
                                type="button"
                                onClick={() => handleOpenUserDetail(u._id)}
                                className="btn btn-outline btn-sm"
                              >
                                View
                              </button>
                              {isSuspended ? (
                                <button
                                  type="button"
                                  onClick={() => handleReactivateUser(u)}
                                  className="btn btn-success btn-sm"
                                  disabled={processingUserId === u._id}
                                >
                                  Reactivate
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSuspendTarget(u);
                                    setSuspendReason('');
                                  }}
                                  className="btn btn-danger btn-sm"
                                  disabled={isSelf || processingUserId === u._id}
                                  title={isSelf ? 'Cannot suspend your own account' : 'Suspend user'}
                                >
                                  Suspend
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* RIDES TAB */}
        {activeTab === 'rides' && (
          <div>
            <div className="page-header" style={{ marginBottom: '16px' }}>
              <div>
                <h1 className="page-title">Ride Moderation</h1>
                <p className="page-subtitle">
                  Inspect listed rides and safely remove rides violating campus guidelines while preserving booking history.
                </p>
              </div>
            </div>

            <div className="card" style={{ padding: '14px 16px' }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadRides();
                }}
                className="admin-filter-row"
              >
                <input
                  type="text"
                  placeholder="Search pickup, destination, or driver..."
                  value={rideSearch}
                  onChange={(e) => setRideSearch(e.target.value)}
                />
                <select
                  value={rideStatusFilter}
                  onChange={(e) => setRideStatusFilter(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="full">Full</option>
                </select>
                <label className="admin-checkbox-label">
                  <input
                    type="checkbox"
                    checked={rideReportedOnly}
                    onChange={(e) => setRideReportedOnly(e.target.checked)}
                  />
                  Reported only
                </label>
                <button type="submit" className="btn btn-primary btn-sm">
                  Search
                </button>
              </form>
            </div>

            {ridesLoading ? (
              <p className="muted">Loading rides...</p>
            ) : rides.length === 0 ? (
              <div className="empty-state">
                <h3>No rides found</h3>
                <p>No rides match your current search or filter settings.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Driver</th>
                      <th>Route</th>
                      <th>Schedule</th>
                      <th>Price</th>
                      <th>Seats</th>
                      <th>Status</th>
                      <th>Reports</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rides.map((r) => (
                      <tr key={r._id}>
                        <td>
                          <strong>{r.driver?.name || 'Unknown'}</strong>
                          <div className="muted" style={{ fontSize: '11.5px' }}>
                            {r.driver?.usn}
                          </div>
                        </td>
                        <td>
                          <div><strong>From:</strong> {r.from}</div>
                          <div><strong>To:</strong> {r.to}</div>
                        </td>
                        <td>
                          {r.date}
                          <div className="muted" style={{ fontSize: '12px' }}>{r.time}</div>
                        </td>
                        <td>₹{r.pricePerSeat}</td>
                        <td>
                          {r.availableSeats} / {r.totalSeats}
                        </td>
                        <td>
                          <span className={`badge badge-${r.status}`}>{r.status}</span>
                        </td>
                        <td>
                          {r.totalReportsCount > 0 ? (
                            <span className="badge badge-pending">
                              {r.openReportsCount} open / {r.totalReportsCount}
                            </span>
                          ) : (
                            <span className="muted">0</span>
                          )}
                        </td>
                        <td>
                          <div className="actions-row" style={{ gap: '6px' }}>
                            <Link to={`/rides/${r._id}`} className="btn btn-outline btn-sm">
                              View
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setRemoveRideTarget(r);
                                setRemoveRideReason('');
                              }}
                              className="btn btn-danger btn-sm"
                              disabled={removingRideId === r._id}
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* REPORTS & SAFETY TABS */}
        {(activeTab === 'reports' || activeTab === 'safety') && (
          <div>
            <div className="page-header" style={{ marginBottom: '16px' }}>
              <div>
                <h1 className="page-title">
                  {activeTab === 'safety' ? 'Safety Incidents & Review' : 'Reports & Complaints'}
                </h1>
                <p className="page-subtitle">
                  {activeTab === 'safety'
                    ? 'Prioritized view of safety concerns, reckless driving, and harassment reports.'
                    : 'Review student-submitted ride and user complaints and record moderation outcomes.'}
                </p>
              </div>
            </div>

            {activeTab === 'safety' && (
              <div className="safety-scope-banner">
                <strong>Safety Scope Note:</strong> Existing passenger Emergency SOS notifications
                alert the ride&apos;s driver in-app only and do <strong>not</strong> automatically
                dispatch to admins or track live GPS location. Students requiring administrative
                intervention appear here when they file a safety-category report.
              </div>
            )}

            {activeTab === 'reports' && (
              <>
                <div className="stats-grid" style={{ marginBottom: '14px' }}>
                  <div className="stat-card" style={{ borderLeft: '3px solid var(--warning)' }}>
                    <div className="stat-card-value">{reportStatusCounts.pending}</div>
                    <div className="stat-card-label">Pending</div>
                  </div>
                  <div className="stat-card" style={{ borderLeft: '3px solid var(--accent-500)' }}>
                    <div className="stat-card-value">{reportStatusCounts.under_review}</div>
                    <div className="stat-card-label">Under Review</div>
                  </div>
                  <div className="stat-card" style={{ borderLeft: '3px solid var(--success)' }}>
                    <div className="stat-card-value">{reportStatusCounts.resolved}</div>
                    <div className="stat-card-label">Resolved</div>
                  </div>
                  <div className="stat-card" style={{ borderLeft: '3px solid var(--border-strong)' }}>
                    <div className="stat-card-value">{reportStatusCounts.dismissed}</div>
                    <div className="stat-card-label">Dismissed</div>
                  </div>
                </div>

                <div className="card" style={{ padding: '14px 16px' }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadReports(false);
                    }}
                    className="admin-filter-row"
                  >
                    <input
                      type="text"
                      value={reportSearch}
                      onChange={(e) => setReportSearch(e.target.value)}
                      placeholder="Search description or evidence..."
                    />
                    <select
                      value={reportStatusFilter}
                      onChange={(e) => setReportStatusFilter(e.target.value)}
                    >
                      <option value="all">All Statuses</option>
                      <option value="pending">Pending</option>
                      <option value="under_review">Under Review</option>
                      <option value="resolved">Resolved</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                    <select
                      value={reportCategoryFilter}
                      onChange={(e) => setReportCategoryFilter(e.target.value)}
                    >
                      <option value="all">All Categories</option>
                      <option value="reckless_driving">Unsafe Driving</option>
                      <option value="harassment">Harassment</option>
                      <option value="misleading_ride">Misleading Ride</option>
                      <option value="no_show">No Show</option>
                      <option value="suspicious_behaviour">Suspicious Behaviour</option>
                      <option value="safety_concern">Safety Concern</option>
                      <option value="overcharging">Overcharging</option>
                      <option value="other">Other</option>
                    </select>
                    <select
                      value={reportTargetFilter}
                      onChange={(e) => setReportTargetFilter(e.target.value)}
                    >
                      <option value="all">All Targets</option>
                      <option value="ride">Ride Reports</option>
                      <option value="user">User Reports</option>
                    </select>
                    <button type="submit" className="btn btn-primary btn-sm">
                      Search
                    </button>
                  </form>
                </div>
              </>
            )}

            {reportsLoading ? (
              <p className="muted">Loading reports...</p>
            ) : reports.length === 0 ? (
              <div className="empty-state">
                <h3>No reports found</h3>
                <p>
                  {activeTab === 'safety'
                    ? 'No safety incidents have been reported.'
                    : 'No reports match the selected filters.'}
                </p>
              </div>
            ) : (
              <div className="booking-list" style={{ marginTop: 0 }}>
                {reports.map((rep) => (
                  <div key={rep._id} className="dashboard-card" style={{ marginBottom: '12px' }}>
                    <div className="dashboard-card-header">
                      <div>
                        <div className="actions-row" style={{ marginBottom: '6px' }}>
                          <span className="badge badge-pending">{formatLabel(rep.category)}</span>
                          {rep.isSafetyIncident && (
                            <span className="badge badge-rejected">Safety Priority</span>
                          )}
                          <span
                            className={`badge ${
                              rep.status === 'resolved'
                                ? 'badge-accepted'
                                : rep.status === 'dismissed'
                                ? 'badge-cancelled'
                                : 'badge-pending'
                            }`}
                          >
                            {formatLabel(rep.status)}
                          </span>
                        </div>
                        <h3 style={{ fontSize: '16px' }}>
                          {rep.targetType === 'ride'
                            ? rep.targetRide
                              ? `Ride: ${rep.targetRide.from} → ${rep.targetRide.to} (${rep.targetRide.date})`
                              : 'Ride (removed)'
                            : rep.targetUser
                            ? `User: ${rep.targetUser.name} (${rep.targetUser.usn})`
                            : 'User'}
                        </h3>
                      </div>

                      <div className="actions-row">
                        {rep.targetUser &&
                          rep.targetUser._id !== currentAdmin?.id &&
                          rep.targetUser.role !== 'admin' &&
                          rep.targetUser.accountStatus !== 'suspended' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSuspendTarget(rep.targetUser);
                                setSuspendReason(
                                  `Related to ${formatLabel(rep.category)} report (${rep._id.slice(-6)})`
                                );
                              }}
                              className="btn btn-danger btn-sm"
                            >
                              Suspend User
                            </button>
                          )}
                        {rep.targetRide && !rep.targetRide.isRemovedByAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setRemoveRideTarget(rep.targetRide);
                              setRemoveRideReason(
                                `Removed following ${formatLabel(rep.category)} report`
                              );
                            }}
                            className="btn btn-outline btn-sm"
                          >
                            Remove Ride
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openReportReview(rep)}
                          className="btn btn-primary btn-sm"
                        >
                          Review / Decide
                        </button>
                      </div>
                    </div>

                    <p style={{ marginTop: '10px', fontSize: '14px' }}>{rep.description}</p>

                    {rep.evidenceReference && (
                      <div className="card-subtle" style={{ marginTop: '8px', fontSize: '12.5px' }}>
                        <strong>Evidence / Reference:</strong> {rep.evidenceReference}
                      </div>
                    )}

                    <div className="dashboard-meta-strip" style={{ fontSize: '12.5px' }}>
                      <span>
                        <strong>Reporter:</strong> {rep.reporter?.name} ({rep.reporter?.usn})
                      </span>
                      <span>
                        <strong>Submitted:</strong> {new Date(rep.createdAt).toLocaleString()}
                      </span>
                      {rep.targetUser && (
                        <span>
                          <strong>Target Account:</strong> {rep.targetUser.name} ({rep.targetUser.accountStatus || 'active'})
                        </span>
                      )}
                      {rep.targetRide?.driver && (
                        <span>
                          <strong>Driver:</strong> {rep.targetRide.driver.name} ({rep.targetRide.driver.usn})
                        </span>
                      )}
                      {rep.relatedRide && rep.targetType === 'user' && (
                        <span>
                          <strong>Ride Context:</strong> {rep.relatedRide.from} → {rep.relatedRide.to} ({rep.relatedRide.date})
                        </span>
                      )}
                      {rep.relatedBooking && (
                        <span>
                          <strong>Booking:</strong> {rep.relatedBooking.seats} seat(s) · {rep.relatedBooking.status}
                        </span>
                      )}
                    </div>

                    {rep.reviewedBy && (
                      <div className="card-subtle" style={{ marginTop: '12px', fontSize: '13px' }}>
                        <strong>Decision ({formatLabel(rep.adminAction)}):</strong>{' '}
                        {rep.adminNote || 'No note recorded'}
                        <div className="muted" style={{ fontSize: '11.5px', marginTop: '2px' }}>
                          Reviewed by {rep.reviewedBy.name} on{' '}
                          {rep.reviewedAt ? new Date(rep.reviewedAt).toLocaleString() : ''}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Modal: User Details */}
      {(loadingUserDetail || selectedUserDetail) && (
        <div className="modal-backdrop" onClick={() => setSelectedUserDetail(null)}>
          <div className="modal-card modal-card-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>User Profile &amp; Moderation Record</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedUserDetail(null)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              {loadingUserDetail ? (
                <p className="muted">Loading details...</p>
              ) : selectedUserDetail ? (
                <>
                  <div className="profile-info-grid" style={{ marginTop: 0 }}>
                    <div className="profile-info-item">
                      <div className="profile-info-label">Name</div>
                      <div className="profile-info-value">{selectedUserDetail.user.name}</div>
                    </div>
                    <div className="profile-info-item">
                      <div className="profile-info-label">USN &amp; Role</div>
                      <div className="profile-info-value">
                        {selectedUserDetail.user.usn} ({selectedUserDetail.user.role})
                      </div>
                    </div>
                    <div className="profile-info-item">
                      <div className="profile-info-label">Email &amp; Phone</div>
                      <div className="profile-info-value" style={{ fontSize: '13px' }}>
                        {selectedUserDetail.user.email} · {selectedUserDetail.user.phone}
                      </div>
                    </div>
                    <div className="profile-info-item">
                      <div className="profile-info-label">Activity</div>
                      <div className="profile-info-value" style={{ fontSize: '13px' }}>
                        {selectedUserDetail.activity.ridesCount} rides ·{' '}
                        {selectedUserDetail.activity.bookingsCount} bookings
                      </div>
                    </div>
                  </div>

                  {selectedUserDetail.user.accountStatus === 'suspended' && (
                    <div className="error-msg" style={{ marginTop: '14px' }}>
                      <strong>Suspended:</strong> {selectedUserDetail.user.suspensionReason}
                    </div>
                  )}

                  <h4 style={{ marginTop: '16px', marginBottom: '8px', fontSize: '14px' }}>
                    Reports Filed Against User ({selectedUserDetail.reportsAgainst.length})
                  </h4>
                  {selectedUserDetail.reportsAgainst.length === 0 ? (
                    <p className="muted">No reports filed against this user.</p>
                  ) : (
                    selectedUserDetail.reportsAgainst.map((r) => (
                      <div key={r._id} className="card-subtle" style={{ marginBottom: '8px', fontSize: '13px' }}>
                        <strong>{formatLabel(r.category)}</strong> ({formatLabel(r.status)}): {r.description}
                      </div>
                    ))
                  )}

                  <h4 style={{ marginTop: '16px', marginBottom: '8px', fontSize: '14px' }}>
                    Moderation History ({selectedUserDetail.moderationLogs.length})
                  </h4>
                  {selectedUserDetail.moderationLogs.length === 0 ? (
                    <p className="muted">No moderation actions recorded.</p>
                  ) : (
                    selectedUserDetail.moderationLogs.map((log) => (
                      <div key={log._id} className="card-subtle" style={{ marginBottom: '8px', fontSize: '13px' }}>
                        <strong>{formatLabel(log.action)}</strong> — {log.reason}
                        <div className="muted" style={{ fontSize: '11.5px' }}>
                          {log.admin?.name} · {new Date(log.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))
                  )}
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Suspend User */}
      {suspendTarget && (
        <div className="modal-backdrop" onClick={() => setSuspendTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Suspend Account</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSuspendTarget(null)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleConfirmSuspend} className="modal-body">
              <p style={{ fontSize: '14px', marginBottom: '12px' }}>
                Suspending <strong>{suspendTarget.name}</strong> ({suspendTarget.usn}) will block
                posting rides, creating bookings, chat messages, and filing reports. Historical
                bookings and rides are preserved.
              </p>
              <div className="form-group">
                <label htmlFor="suspend-reason">Moderation Reason (required)</label>
                <textarea
                  id="suspend-reason"
                  rows={3}
                  minLength={5}
                  maxLength={500}
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="Specify clear policy or safety reason..."
                  required
                />
              </div>
              <div className="actions-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setSuspendTarget(null)}
                  className="btn btn-outline btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-danger btn-sm"
                  disabled={processingUserId === suspendTarget._id}
                >
                  {processingUserId === suspendTarget._id ? 'Suspending...' : 'Confirm Suspension'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Remove Ride */}
      {removeRideTarget && (
        <div className="modal-backdrop" onClick={() => setRemoveRideTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Remove Ride (Moderation)</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setRemoveRideTarget(null)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleConfirmRemoveRide} className="modal-body">
              <p style={{ fontSize: '14px', marginBottom: '12px' }}>
                Ride: <strong>{removeRideTarget.from} → {removeRideTarget.to}</strong> ({removeRideTarget.date})
              </p>
              <p className="muted" style={{ fontSize: '13px', marginBottom: '12px' }}>
                Active pending/accepted bookings will be safely cancelled while preserving passenger
                booking history.
              </p>
              <div className="form-group">
                <label htmlFor="remove-ride-reason">Moderation Reason (required)</label>
                <textarea
                  id="remove-ride-reason"
                  rows={3}
                  minLength={5}
                  maxLength={500}
                  value={removeRideReason}
                  onChange={(e) => setRemoveRideReason(e.target.value)}
                  placeholder="Explain why this ride is being removed..."
                  required
                />
              </div>
              <div className="actions-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setRemoveRideTarget(null)}
                  className="btn btn-outline btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-danger btn-sm"
                  disabled={removingRideId === removeRideTarget._id}
                >
                  {removingRideId === removeRideTarget._id ? 'Removing...' : 'Remove Ride'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Review / Decide Report */}
      {reviewReportTarget && (
        <div className="modal-backdrop" onClick={() => setReviewReportTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Review Report</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setReviewReportTarget(null)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSaveReportDecision} className="modal-body">
              <div className="card-subtle" style={{ marginBottom: '14px', fontSize: '13px' }}>
                <strong>{formatLabel(reviewReportTarget.category)}</strong>
                <p style={{ marginTop: '4px' }}>{reviewReportTarget.description}</p>
              </div>

              <div className="form-group">
                <label htmlFor="review-status">Report Status</label>
                <select
                  id="review-status"
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value)}
                >
                  <option value="under_review">Under Review</option>
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="review-action">Administrative Action Taken</label>
                <select
                  id="review-action"
                  value={reviewAction}
                  onChange={(e) => setReviewAction(e.target.value)}
                >
                  <option value="none">Pending Decision</option>
                  <option value="warning_issued">Warning Issued</option>
                  <option value="ride_removed">Ride Removed</option>
                  <option value="user_suspended">User Suspended</option>
                  <option value="no_action_needed">No Action Needed</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="review-note">Decision Note</label>
                <textarea
                  id="review-note"
                  rows={3}
                  maxLength={500}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Record rationale and follow-up details..."
                  required={reviewStatus === 'resolved' || reviewStatus === 'dismissed'}
                />
              </div>

              <div className="actions-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setReviewReportTarget(null)}
                  className="btn btn-outline btn-sm"
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingReport}>
                  {savingReport ? 'Saving...' : 'Save Decision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminDashboard;
