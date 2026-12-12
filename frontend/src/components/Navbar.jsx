import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import RideChat from './RideChat';

function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [notifError, setNotifError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [unreadThreads, setUnreadThreads] = useState([]);
  const [isChatMenuOpen, setIsChatMenuOpen] = useState(false);
  const [activeChatBookingId, setActiveChatBookingId] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const notifRef = useRef(null);
  const chatMenuRef = useRef(null);

  const fetchNotifications = async ({ silent = false } = {}) => {
    if (!user) return;
    if (!silent) setLoadingNotifs(true);
    setNotifError('');
    try {
      const res = await axios.get('/api/notifications');
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch {
      if (!silent) {
        setNotifError('Could not load notifications.');
      }
    } finally {
      if (!silent) setLoadingNotifs(false);
    }
  };

  const fetchUnreadMessages = async () => {
    if (!user) return;
    try {
      const res = await axios.get('/api/messages/unread-count');
      setUnreadMessagesCount(res.data.unreadCount || 0);
      setUnreadThreads(res.data.unreadThreads || []);
    } catch {
      // Non-fatal
    }
  };

  // Load notifications & unread chat counts on login and poll periodically while logged in
  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setIsOpen(false);
      setUnreadMessagesCount(0);
      setUnreadThreads([]);
      setIsChatMenuOpen(false);
      setActiveChatBookingId(null);
      return;
    }

    fetchNotifications({ silent: true });
    fetchUnreadMessages();
    const intervalId = setInterval(() => {
      fetchNotifications({ silent: true });
      fetchUnreadMessages();
    }, 15000);

    const handleChatUpdated = () => fetchUnreadMessages();
    window.addEventListener('chat-updated', handleChatUpdated);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('chat-updated', handleChatUpdated);
    };
  }, [user]);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setIsOpen(false);
      }
      if (chatMenuRef.current && !chatMenuRef.current.contains(e.target)) {
        setIsChatMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleTogglePanel = () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    setIsChatMenuOpen(false);
    if (nextOpen) {
      fetchNotifications();
    }
  };

  const handleToggleChatMenu = () => {
    const nextOpen = !isChatMenuOpen;
    setIsChatMenuOpen(nextOpen);
    setIsOpen(false);
    if (nextOpen) {
      fetchUnreadMessages();
    }
  };

  const handleMarkAsRead = async (notificationId) => {
    try {
      await axios.patch(`/api/notifications/${notificationId}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n._id === notificationId ? { ...n, isRead: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      setNotifError('Failed to mark notification as read.');
    }
  };

  const handleMarkAllAsRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await axios.patch('/api/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      setNotifError('Failed to mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleLogout = () => {
    setIsOpen(false);
    setIsChatMenuOpen(false);
    setMobileMenuOpen(false);
    logout();
    navigate('/login');
  };

  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <nav className="navbar">
      <div className="navbar-inner">
        <Link
          to={user?.role === 'admin' ? '/admin' : '/'}
          className="navbar-brand"
          onClick={closeMobileMenu}
        >
          <img
            src="/logo-dark.svg"
            alt="CarpoolConnect"
            className="navbar-brand-logo"
          />
        </Link>

        <div className="navbar-desktop-nav">
          <NavLink to="/" end className="nav-link">
            Home
          </NavLink>

          {user && (
            <>
              <NavLink to="/post-ride" className="nav-link">
                Post Ride
              </NavLink>
              <NavLink to="/my-rides" className="nav-link">
                My Rides
              </NavLink>
              <NavLink to="/my-bookings" className="nav-link">
                My Bookings
              </NavLink>
              <NavLink to="/saved-rides" className="nav-link">
                Saved Rides
              </NavLink>
              <NavLink to="/profile" className="nav-link">
                My Profile
              </NavLink>
              {user.role === 'admin' && (
                <NavLink to="/admin" className="nav-link">
                  Admin Dashboard
                </NavLink>
              )}
            </>
          )}
        </div>

        <div className="navbar-actions">
          {user ? (
            <>
              {/* In-App Chat Messages Icon & Dropdown */}
              <div className="notif-wrapper" ref={chatMenuRef}>
                <button
                  type="button"
                  onClick={handleToggleChatMenu}
                  className="icon-btn"
                  aria-label="Messages"
                  title="Ride Messages"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  {unreadMessagesCount > 0 && (
                    <span className="notif-badge">
                      {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                    </span>
                  )}
                </button>

                {isChatMenuOpen && (
                  <div className="notif-dropdown">
                    <div className="notif-header">
                      <span>Unread Messages</span>
                      <Link
                        to="/my-bookings"
                        className="notif-mark-all"
                        onClick={() => setIsChatMenuOpen(false)}
                      >
                        My Bookings
                      </Link>
                    </div>

                    <div className="notif-list">
                      {unreadThreads.length === 0 ? (
                        <p className="notif-empty">
                          No unread messages. Open a chat from My Rides or My Bookings.
                        </p>
                      ) : (
                        unreadThreads.map((thread) => (
                          <div key={thread.bookingId} className="notif-item notif-item-unread">
                            <div className="notif-item-top">
                              <span className="notif-item-title">
                                {thread.senderName} ({thread.unreadCount})
                              </span>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setIsChatMenuOpen(false);
                                  setActiveChatBookingId(thread.bookingId);
                                }}
                              >
                                Open Chat
                              </button>
                            </div>
                            <p className="notif-item-msg">
                              {thread.from} → {thread.to}
                            </p>
                            <div className="notif-item-time">{thread.date}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* In-App Notifications Bell & Dropdown */}
              <div className="notif-wrapper" ref={notifRef}>
                <button
                  type="button"
                  onClick={handleTogglePanel}
                  className="icon-btn"
                  aria-label="Notifications"
                  title="Notifications"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="notif-badge">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>

                {isOpen && (
                  <div className="notif-dropdown">
                    <div className="notif-header">
                      <span>Notifications</span>
                      <button
                        type="button"
                        className="notif-mark-all"
                        onClick={handleMarkAllAsRead}
                        disabled={markingAll || unreadCount === 0}
                      >
                        {markingAll ? 'Marking...' : 'Mark all as read'}
                      </button>
                    </div>

                    {notifError && (
                      <div className="error-msg" style={{ margin: '10px 12px 0' }}>
                        {notifError}
                      </div>
                    )}

                    <div className="notif-list">
                      {loadingNotifs && notifications.length === 0 ? (
                        <p className="notif-empty">Loading notifications...</p>
                      ) : notifications.length === 0 ? (
                        <p className="notif-empty">
                          No notifications yet. Booking updates will appear here.
                        </p>
                      ) : (
                        notifications.map((n) => {
                          const linkedRideId = n.ride?._id || n.ride;
                          const isReminder = n.type === 'ride_reminder';
                          const targetRoute =
                            n.type === 'report_submitted'
                              ? '/admin'
                              : n.type === 'report_updated'
                                ? '/profile'
                                : linkedRideId
                                  ? `/rides/${linkedRideId}`
                                  : null;
                          const handleNotificationClick = () => {
                            if (!n.isRead) {
                              handleMarkAsRead(n._id);
                            }
                            if (targetRoute) {
                              setIsOpen(false);
                              navigate(targetRoute);
                            }
                          };

                          return (
                            <div
                              key={n._id}
                              role={targetRoute ? 'button' : undefined}
                              tabIndex={targetRoute ? 0 : undefined}
                              onClick={targetRoute ? handleNotificationClick : undefined}
                              onKeyDown={
                                targetRoute
                                  ? (e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        handleNotificationClick();
                                      }
                                    }
                                  : undefined
                              }
                              className={`notif-item ${!n.isRead ? 'notif-item-unread' : ''}`}
                              style={targetRoute ? { cursor: 'pointer' } : undefined}
                            >
                              <div className="notif-item-top">
                                <span className="notif-item-title">
                                  {!n.isRead && (
                                    <span
                                      className="notif-unread-dot"
                                      style={{ marginRight: '6px', display: 'inline-block' }}
                                    />
                                  )}
                                  {n.title}
                                  {isReminder && (
                                    <span
                                      className="badge badge-pending"
                                      style={{ marginLeft: '6px', fontSize: '10px', padding: '1px 6px' }}
                                    >
                                      Reminder
                                    </span>
                                  )}
                                </span>
                                {!n.isRead && (
                                  <button
                                    type="button"
                                    className="notif-mark-all"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMarkAsRead(n._id);
                                    }}
                                  >
                                    Mark read
                                  </button>
                                )}
                              </div>
                              <p className="notif-item-msg">{n.message}</p>
                              <div className="notif-item-time">
                                {new Date(n.createdAt).toLocaleString()}
                                {linkedRideId ? ' · View ride →' : ''}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Link to="/profile" className="navbar-user-chip" title="View My Profile">
                <span className="navbar-avatar">
                  {user.name?.charAt(0).toUpperCase()}
                </span>
                <span>{user.name}</span>
              </Link>

              <button onClick={handleLogout} className="navbar-logout-btn">
                Logout
              </button>
            </>
          ) : (
            <div className="navbar-auth-links">
              <NavLink to="/login" className="nav-link">
                Login
              </NavLink>
              <NavLink to="/register" className="btn btn-primary btn-sm">
                Register
              </NavLink>
            </div>
          )}

          <button
            type="button"
            className="navbar-mobile-toggle"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {mobileMenuOpen ? (
                <>
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </>
              ) : (
                <>
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      <div className={`mobile-nav-drawer ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="mobile-nav-links">
          <NavLink to="/" end className="nav-link" onClick={closeMobileMenu}>
            Home
          </NavLink>

          {user ? (
            <>
              <NavLink to="/post-ride" className="nav-link" onClick={closeMobileMenu}>
                Post Ride
              </NavLink>
              <NavLink to="/my-rides" className="nav-link" onClick={closeMobileMenu}>
                My Rides
              </NavLink>
              <NavLink to="/my-bookings" className="nav-link" onClick={closeMobileMenu}>
                My Bookings
              </NavLink>
              <NavLink to="/saved-rides" className="nav-link" onClick={closeMobileMenu}>
                Saved Rides
              </NavLink>
              <NavLink to="/profile" className="nav-link" onClick={closeMobileMenu}>
                My Profile
              </NavLink>
              {user.role === 'admin' && (
                <NavLink to="/admin" className="nav-link" onClick={closeMobileMenu}>
                  Admin Dashboard
                </NavLink>
              )}
            </>
          ) : (
            <>
              <NavLink to="/login" className="nav-link" onClick={closeMobileMenu}>
                Login
              </NavLink>
              <NavLink to="/register" className="nav-link" onClick={closeMobileMenu}>
                Register
              </NavLink>
            </>
          )}
        </div>

        {user && (
          <div className="mobile-nav-footer">
            <span style={{ fontSize: '13px', color: '#cbd5e1' }}>
              Signed in as <strong style={{ color: '#fff' }}>{user.name}</strong>
            </span>
            <button onClick={handleLogout} className="navbar-logout-btn" style={{ display: 'inline-block' }}>
              Logout
            </button>
          </div>
        )}
      </div>

      {activeChatBookingId && (
        <RideChat
          bookingId={activeChatBookingId}
          onClose={() => setActiveChatBookingId(null)}
        />
      )}
    </nav>
  );
}

export default Navbar;
