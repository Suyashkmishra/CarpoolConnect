import { createContext, useContext, useState } from 'react';
import axios from 'axios';

// Point all Axios requests to our Express backend (uses VITE_API_URL in production)
axios.defaults.baseURL = import.meta.env.VITE_API_URL || 'http://localhost:5001';

const AuthContext = createContext();

// Helper to read saved user from localStorage on page reload
const getSavedUser = () => {
  const saved = localStorage.getItem('user');
  return saved ? JSON.parse(saved) : null;
};

// Set Authorization header right away if a token was saved earlier
const savedToken = localStorage.getItem('token');
if (savedToken) {
  axios.defaults.headers.common['Authorization'] = `Bearer ${savedToken}`;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getSavedUser);
  const [token, setToken] = useState(savedToken);

  // Save token & user to state, localStorage, and Axios headers
  const saveAuthData = (newToken, newUser) => {
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(newUser));
    axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
  };

  // Call backend login API
  const login = async (email, password) => {
    const res = await axios.post('/api/auth/login', { email, password });
    saveAuthData(res.data.token, res.data.user);
    return res.data;
  };

  // Call backend register API
  const register = async (formData) => {
    const res = await axios.post('/api/auth/register', formData);
    saveAuthData(res.data.token, res.data.user);
    return res.data;
  };

  // Update user details in state and localStorage (e.g. after editing profile)
  const updateUser = (updatedUser) => {
    setUser(updatedUser);
    localStorage.setItem('user', JSON.stringify(updatedUser));
  };

  // Clear saved auth data on logout
  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    delete axios.defaults.headers.common['Authorization'];
  };

  return (
    <AuthContext.Provider value={{ user, token, login, register, updateUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// Custom hook for easy access to auth state in components
export function useAuth() {
  return useContext(AuthContext);
}
