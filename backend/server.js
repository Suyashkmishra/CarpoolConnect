const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const rideRoutes = require('./routes/rideRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const messageRoutes = require('./routes/messageRoutes');
const reportRoutes = require('./routes/reportRoutes');
const adminRoutes = require('./routes/adminRoutes');
const savedRideRoutes = require('./routes/savedRideRoutes');
const { reconcileStaleBookingOperations } = require('./controllers/bookingController');
const { startReminderScheduler } = require('./utils/reminderScheduler');

// Load environment variables from .env file
dotenv.config();

// Connect to MongoDB, reconcile interrupted booking ops, and start automatic ride reminder scheduler
connectDB().then(() => {
  reconcileStaleBookingOperations({ staleMs: 0 }).catch((err) => {
    console.error('Startup reconciliation warning:', err.message);
  });
  startReminderScheduler();
});

const app = express(); 

// Parse comma-separated CORS_ORIGIN allowlist; preserve open local CORS when unset
const rawCorsOrigin = process.env.CORS_ORIGIN || '';
const allowedOrigins = rawCorsOrigin
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const corsOptions =
  allowedOrigins.length > 0
    ? {
        origin: (requestOrigin, callback) => {
          // Allow non-browser requests (health checks, curl, server-to-server)
          if (!requestOrigin) {
            return callback(null, true);
          }
          const normalized = requestOrigin.replace(/\/+$/, '');
          if (allowedOrigins.includes('*') || allowedOrigins.includes(normalized)) {
            return callback(null, true);
          }
          return callback(null, false);
        },
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      }
    : undefined;

// Middleware to allow frontend requests and parse JSON bodies
app.use(corsOptions ? cors(corsOptions) : cors());
app.use(express.json());

// Simple health check route
app.get('/', (req, res) => {
  res.json({ message: 'CarpoolConnect API is running' });
});

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/saved-rides', savedRideRoutes);

// Start the server bound to 0.0.0.0 for cloud/container hosting
const PORT = process.env.PORT || 5001;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
