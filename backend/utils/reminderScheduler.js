const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const { createNotificationSafe } = require('../controllers/notificationController');

const DEFAULT_TIMEZONE = process.env.CAMPUS_TIMEZONE || 'Asia/Kolkata';
const REMINDER_LEAD_MINUTES = Number(process.env.RIDE_REMINDER_LEAD_MINUTES) || 60;
const SCHEDULER_INTERVAL_MS = Number(process.env.RIDE_REMINDER_INTERVAL_MS) || 60 * 1000;

/**
 * Computes UTC offset in minutes for an IANA timezone at a given UTC instant.
 */
const getTimezoneOffsetMinutes = (utcDate, timeZone = DEFAULT_TIMEZONE) => {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(utcDate);

    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const hour = map.hour === 24 ? 0 : map.hour;
    const asUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
    return Math.round((asUtc - utcDate.getTime()) / 60000);
  } catch {
    // Fallback to IST (+05:30) if host runtime lacks ICU data for specified timezone
    return 330;
  }
};

/**
 * Formats a Date into "YYYY-MM-DD" in the configured campus timezone.
 */
const formatDateInTimezone = (date, timeZone = DEFAULT_TIMEZONE) => {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    const ist = new Date(date.getTime() + 330 * 60000);
    return ist.toISOString().slice(0, 10);
  }
};

/**
 * Parses a ride's stored `date` ("YYYY-MM-DD") and `time` ("HH:mm") into an exact UTC epoch ms
 * interpreted in `timeZone` (default: Asia/Kolkata).
 */
const parseRideDepartureMs = (dateStr, timeStr, timeZone = DEFAULT_TIMEZONE) => {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return null;
  const dMatch = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tMatch = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!dMatch || !tMatch) return null;

  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);

  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const probe = new Date(naiveUtcMs);
  if (Number.isNaN(probe.getTime())) return null;

  // Validate calendar rollover (e.g. reject Feb 30)
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  const offsetMinutes = getTimezoneOffsetMinutes(probe, timeZone);
  return naiveUtcMs - offsetMinutes * 60000;
};

/**
 * Builds clear human-readable reminder copy including pickup, destination, date, and time.
 */
const buildReminderMessage = (ride, remainingMinutes) => {
  const leadText =
    remainingMinutes >= 55 && remainingMinutes <= 60
      ? 'starts in 1 hour'
      : `starts in ${Math.max(1, remainingMinutes)} min${remainingMinutes === 1 ? '' : 's'}`;

  return `Your ride from ${ride.from} to ${ride.to} ${leadText} (${ride.date} at ${ride.time}).`;
};

/**
 * Scans eligible upcoming rides within the 1-hour pre-departure window and creates
 * idempotent notifications for the driver and every accepted passenger.
 */
const processRideReminders = async ({
  now = new Date(),
  leadMinutes = REMINDER_LEAD_MINUTES,
  timeZone = DEFAULT_TIMEZONE,
} = {}) => {
  const nowMs = now.getTime();
  const leadMs = leadMinutes * 60 * 1000;

  // Query rides scheduled for today or tomorrow in campus timezone to avoid scanning old history
  const todayStr = formatDateInTimezone(now, timeZone);
  const tomorrowStr = formatDateInTimezone(new Date(nowMs + 24 * 60 * 60 * 1000), timeZone);

  const candidateRides = await Ride.find({
    status: { $in: ['open', 'full'] },
    $or: [{ journeyStatus: 'upcoming' }, { journeyStatus: { $exists: false } }],
    date: { $in: [todayStr, tomorrowStr] },
  }).lean();

  let driverRemindersCreated = 0;
  let passengerRemindersCreated = 0;
  let ridesEvaluated = 0;

  for (const ride of candidateRides) {
    const departureMs = parseRideDepartureMs(ride.date, ride.time, timeZone);
    if (!departureMs) continue;

    const remainingMs = departureMs - nowMs;
    // Trigger strictly inside (0, leadMs] so future rides wait and past rides aren't falsely reminded
    if (remainingMs <= 0 || remainingMs > leadMs) {
      continue;
    }

    ridesEvaluated++;

    // Re-check ride is still non-deleting and non-completed right before dispatching
    const freshRide = await Ride.findOne({
      _id: ride._id,
      status: { $in: ['open', 'full'] },
      $or: [{ journeyStatus: 'upcoming' }, { journeyStatus: { $exists: false } }],
    }).lean();
    if (!freshRide) continue;

    const remainingMinutes = Math.max(1, Math.round(remainingMs / 60000));
    const message = buildReminderMessage(freshRide, remainingMinutes);
    const title = 'Upcoming Ride Reminder';

    // 1. Notify the driver (idempotent via unique index on recipient + type + ride + booking:null)
    const driverSent = await createNotificationSafe({
      recipient: freshRide.driver,
      title,
      message,
      type: 'ride_reminder',
      booking: null,
      ride: freshRide._id,
    });
    if (driverSent) driverRemindersCreated++;

    // 2. Notify ONLY accepted passengers (rejected & cancelled bookings are excluded)
    const acceptedBookings = await Booking.find({
      ride: freshRide._id,
      status: 'accepted',
    })
      .select('_id rider')
      .lean();

    for (const booking of acceptedBookings) {
      const passengerSent = await createNotificationSafe({
        recipient: booking.rider,
        title,
        message,
        type: 'ride_reminder',
        booking: booking._id,
        ride: freshRide._id,
      });
      if (passengerSent) passengerRemindersCreated++;
    }
  }

  return {
    ridesEvaluated,
    driverRemindersCreated,
    passengerRemindersCreated,
  };
};

let schedulerTimer = null;
let isTickRunning = false;

/**
 * Starts the periodic background reminder scheduler (runs immediately at startup for catch-up,
 * then repeats on `intervalMs` without overlapping executions).
 */
const startReminderScheduler = ({ intervalMs = SCHEDULER_INTERVAL_MS } = {}) => {
  if (schedulerTimer) return schedulerTimer;

  const runTick = async () => {
    if (isTickRunning) return;
    isTickRunning = true;
    try {
      await processRideReminders();
    } catch (err) {
      console.error('Ride reminder scheduler tick failed:', err.message);
    } finally {
      isTickRunning = false;
    }
  };

  // Run once shortly after startup to handle missed checks during brief restarts
  runTick();
  schedulerTimer = setInterval(runTick, intervalMs);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
  return schedulerTimer;
};

const stopReminderScheduler = () => {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
};

module.exports = {
  DEFAULT_TIMEZONE,
  REMINDER_LEAD_MINUTES,
  getTimezoneOffsetMinutes,
  formatDateInTimezone,
  parseRideDepartureMs,
  buildReminderMessage,
  processRideReminders,
  startReminderScheduler,
  stopReminderScheduler,
};
