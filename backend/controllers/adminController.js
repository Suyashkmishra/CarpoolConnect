const mongoose = require('mongoose');
const User = require('../models/User');
const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const Report = require('../models/Report');
const ModerationLog = require('../models/ModerationLog');
const Notification = require('../models/Notification');
const { createNotificationSafe } = require('./notificationController');

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const VALID_REPORT_STATUSES = ['under_review', 'resolved', 'dismissed'];
const VALID_ADMIN_ACTIONS = [
  'none',
  'warning_issued',
  'ride_removed',
  'user_suspended',
  'no_action_needed',
];

// GET /api/admin/overview
// Real platform metrics and recent moderation activity from MongoDB
const getOverview = async (req, res) => {
  try {
    const [
      totalUsers,
      studentUsers,
      adminUsers,
      suspendedUsers,
      totalRides,
      openRides,
      fullRides,
      activeRides,
      completedRides,
      totalBookings,
      pendingBookings,
      acceptedBookings,
      pendingReports,
      underReviewReports,
      safetyPendingReports,
      recentRides,
      recentBookings,
      recentStudents,
      pendingReportsList,
      recentReports,
      recentLogs,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: { $ne: 'admin' } }),
      User.countDocuments({ role: 'admin' }),
      User.countDocuments({ accountStatus: 'suspended' }),
      Ride.countDocuments({ status: { $ne: 'deleting' } }),
      Ride.countDocuments({ status: 'open' }),
      Ride.countDocuments({ status: 'full' }),
      Ride.countDocuments({
        status: { $in: ['open', 'full'] },
        journeyStatus: { $ne: 'completed' },
      }),
      Ride.countDocuments({ status: { $ne: 'deleting' }, journeyStatus: 'completed' }),
      Booking.countDocuments(),
      Booking.countDocuments({ status: 'pending' }),
      Booking.countDocuments({ status: 'accepted' }),
      Report.countDocuments({ status: 'pending' }),
      Report.countDocuments({ status: 'under_review' }),
      Report.countDocuments({
        isSafetyIncident: true,
        status: { $in: ['pending', 'under_review'] },
      }),
      Ride.find({ status: { $ne: 'deleting' } })
        .populate('driver', 'name usn')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Booking.find()
        .populate('rider', 'name usn')
        .populate('ride', 'from to date time status')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      User.find({ role: { $ne: 'admin' } })
        .select('name usn accountStatus createdAt')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Report.find({ status: { $in: ['pending', 'under_review'] } })
        .populate('reporter', 'name usn')
        .populate('targetRide', 'from to date time status')
        .populate('targetUser', 'name usn accountStatus')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Report.find()
        .populate('reporter', 'name usn')
        .populate('targetRide', 'from to date time status')
        .populate('targetUser', 'name usn accountStatus')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      ModerationLog.find()
        .populate('admin', 'name')
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
    ]);

    res.status(200).json({
      stats: {
        totalUsers,
        studentUsers,
        adminUsers,
        suspendedUsers,
        totalRides,
        openRides,
        fullRides,
        activeRides,
        completedRides,
        totalBookings,
        pendingBookings,
        acceptedBookings,
        pendingReports,
        underReviewReports,
        safetyPendingReports,
      },
      recentRides,
      recentBookings,
      recentStudents,
      pendingReportsList,
      recentReports,
      recentLogs,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error loading admin overview', error: error.message });
  }
};

