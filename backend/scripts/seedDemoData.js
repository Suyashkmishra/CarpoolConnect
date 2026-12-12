const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const { getRouteDetails, getCachedCoords } = require('../utils/routeHelper');

// Load backend/.env if present without overwriting an explicit shell/Render MONGO_URI
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const CAMPUS_LOCATION = 'Atria Institute of Technology';

// 15 fictional Atria student evaluation accounts with unique emails, USNs, phones, and passwords
const DEMO_STUDENTS = [
  { name: 'Aarav Menon', email: 'aarav.menon.demo@atria.edu', phone: '9845100101', usn: '1AT23CS001', evalCode: 'M3n0n#101' },
  { name: 'Diya Kulkarni', email: 'diya.kulkarni.demo@atria.edu', phone: '9845100102', usn: '1AT23CS002', evalCode: 'Kulk@102' },
  { name: 'Vivaan Shetty', email: 'vivaan.shetty.demo@atria.edu', phone: '9845100103', usn: '1AT23CS003', evalCode: 'Sh3tty!103' },
  { name: 'Ishita Deshmukh', email: 'ishita.deshmukh.demo@atria.edu', phone: '9845100104', usn: '1AT23IS004', evalCode: 'D3shm#104' },
  { name: 'Karthik Gowda', email: 'karthik.gowda.demo@atria.edu', phone: '9845100105', usn: '1AT23IS005', evalCode: 'G0wda!105' },
  { name: 'Nandini Hegde', email: 'nandini.hegde.demo@atria.edu', phone: '9845100106', usn: '1AT23EC006', evalCode: 'H3gd3#106' },
  { name: 'Pranav Joshi', email: 'pranav.joshi.demo@atria.edu', phone: '9845100107', usn: '1AT23EC007', evalCode: 'J0sh1!107' },
  { name: 'Saanvi Bhat', email: 'saanvi.bhat.demo@atria.edu', phone: '9845100108', usn: '1AT23CS008', evalCode: 'Bh@t#108' },
  { name: 'Aditya Kamath', email: 'aditya.kamath.demo@atria.edu', phone: '9845100109', usn: '1AT23AI009', evalCode: 'K@mth!109' },
  { name: 'Tanvi Deshpande', email: 'tanvi.deshpande.demo@atria.edu', phone: '9845100110', usn: '1AT23AI010', evalCode: 'T@nv1#110' },
  { name: 'Siddharth Nayak', email: 'siddharth.nayak.demo@atria.edu', phone: '9845100111', usn: '1AT23CS011', evalCode: 'N@y@k!111' },
  { name: 'Meghana Acharya', email: 'meghana.acharya.demo@atria.edu', phone: '9845100112', usn: '1AT23IS012', evalCode: 'Ach@r#112' },
  { name: 'Nikhil Pai', email: 'nikhil.pai.demo@atria.edu', phone: '9845100113', usn: '1AT23EC013', evalCode: 'P@iCam!113' },
  { name: 'Shruti Patil', email: 'shruti.patil.demo@atria.edu', phone: '9845100114', usn: '1AT23AI014', evalCode: 'P@t1l#114' },
  { name: 'Harshith Raj', email: 'harshith.raj.demo@atria.edu', phone: '9845100115', usn: '1AT23CS015', evalCode: 'R@jAtria!115' },
];

