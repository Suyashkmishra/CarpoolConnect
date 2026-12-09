import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <nav className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand">
          <span className="brand-dot">CC</span>
          <span>CarpoolConnect</span>
        </Link>

        <div className="navbar-links">
          <NavLink to="/" end className="nav-link">
            Home
          </NavLink>

          {user ? (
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

              <div className="navbar-user">
                <span className="user-avatar">
                  {user.name?.charAt(0).toUpperCase()}
                </span>
                <span>{user.name}</span>
              </div>

              <button onClick={handleLogout} className="btn btn-logout">
                Logout
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className="nav-link">
                Login
              </NavLink>
              <NavLink to="/register" className="btn btn-nav-cta">
                Register
              </NavLink>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