// GET /api/admin/users
// Searchable, filterable list of registered users with real ride counts
const getUsers = async (req, res) => {
  try {
    const { search = '', status = 'all', role = 'all' } = req.query;
    const query = {};

    const cleanSearch = String(search).trim();
    if (cleanSearch) {
      const rx = new RegExp(escapeRegex(cleanSearch), 'i');
      query.$or = [{ name: rx }, { email: rx }, { usn: rx }];
    }

    if (status === 'active') {
      query.accountStatus = { $in: ['active', null] };
    } else if (status === 'suspended') {
      query.accountStatus = 'suspended';
    }

    if (role === 'student') {
      query.role = { $ne: 'admin' };
    } else if (role === 'admin') {
      query.role = 'admin';
    }

    const [users, rideCountsAgg, bookingCountsAgg] = await Promise.all([
      User.find(query).select('-password').sort({ createdAt: -1 }).lean(),
      Ride.aggregate([
        { $match: { status: { $ne: 'deleting' } } },
        { $group: { _id: '$driver', count: { $sum: 1 } } },
      ]),
      Booking.aggregate([{ $group: { _id: '$rider', count: { $sum: 1 } } }]),
    ]);

    const rideCountMap = new Map(rideCountsAgg.map((item) => [String(item._id), item.count]));
    const bookingCountMap = new Map(bookingCountsAgg.map((item) => [String(item._id), item.count]));

    const enrichedUsers = users.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      usn: u.usn,
      role: u.role || 'student',
      accountStatus: u.accountStatus || 'active',
      suspensionReason: u.suspensionReason || '',
      suspendedAt: u.suspendedAt || null,
      createdAt: u.createdAt,
      totalRidesPosted: rideCountMap.get(String(u._id)) || 0,
      totalBookingsMade: bookingCountMap.get(String(u._id)) || 0,
    }));

    res.status(200).json({ users: enrichedUsers });
  } catch (error) {
    res.status(500).json({ message: 'Server error loading users', error: error.message });
  }
};

// GET /api/admin/users/:id
// Returns user details, activity counts, reports against user, and moderation history
const getUserById = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const user = await User.findById(req.params.id)
      .select('-password')
      .populate('suspendedBy', 'name email')
      .lean();

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const [ridesCount, bookingsCount, reportsAgainst, moderationLogs] = await Promise.all([
      Ride.countDocuments({ driver: user._id, status: { $ne: 'deleting' } }),
      Booking.countDocuments({ rider: user._id }),
      Report.find({ targetUser: user._id })
        .populate('reporter', 'name usn')
        .populate('targetRide', 'from to date time')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      ModerationLog.find({ targetType: 'user', targetId: user._id })
        .populate('admin', 'name email')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
    ]);

    res.status(200).json({
      user: {
        ...user,
        role: user.role || 'student',
        accountStatus: user.accountStatus || 'active',
      },
      activity: {
        ridesCount,
        bookingsCount,
      },
      reportsAgainst,
      moderationLogs,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching user details', error: error.message });
  }
};