// 12 realistic Bengaluru campus rides (6 Leaving Campus, 6 Going to Campus)
const DEMO_RIDES = [
  { driverIndex: 0, from: CAMPUS_LOCATION, to: 'Majestic, Bengaluru', offsetDays: 1, time: '17:00', totalSeats: 3, pricePerSeat: 60 },
  { driverIndex: 1, from: CAMPUS_LOCATION, to: 'Hebbal, Bengaluru', offsetDays: 1, time: '16:30', totalSeats: 3, pricePerSeat: 35 },
  { driverIndex: 2, from: CAMPUS_LOCATION, to: 'RT Nagar, Bengaluru', offsetDays: 2, time: '16:45', totalSeats: 2, pricePerSeat: 30 },
  { driverIndex: 3, from: CAMPUS_LOCATION, to: 'Manyata Tech Park, Bengaluru', offsetDays: 2, time: '17:15', totalSeats: 4, pricePerSeat: 55 },
  { driverIndex: 4, from: CAMPUS_LOCATION, to: 'Yeshwanthpur, Bengaluru', offsetDays: 3, time: '17:30', totalSeats: 3, pricePerSeat: 45 },
  { driverIndex: 5, from: CAMPUS_LOCATION, to: 'Indiranagar, Bengaluru', offsetDays: 3, time: '18:00', totalSeats: 3, pricePerSeat: 75 },
  { driverIndex: 6, from: 'Majestic, Bengaluru', to: CAMPUS_LOCATION, offsetDays: 1, time: '08:00', totalSeats: 3, pricePerSeat: 60 },
  { driverIndex: 7, from: 'Hebbal, Bengaluru', to: CAMPUS_LOCATION, offsetDays: 2, time: '08:30', totalSeats: 2, pricePerSeat: 35 },
  { driverIndex: 8, from: 'RT Nagar, Bengaluru', to: CAMPUS_LOCATION, offsetDays: 2, time: '08:40', totalSeats: 3, pricePerSeat: 30 },
  { driverIndex: 9, from: 'Manyata Tech Park, Bengaluru', to: CAMPUS_LOCATION, offsetDays: 3, time: '08:15', totalSeats: 4, pricePerSeat: 55 },
  { driverIndex: 10, from: 'Yeshwanthpur, Bengaluru', to: CAMPUS_LOCATION, offsetDays: 4, time: '08:20', totalSeats: 3, pricePerSeat: 45 },
  { driverIndex: 11, from: 'Koramangala, Bengaluru', to: CAMPUS_LOCATION, offsetDays: 4, time: '07:45', totalSeats: 3, pricePerSeat: 95 },
];

// Realistic bookings between different demo students (riderIndex !== ride.driverIndex)
const DEMO_BOOKINGS = [
  { rideIndex: 0, riderIndex: 12, seats: 1, status: 'accepted' },
  { rideIndex: 0, riderIndex: 13, seats: 1, status: 'pending' },
  { rideIndex: 3, riderIndex: 14, seats: 2, status: 'accepted' },
  { rideIndex: 6, riderIndex: 0, seats: 1, status: 'accepted' },
  { rideIndex: 9, riderIndex: 1, seats: 1, status: 'pending' },
  { rideIndex: 11, riderIndex: 2, seats: 1, status: 'rejected' },
];

