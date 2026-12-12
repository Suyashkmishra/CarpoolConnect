import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SavedRidesProvider } from './context/SavedRidesContext';
import { CompareRidesProvider } from './context/CompareRidesContext';
import Navbar from './components/Navbar';
import CompareTray from './components/CompareTray';
import ProtectedRoute from './components/ProtectedRoute';
import AdminRoute from './components/AdminRoute';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import PostRide from './pages/PostRide';
import RideDetails from './pages/RideDetails';
import MyRides from './pages/MyRides';
import MyBookings from './pages/MyBookings';
import SavedRides from './pages/SavedRides';
import CompareRides from './pages/CompareRides';
import MyProfile from './pages/MyProfile';
import AdminDashboard from './pages/AdminDashboard';

function AppLayout() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const isHome = pathname === '/';
  const isAdmin = pathname.startsWith('/admin');

  const mainClass = isHome
    ? 'page-home-main'
    : isAdmin
    ? 'page-admin-main'
    : 'container';

  return (
    <>
      <Navbar />
      {user?.accountStatus === 'suspended' && (
        <div className="suspended-banner" role="alert">
          <strong>Account Suspended:</strong>{' '}
          {user.suspensionReason || 'Your account is restricted from posting or booking rides.'}
        </div>
      )}
      <main className={mainClass}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/rides/:id" element={<RideDetails />} />
          <Route path="/compare" element={<CompareRides />} />

          {/* Protected routes require the student to be logged in */}
          <Route
            path="/post-ride"
            element={
              <ProtectedRoute>
                <PostRide />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-rides"
            element={
              <ProtectedRoute>
                <MyRides />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-bookings"
            element={
              <ProtectedRoute>
                <MyBookings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/saved-rides"
            element={
              <ProtectedRoute>
                <SavedRides />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <MyProfile />
              </ProtectedRoute>
            }
          />

          {/* Admin-only route guarded on client and strictly authorized on backend */}
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <AdminDashboard />
              </AdminRoute>
            }
          />
        </Routes>
      </main>
      <CompareTray />
    </>
  );
}

function App() {
  return (
    <AuthProvider>
      <SavedRidesProvider>
        <CompareRidesProvider>
          <BrowserRouter>
            <AppLayout />
          </BrowserRouter>
        </CompareRidesProvider>
      </SavedRidesProvider>
    </AuthProvider>
  );
}

export default App;
