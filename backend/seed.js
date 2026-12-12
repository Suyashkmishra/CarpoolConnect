const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const connectDB = require('./config/db');
const User = require('./models/User');
const Ride = require('./models/Ride');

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

// 12 demo rides linked to the demo drivers above (driverIndex 0..3)
const demoRidesData = [
  { driverIndex: 0, from: 'Atria Institute of Technology', to: 'Hebbal Flyover', date: '2026-12-10', time: '08:30', totalSeats: 3, pricePerSeat: 40 },
  { driverIndex: 1, from: 'Yelahanka', to: 'Atria Institute of Technology', date: '2026-12-10', time: '08:15', totalSeats: 4, pricePerSeat: 50 },
  { driverIndex: 2, from: 'Atria Institute of Technology', to: 'Majestic Metro', date: '2026-12-10', time: '17:00', totalSeats: 3, pricePerSeat: 60 },
  { driverIndex: 3, from: 'Indiranagar', to: 'Atria Institute of Technology', date: '2026-12-11', time: '08:00', totalSeats: 2, pricePerSeat: 70 },
  { driverIndex: 0, from: 'Atria Institute of Technology', to: 'MG Road', date: '2026-12-11', time: '16:30', totalSeats: 3, pricePerSeat: 65 },
  { driverIndex: 1, from: 'Atria Institute of Technology', to: 'Yeshwanthpur', date: '2026-12-11', time: '17:15', totalSeats: 3, pricePerSeat: 45 },
  { driverIndex: 2, from: 'Koramangala', to: 'Atria Institute of Technology', date: '2026-12-12', time: '07:45', totalSeats: 3, pricePerSeat: 90 },
  { driverIndex: 3, from: 'Atria Institute of Technology', to: 'Whitefield', date: '2026-12-12', time: '17:30', totalSeats: 4, pricePerSeat: 100 },
  { driverIndex: 0, from: 'Atria Institute of Technology', to: 'Electronic City', date: '2026-12-13', time: '18:00', totalSeats: 3, pricePerSeat: 120 },
  { driverIndex: 1, from: 'Jayanagar', to: 'Atria Institute of Technology', date: '2026-12-13', time: '08:10', totalSeats: 2, pricePerSeat: 80 },
  { driverIndex: 2, from: 'Atria Institute of Technology', to: 'Marathahalli', date: '2026-12-14', time: '16:45', totalSeats: 3, pricePerSeat: 85 },
  { driverIndex: 3, from: 'RT Nagar', to: 'Atria Institute of Technology', date: '2026-12-14', time: '08:30', totalSeats: 3, pricePerSeat: 35 },
];

const seedDemoData = async () => {
  try {
    await connectDB();

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash('password123', salt);

    // Find or create each demo driver without touching existing users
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

    // Insert demo rides only if they don't already exist
    let addedCount = 0;
    for (const item of demoRidesData) {
      const driver = driverDocs[item.driverIndex];
      const alreadyExists = await Ride.findOne({
        driver: driver._id,
        from: item.from,
        to: item.to,
        date: item.date,
        time: item.time,
      });

      if (!alreadyExists) {
        await Ride.create({
          driver: driver._id,
          from: item.from,
          to: item.to,
          date: item.date,
          time: item.time,
          totalSeats: item.totalSeats,
          availableSeats: item.totalSeats,
          pricePerSeat: item.pricePerSeat,
          status: 'open',
        });
        addedCount++;
      }
    }

    const totalRides = await Ride.countDocuments();
    console.log(`Added ${addedCount} demo rides. Total rides in DB: ${totalRides}`);
    process.exit(0);
  } catch (error) {
    console.error('Seed error:', error.message);
    process.exit(1);
  }
};

seedDemoData();