const formatDateLocal = (offsetDays = 0) => {
  const dt = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const buildEvalPassword = (student, index) => {
  const prefix = process.env.DEMO_SEED_PASSWORD_PREFIX;
  return prefix ? `${prefix}${String(index + 1).padStart(2, '0')}` : student.evalCode;
};

const seedDemoData = async () => {
  await connectDB();
  console.log(
    `Target database: "${mongoose.connection.name}" on host "${mongoose.connection.host}"`
  );

  const todayStr = formatDateLocal(0);
  const summary = {
    usersCreated: 0,
    usersReused: 0,
    ridesCreated: 0,
    ridesReused: 0,
    bookingsCreated: 0,
    bookingsSkipped: 0,
    credentials: [],
  };

  try {
    // 1. Create 15 demo student accounts idempotently without modifying existing users/admins
    const studentDocs = [];
    for (let i = 0; i < DEMO_STUDENTS.length; i++) {
      const spec = DEMO_STUDENTS[i];
      const email = spec.email.toLowerCase();
      const plainPassword = buildEvalPassword(spec, i);

      let user = await User.findOne({ email });
      if (user) {
        summary.usersReused++;
      } else {
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(plainPassword, salt);

        user = await User.create({
          name: spec.name,
          email,
          password: hashedPassword,
          phone: spec.phone,
          usn: spec.usn.toUpperCase(),
          role: 'student',
          accountStatus: 'active',
        });
        summary.usersCreated++;
        summary.credentials.push({
          name: user.name,
          email: user.email,
          usn: user.usn,
          password: plainPassword,
        });
      }
      studentDocs.push(user);
    }

    // 2. Create 12 upcoming campus rides idempotently using real route estimation
    const rideDocs = [];
    for (const item of DEMO_RIDES) {
      const driver = studentDocs[item.driverIndex];
      if (!driver || driver.role === 'admin') {
        rideDocs.push(null);
        continue;
      }

      // Match existing upcoming demo ride by stable driver + route + time so re-runs do not duplicate
      let ride = await Ride.findOne({
        driver: driver._id,
        from: item.from,
        to: item.to,
        time: item.time,
        date: { $gte: todayStr },
        status: { $ne: 'deleting' },
      });

      if (ride) {
        summary.ridesReused++;
      } else {
        const routeInfo = await getRouteDetails(item.from, item.to);
        const fromCoords = routeInfo.pickup
          ? { lat: routeInfo.pickup.lat, lon: routeInfo.pickup.lon }
          : getCachedCoords(item.from) || null;
        const toCoords = routeInfo.destination
          ? { lat: routeInfo.destination.lat, lon: routeInfo.destination.lon }
          : getCachedCoords(item.to) || null;

        ride = await Ride.create({
          driver: driver._id,
          from: item.from,
          to: item.to,
          date: formatDateLocal(item.offsetDays),
          time: item.time,
          totalSeats: item.totalSeats,
          availableSeats: item.totalSeats,
          pricePerSeat: item.pricePerSeat,
          distanceKm: routeInfo.distanceKm,
          durationMinutes: routeInfo.durationMinutes,
          fromCoords,
          toCoords,
          status: 'open',
          journeyStatus: 'upcoming',
        });
        summary.ridesCreated++;
      }

      rideDocs.push(ride);
    }

    // 3. Create realistic demo bookings respecting ownership, seat counts, and duplicate guards
    for (const item of DEMO_BOOKINGS) {
      const ride = rideDocs[item.rideIndex];
      const rider = studentDocs[item.riderIndex];

      if (!ride || !rider) {
        summary.bookingsSkipped++;
        continue;
      }

      // Rule: driver cannot book their own ride
      if (String(ride.driver) === String(rider._id)) {
        summary.bookingsSkipped++;
        continue;
      }

      // Idempotency: skip if this demo rider already has any booking on this ride
      const existingBooking = await Booking.findOne({
        ride: ride._id,
        rider: rider._id,
      }).lean();

      if (existingBooking) {
        summary.bookingsSkipped++;
        continue;
      }

      if (item.status === 'accepted') {
        // Reserve seats atomically on Ride just like bookingController.acceptBooking
        const reservedRide = await Ride.findOneAndUpdate(
          {
            _id: ride._id,
            status: 'open',
            availableSeats: { $gte: item.seats },
            $or: [{ journeyStatus: 'upcoming' }, { journeyStatus: { $exists: false } }],
          },
          { $inc: { availableSeats: -item.seats } },
          { new: true }
        );

        if (!reservedRide) {
          summary.bookingsSkipped++;
          continue;
        }

        if (reservedRide.availableSeats === 0 && reservedRide.status !== 'full') {
          await Ride.updateOne(
            { _id: reservedRide._id, availableSeats: 0, status: 'open' },
            { $set: { status: 'full' } }
          );
        }

        await Booking.create({
          ride: ride._id,
          rider: rider._id,
          seats: item.seats,
          status: 'accepted',
        });
        summary.bookingsCreated++;
      } else {
        if (ride.status !== 'open' || ride.availableSeats < item.seats) {
          summary.bookingsSkipped++;
          continue;
        }
        await Booking.create({
          ride: ride._id,
          rider: rider._id,
          seats: item.seats,
          status: item.status,
        });
        summary.bookingsCreated++;
      }
    }

    console.log('\n=== Demo Seed Summary ===');
    console.log(`Students: ${summary.usersCreated} created, ${summary.usersReused} already existed`);
    console.log(`Rides:    ${summary.ridesCreated} created, ${summary.ridesReused} already existed`);
    console.log(`Bookings: ${summary.bookingsCreated} created, ${summary.bookingsSkipped} skipped`);

    if (summary.credentials.length > 0) {
      console.log('\nNew Demo Student Evaluation Credentials:');
      console.table(summary.credentials);
    } else {
      console.log('\nAll 15 demo student accounts already existed; passwords were not modified.');
    }
  } finally {
    await mongoose.disconnect();
  }
};

seedDemoData()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Demo seed failed:', err);
    process.exit(1);
  });