// PATCH /api/admin/users/:id/suspend
// Suspends an account without deleting the user or historical bookings
const suspendUser = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 5 || reason.length > 500) {
      return res.status(400).json({
        message: 'Please provide a suspension reason (5 to 500 characters)',
      });
    }

    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ message: 'Administrators cannot suspend their own account' });
    }

    const target = await User.findById(req.params.id).select('-password');
    if (!target) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (target.accountStatus === 'suspended') {
      return res.status(400).json({ message: 'User account is already suspended' });
    }

    // Prevent removing the last active administrator
    if ((target.role || 'student') === 'admin') {
      const otherActiveAdmins = await User.countDocuments({
        _id: { $ne: target._id },
        role: 'admin',
        accountStatus: { $ne: 'suspended' },
      });
      if (otherActiveAdmins < 1) {
        return res.status(400).json({
          message: 'Cannot suspend the last active administrator account',
        });
      }
    }

    target.accountStatus = 'suspended';
    target.suspensionReason = reason;
    target.suspendedAt = new Date();
    target.suspendedBy = req.user._id;
    await target.save();

    await ModerationLog.create({
      admin: req.user._id,
      action: 'suspend_user',
      targetType: 'user',
      targetId: target._id,
      targetSummary: `${target.name} (${target.usn})`,
      reason,
    });

    res.status(200).json({
      message: `${target.name} has been suspended.`,
      user: {
        _id: target._id,
        name: target.name,
        email: target.email,
        usn: target.usn,
        role: target.role || 'student',
        accountStatus: target.accountStatus,
        suspensionReason: target.suspensionReason,
        suspendedAt: target.suspendedAt,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error suspending user', error: error.message });
  }
};

// PATCH /api/admin/users/:id/reactivate
// Reactivates a suspended account and logs the decision
const reactivateUser = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const rawReason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    const reason = rawReason || 'Reactivated by administrator';
    if (reason.length > 500) {
      return res.status(400).json({ message: 'Reason cannot exceed 500 characters' });
    }

    const target = await User.findById(req.params.id).select('-password');
    if (!target) {
      return res.status(404).json({ message: 'User not found' });
    }

    if ((target.accountStatus || 'active') === 'active') {
      return res.status(400).json({ message: 'User account is already active' });
    }

    target.accountStatus = 'active';
    target.suspensionReason = '';
    target.suspendedAt = null;
    target.suspendedBy = null;
    await target.save();

    await ModerationLog.create({
      admin: req.user._id,
      action: 'reactivate_user',
      targetType: 'user',
      targetId: target._id,
      targetSummary: `${target.name} (${target.usn})`,
      reason,
    });

    res.status(200).json({
      message: `${target.name} has been reactivated.`,
      user: {
        _id: target._id,
        name: target.name,
        email: target.email,
        usn: target.usn,
        role: target.role || 'student',
        accountStatus: target.accountStatus,
        suspensionReason: '',
        suspendedAt: null,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error reactivating user', error: error.message });
  }
};

// GET /api/admin/rides
// Searchable, filterable rides list with driver info, booking counts, and report counts
const getRides = async (req, res) => {
  try {
    const { search = '', status = 'all', reportedOnly = 'false' } = req.query;
    const query = { status: { $ne: 'deleting' } };

    if (status === 'open' || status === 'full') {
      query.status = status;
    }

    const cleanSearch = String(search).trim();
    if (cleanSearch) {
      const rx = new RegExp(escapeRegex(cleanSearch), 'i');
      const matchingDrivers = await User.find({
        $or: [{ name: rx }, { usn: rx }, { email: rx }],
      })
        .select('_id')
        .lean();
      const driverIds = matchingDrivers.map((d) => d._id);

      query.$or = [{ from: rx }, { to: rx }];
      if (driverIds.length > 0) {
        query.$or.push({ driver: { $in: driverIds } });
      }
    }

    const [rides, bookingAgg, reportAgg] = await Promise.all([
      Ride.find(query)
        .populate('driver', 'name email usn phone accountStatus')
        .sort({ createdAt: -1 })
        .lean(),
      Booking.aggregate([
        { $group: { _id: '$ride', total: { $sum: 1 }, active: { $sum: { $cond: [{ $in: ['$status', ['pending', 'accepted']] }, 1, 0] } } } },
      ]),
      Report.aggregate([
        { $match: { targetType: 'ride', targetRide: { $ne: null } } },
        {
          $group: {
            _id: '$targetRide',
            total: { $sum: 1 },
            open: {
              $sum: { $cond: [{ $in: ['$status', ['pending', 'under_review']] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const bookingMap = new Map(bookingAgg.map((b) => [String(b._id), b]));
    const reportMap = new Map(reportAgg.map((r) => [String(r._id), r]));

    let enrichedRides = rides.map((ride) => {
      const bStats = bookingMap.get(String(ride._id)) || { total: 0, active: 0 };
      const rStats = reportMap.get(String(ride._id)) || { total: 0, open: 0 };
      return {
        ...ride,
        bookingsCount: bStats.total,
        activeBookingsCount: bStats.active,
        totalReportsCount: rStats.total,
        openReportsCount: rStats.open,
      };
    });

    if (reportedOnly === 'true') {
      enrichedRides = enrichedRides.filter((r) => r.totalReportsCount > 0);
    }

    res.status(200).json({ rides: enrichedRides });
  } catch (error) {
    res.status(500).json({ message: 'Server error loading rides', error: error.message });
  }
};

// DELETE /api/admin/rides/:id
// Moderated ride removal preserving booking history using the same safe lock-cancel-delete flow
const removeRide = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid ride ID' });
    }

    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 5 || reason.length > 500) {
      return res.status(400).json({
        message: 'Please provide a moderation reason (5 to 500 characters) to remove this ride',
      });
    }

    const existingRide = await Ride.findById(req.params.id);
    if (!existingRide) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    const lockedRide = await Ride.findOneAndUpdate(
      { _id: existingRide._id },
      { $set: { status: 'deleting' } },
      { new: true }
    );

    if (!lockedRide) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    // Preserve every Booking document while transitioning active bookings to cancelled
    const updateResult = await Booking.updateMany(
      { ride: existingRide._id, status: { $in: ['pending', 'accepted'] } },
      {
        $set: {
          status: 'cancelled',
          pendingOperation: 'none',
          activeAttemptId: null,
          operationStartedAt: null,
        },
      }
    );

    await Booking.updateMany(
      { ride: existingRide._id, status: 'cancelled', pendingOperation: { $ne: 'none' } },
      { $set: { pendingOperation: 'none', operationStartedAt: null } }
    );

    const deleteResult = await Ride.deleteOne({ _id: existingRide._id });
    if (deleteResult.deletedCount === 0) {
      return res.status(404).json({ message: 'Ride not found' });
    }

    const summary = `${existingRide.from} → ${existingRide.to} (${existingRide.date} ${existingRide.time})`;

    await ModerationLog.create({
      admin: req.user._id,
      action: 'remove_ride',
      targetType: 'ride',
      targetId: existingRide._id,
      targetSummary: summary,
      reason,
    });

    // Notify driver about moderation removal without failing the operation if notification errors
    try {
      await Notification.create({
        recipient: existingRide.driver,
        title: 'Ride Removed by Administrator',
        message: `Your ride ${summary} was removed during moderation. Reason: ${reason}`,
        type: 'moderation_notice',
        booking: null,
        ride: null,
      });
    } catch {
      // Non-fatal
    }

    res.status(200).json({
      message: 'Ride removed and active passenger bookings safely cancelled.',
      cancelledBookingsCount: updateResult.modifiedCount || 0,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error removing ride', error: error.message });
  }
};

// GET /api/admin/reports
// Lists reports with counts across all 4 statuses, optional filters, search, and related booking/ride info
const getReports = async (req, res) => {
  try {
    const {
      status = 'all',
      category = 'all',
      targetType = 'all',
      safetyOnly = 'false',
      search = '',
    } = req.query;

    const baseScope = {};
    if (safetyOnly === 'true') baseScope.isSafetyIncident = true;

    const query = { ...baseScope };
    if (status !== 'all') query.status = status;
    if (category !== 'all') query.category = category;
    if (targetType === 'ride' || targetType === 'user') query.targetType = targetType;

    const [reportsRaw, pendingCount, underReviewCount, resolvedCount, dismissedCount] =
      await Promise.all([
        Report.find(query)
          .populate('reporter', 'name email usn')
          .populate({
            path: 'targetRide',
            select: 'from to date time status availableSeats totalSeats driver',
            populate: { path: 'driver', select: 'name usn email' },
          })
          .populate('targetUser', 'name email usn accountStatus suspensionReason')
          .populate('relatedBooking', 'seats status createdAt')
          .populate('reviewedBy', 'name email')
          .sort({ createdAt: -1 })
          .lean(),
        Report.countDocuments({ ...baseScope, status: 'pending' }),
        Report.countDocuments({ ...baseScope, status: 'under_review' }),
        Report.countDocuments({ ...baseScope, status: 'resolved' }),
        Report.countDocuments({ ...baseScope, status: 'dismissed' }),
      ]);

    const cleanSearch = String(search).trim().toLowerCase();
    const reports = cleanSearch
      ? reportsRaw.filter((rep) => {
          const haystack = [
            rep.description,
            rep.category,
            rep.evidenceReference,
            rep.reporter?.name,
            rep.reporter?.usn,
            rep.reporter?.email,
            rep.targetUser?.name,
            rep.targetUser?.usn,
            rep.targetRide?.from,
            rep.targetRide?.to,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(cleanSearch);
        })
      : reportsRaw;

    res.status(200).json({
      reports,
      statusCounts: {
        pending: pendingCount,
        under_review: underReviewCount,
        resolved: resolvedCount,
        dismissed: dismissedCount,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error loading reports', error: error.message });
  }
};

// PATCH /api/admin/reports/:id
// Marks a report under_review, resolved, or dismissed with an admin action and private internal note
const updateReportStatus = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid report ID' });
    }

    const { status, adminAction = 'none', adminNote = '' } = req.body;

    if (!VALID_REPORT_STATUSES.includes(status)) {
      return res.status(400).json({
        message: 'Status must be under_review, resolved, or dismissed',
      });
    }

    if (!VALID_ADMIN_ACTIONS.includes(adminAction)) {
      return res.status(400).json({ message: 'Invalid admin action specified' });
    }

    const cleanNote = typeof adminNote === 'string' ? adminNote.trim() : '';
    if (cleanNote.length > 500) {
      return res.status(400).json({ message: 'Admin note cannot exceed 500 characters' });
    }

    if ((status === 'resolved' || status === 'dismissed') && cleanNote.length < 3) {
      return res.status(400).json({
        message: 'Please record a brief administrative decision note (at least 3 characters)',
      });
    }

    const report = await Report.findById(req.params.id);
    if (!report) {
      return res.status(404).json({ message: 'Report not found' });
    }

    report.status = status;
    report.adminAction = adminAction;
    report.adminNote = cleanNote;
    report.reviewedBy = req.user._id;
    report.reviewedAt = new Date();
    await report.save();

    const logAction =
      status === 'under_review'
        ? 'review_report'
        : status === 'resolved'
        ? 'resolve_report'
        : 'dismiss_report';

    await ModerationLog.create({
      admin: req.user._id,
      action: logAction,
      targetType: 'report',
      targetId: report._id,
      targetSummary: `${report.targetType} report (${report.category})`,
      reason: cleanNote || `Marked report ${status} (${adminAction})`,
    });

    // Notify reporter when resolved or dismissed (NEVER expose internal adminNote to students)
    if (status === 'resolved' || status === 'dismissed') {
      const outcomeLabel = adminAction.replace(/_/g, ' ');
      const outcomeClause =
        adminAction && adminAction !== 'none' ? ` Outcome: ${outcomeLabel}.` : '';
      await createNotificationSafe({
        recipient: report.reporter,
        title: status === 'resolved' ? 'Report Resolved' : 'Report Dismissed',
        message: `Your ${report.category.replace(/_/g, ' ')} report has been reviewed and marked ${status}.${outcomeClause}`,
        type: 'report_updated',
        booking: null,
        ride: report.targetRide || null,
        report: report._id,
      });
    }

    const populated = await Report.findById(report._id)
      .populate('reporter', 'name email usn')
      .populate({
        path: 'targetRide',
        select: 'from to date time status availableSeats totalSeats driver',
        populate: { path: 'driver', select: 'name usn email' },
      })
      .populate('targetUser', 'name email usn accountStatus')
      .populate('relatedBooking', 'seats status createdAt')
      .populate('reviewedBy', 'name email')
      .lean();

    res.status(200).json({
      message: `Report updated to ${status.replace('_', ' ')}.`,
      report: populated,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error updating report', error: error.message });
  }
};

module.exports = {
  getOverview,
  getUsers,
  getUserById,
  suspendUser,
  reactivateUser,
  getRides,
  removeRide,
  getReports,
  updateReportStatus,
};
