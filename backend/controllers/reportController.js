const mongoose = require('mongoose');
const Report = require('../models/Report');
const Ride = require('../models/Ride');
const User = require('../models/User');
const Booking = require('../models/Booking');
const { createNotificationSafe } = require('./notificationController');

const { REPORT_CATEGORIES, SAFETY_CATEGORIES } = Report;

// POST /api/reports
// Allows an active logged-in student to report a ride or another user in a relevant context
const createReport = async (req, res) => {
  try {
    const {
      targetType,
      targetId,
      category,
      description,
      relatedRideId = null,
      relatedBookingId = null,
      evidenceReference = '',
    } = req.body;

    if (targetType !== 'ride' && targetType !== 'user') {
      return res.status(400).json({ message: 'Report targetType must be "ride" or "user"' });
    }

    if (!targetId || !mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({ message: 'Please provide a valid target ID' });
    }

    if (relatedRideId && !mongoose.isValidObjectId(relatedRideId)) {
      return res.status(400).json({ message: 'Invalid related ride ID' });
    }

    if (relatedBookingId && !mongoose.isValidObjectId(relatedBookingId)) {
      return res.status(400).json({ message: 'Invalid related booking ID' });
    }

    if (!REPORT_CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Please select a valid report category' });
    }

    const cleanDescription = typeof description === 'string' ? description.trim() : '';
    if (cleanDescription.length < 10 || cleanDescription.length > 1000) {
      return res.status(400).json({
        message: 'Description must be between 10 and 1000 characters',
      });
    }

    const cleanEvidence =
      typeof evidenceReference === 'string' ? evidenceReference.trim().slice(0, 500) : '';

    let targetRideId = null;
    let targetUserId = null;
    let verifiedBookingId = null;
    let targetSummaryLabel = '';

    // Validate optional booking reference ownership & participant involvement
    let relatedBookingDoc = null;
    if (relatedBookingId) {
      relatedBookingDoc = await Booking.findById(relatedBookingId).populate('ride', 'driver from to date');
      if (!relatedBookingDoc) {
        return res.status(404).json({ message: 'Related booking not found' });
      }
      const reporterIdStr = req.user._id.toString();
      const riderIdStr = String(relatedBookingDoc.rider);
      const driverIdStr = relatedBookingDoc.ride ? String(relatedBookingDoc.ride.driver) : '';
      if (reporterIdStr !== riderIdStr && reporterIdStr !== driverIdStr) {
        return res.status(403).json({
          message: 'You can only attach a booking reference that you participated in',
        });
      }
      verifiedBookingId = relatedBookingDoc._id;
    }

    if (targetType === 'ride') {
      const ride = await Ride.findById(targetId);
      if (!ride || ride.status === 'deleting') {
        return res.status(404).json({ message: 'Reported ride not found' });
      }
      if (ride.driver.toString() === req.user._id.toString()) {
        return res.status(400).json({ message: 'You cannot report your own ride' });
      }
      if (relatedBookingDoc && String(relatedBookingDoc.ride?._id || relatedBookingDoc.ride) !== String(ride._id)) {
        return res.status(400).json({ message: 'Booking reference does not match the reported ride' });
      }
      targetRideId = ride._id;
      targetUserId = ride.driver;
      targetSummaryLabel = `ride ${ride.from} → ${ride.to} (${ride.date})`;
    } else {
      const targetUser = await User.findById(targetId).select('_id name usn role');
      if (!targetUser) {
        return res.status(404).json({ message: 'Reported user not found' });
      }
      if (targetUser._id.toString() === req.user._id.toString()) {
        return res.status(400).json({ message: 'You cannot report yourself' });
      }
      targetUserId = targetUser._id;
      targetSummaryLabel = `user ${targetUser.name} (${targetUser.usn})`;

      if (relatedBookingDoc) {
        const riderIdStr = String(relatedBookingDoc.rider);
        const driverIdStr = relatedBookingDoc.ride ? String(relatedBookingDoc.ride.driver) : '';
        const targetIdStr = String(targetUser._id);
        if (targetIdStr !== riderIdStr && targetIdStr !== driverIdStr) {
          return res.status(400).json({
            message: 'Reported user did not participate in the referenced booking',
          });
        }
        if (relatedBookingDoc.ride?._id) {
          targetRideId = relatedBookingDoc.ride._id;
        }
      } else if (relatedRideId) {
        const contextRide = await Ride.findById(relatedRideId).select('_id driver');
        if (!contextRide) {
          return res.status(404).json({ message: 'Related ride not found' });
        }
        targetRideId = contextRide._id;
      }
    }

    // Prevent duplicate open reports from the same reporter against the same target
    const duplicateQuery =
      targetType === 'ride'
        ? {
            reporter: req.user._id,
            targetType: 'ride',
            targetRide: targetRideId,
            status: { $in: ['pending', 'under_review'] },
          }
        : {
            reporter: req.user._id,
            targetType: 'user',
            targetUser: targetUserId,
            status: { $in: ['pending', 'under_review'] },
          };

    const existingOpen = await Report.findOne(duplicateQuery);
    if (existingOpen) {
      return res.status(400).json({
        message: 'You already have an open report for this item. An administrator will review it.',
      });
    }

    const isSafetyIncident = SAFETY_CATEGORIES.includes(category);

    const report = await Report.create({
      reporter: req.user._id,
      targetType,
      targetRide: targetRideId,
      targetUser: targetUserId,
      relatedBooking: verifiedBookingId,
      category,
      isSafetyIncident,
      description: cleanDescription,
      evidenceReference: cleanEvidence,
    });

    // Notify active administrators about the new report without duplicating or failing submission
    const activeAdmins = await User.find({
      role: 'admin',
      accountStatus: { $ne: 'suspended' },
    })
      .select('_id')
      .lean();

    const categoryLabel = category.replace(/_/g, ' ');
    await Promise.all(
      activeAdmins.map((admin) =>
        createNotificationSafe({
          recipient: admin._id,
          title: isSafetyIncident ? 'New Safety Report' : 'New Moderation Report',
          message: `${req.user.name} (${req.user.usn}) reported ${targetSummaryLabel} for ${categoryLabel}.`,
          type: 'report_submitted',
          booking: null,
          ride: targetRideId,
          report: report._id,
        })
      )
    );

    res.status(201).json({
      message: 'Report submitted successfully for administrative review.',
      report,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(400).json({
        message: 'You already have an open report for this item. An administrator will review it.',
      });
    }
    res.status(500).json({ message: 'Server error submitting report', error: error.message });
  }
};

// GET /api/reports/mine
// Returns reports submitted by the logged-in user (never exposes internal adminNote or reviewer identity)
const getMyReports = async (req, res) => {
  try {
    const reports = await Report.find({ reporter: req.user._id })
      .select('-adminNote -reviewedBy')
      .populate('targetRide', 'from to date time status')
      .populate('targetUser', 'name usn')
      .populate('relatedBooking', 'seats status')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ reports });
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching your reports', error: error.message });
  }
};

module.exports = {
  createReport,
  getMyReports,
};
