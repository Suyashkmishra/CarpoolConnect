const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Ride = require('./models/Ride');
const { getRouteDetails, getCachedCoords } = require('./utils/routeHelper');

dotenv.config();

// Demo driver accounts (password for all: password123)
const demoDrivers = [
  {
    name: 'Rohan Verma',
    email: 'rohan.demo@college.edu',
    phone: '9876501001',
    usn: '1AT24CS101',
  },
  {
    name: 'Ananya Rao',
    email: 'ananya.demo@college.edu',
    phone: '9876501002',
    usn: '1AT24CS102',
  },
  {
    name: 'Kabir Nair',
    email: 'kabir.demo@college.edu',
    phone: '9876501003',
    usn: '1AT24CS103',
  },
  {
    name: 'Meera Iyer',
    email: 'meera.demo@college.edu',
    phone: '9876501004',
    usn: '1AT24CS104',
  },
];

const CAMPUS = 'Atria Institute of Technology';

const formatOffsetDate = (offsetDays) => {
  const dt = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// 24 campus-connected rides (12 leaving Atria Institute of Technology, 12 going to Atria Institute of Technology)
const demoRidesData = [
  { driverIndex: 0, from: CAMPUS, to: 'Hebbal Flyover, Bengaluru', offsetDays: 0, time: '16:30', totalSeats: 3, pricePerSeat: 40 },
  { driverIndex: 1, from: 'Yelahanka, Bengaluru', to: CAMPUS, offsetDays: 1, time: '08:15', totalSeats: 4, pricePerSeat: 50 },
  { driverIndex: 2, from: CAMPUS, to: 'Majestic, Bengaluru', offsetDays: 1, time: '17:00', totalSeats: 3, pricePerSeat: 60 },
  { driverIndex: 3, from: 'Indiranagar, Bengaluru', to: CAMPUS, offsetDays: 1, time: '08:00', totalSeats: 2, pricePerSeat: 70 },
  { driverIndex: 0, from: CAMPUS, to: 'MG Road, Bengaluru', offsetDays: 1, time: '16:45', totalSeats: 3, pricePerSeat: 65 },
  { driverIndex: 1, from: CAMPUS, to: 'Yeshwanthpur, Bengaluru', offsetDays: 2, time: '17:15', totalSeats: 3, pricePerSeat: 45 },
  { driverIndex: 2, from: 'Koramangala, Bengaluru', to: CAMPUS, offsetDays: 2, time: '07:45', totalSeats: 3, pricePerSeat: 90 },
  { driverIndex: 3, from: CAMPUS, to: 'Whitefield, Bengaluru', offsetDays: 2, time: '17:30', totalSeats: 4, pricePerSeat: 100 },
  { driverIndex: 0, from: CAMPUS, to: 'Electronic City, Bengaluru', offsetDays: 3, time: '18:00', totalSeats: 3, pricePerSeat: 120 },
  { driverIndex: 1, from: 'Jayanagar, Bengaluru', to: CAMPUS, offsetDays: 3, time: '08:10', totalSeats: 2, pricePerSeat: 80 },
  { driverIndex: 2, from: CAMPUS, to: 'Marathahalli, Bengaluru', offsetDays: 3, time: '16:45', totalSeats: 3, pricePerSeat: 85 },
  { driverIndex: 3, from: 'RT Nagar, Bengaluru', to: CAMPUS, offsetDays: 3, time: '08:30', totalSeats: 3, pricePerSeat: 35 },
  { driverIndex: 0, from: 'Hebbal Flyover, Bengaluru', to: CAMPUS, offsetDays: 4, time: '08:20', totalSeats: 3, pricePerSeat: 40 },
  { driverIndex: 1, from: CAMPUS, to: 'Yelahanka, Bengaluru', offsetDays: 4, time: '16:15', totalSeats: 4, pricePerSeat: 50 },
  { driverIndex: 2, from: 'Majestic, Bengaluru', to: CAMPUS, offsetDays: 4, time: '08:00', totalSeats: 3, pricePerSeat: 60 },
  { driverIndex: 3, from: CAMPUS, to: 'Indiranagar, Bengaluru', offsetDays: 4, time: '17:10', totalSeats: 2, pricePerSeat: 70 },
  { driverIndex: 0, from: 'MG Road, Bengaluru', to: CAMPUS, offsetDays: 5, time: '08:10', totalSeats: 3, pricePerSeat: 65 },
  { driverIndex: 1, from: 'Yeshwanthpur, Bengaluru', to: CAMPUS, offsetDays: 5, time: '08:25', totalSeats: 3, pricePerSeat: 45 },
  { driverIndex: 2, from: CAMPUS, to: 'Koramangala, Bengaluru', offsetDays: 5, time: '17:20', totalSeats: 3, pricePerSeat: 90 },
  { driverIndex: 3, from: 'Whitefield, Bengaluru', to: CAMPUS, offsetDays: 5, time: '07:30', totalSeats: 4, pricePerSeat: 100 },
  { driverIndex: 0, from: 'Electronic City, Bengaluru', to: CAMPUS, offsetDays: 6, time: '07:20', totalSeats: 3, pricePerSeat: 120 },
  { driverIndex: 1, from: CAMPUS, to: 'Jayanagar, Bengaluru', offsetDays: 6, time: '17:00', totalSeats: 2, pricePerSeat: 80 },
  { driverIndex: 2, from: 'Marathahalli, Bengaluru', to: CAMPUS, offsetDays: 6, time: '07:40', totalSeats: 3, pricePerSeat: 85 },
  { driverIndex: 3, from: CAMPUS, to: 'RT Nagar, Bengaluru', offsetDays: 6, time: '16:30', totalSeats: 3, pricePerSeat: 35 },
];

const seedDemoData = async () => {
  try {
    await connectDB();

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash('password123', salt);

    // Find or create each demo driver without altering existing user IDs or logins
    const driverDocs = [];
    for (const driver of demoDrivers) {
      let existing = await User.findOne({ email: driver.email });
      if (!existing) {
        existing = await User.create({
          ...driver,
          password: hashedPassword,
        });
      }
      driverDocs.push(existing);
    }

    // Insert demo rides if missing, computing real cached route estimates where available
    let addedCount = 0;
    for (const item of demoRidesData) {
      const driver = driverDocs[item.driverIndex];
      const rideDate = formatOffsetDate(item.offsetDays);

      const alreadyExists = await Ride.findOne({
        driver: driver._id,
        from: item.from,
        to: item.to,
        date: rideDate,
        time: item.time,
      });

      if (!alreadyExists) {
        const routeInfo = await getRouteDetails(item.from, item.to);
        const fromCoords = routeInfo.pickup
          ? { lat: routeInfo.pickup.lat, lon: routeInfo.pickup.lon }
          : getCachedCoords(item.from) || null;
        const toCoords = routeInfo.destination
          ? { lat: routeInfo.destination.lat, lon: routeInfo.destination.lon }
          : getCachedCoords(item.to) || null;

        await Ride.create({
          driver: driver._id,
          from: item.from,
          to: item.to,
          date: rideDate,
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
        addedCount++;
      }
    }

    const totalOpenRides = await Ride.countDocuments({
      status: 'open',
      journeyStatus: 'upcoming',
    });
    console.log(`Added ${addedCount} demo rides. Total open upcoming rides in DB: ${totalOpenRides}`);
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Seed error:', error.message);
    process.exit(1);
  }
};

seedDemoData();
