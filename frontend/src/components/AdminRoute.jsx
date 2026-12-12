import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Protects administrator-only routes on the client (all endpoints are also enforced server-side)
function AdminRoute({ children }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== 'admin') {
    return <Navigate to="/" replace />;
  }

  return children;
}

export default AdminRoute;
