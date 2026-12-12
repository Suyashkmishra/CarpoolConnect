const express = require('express');
const auth = require('../middleware/auth');
const { createReport, getMyReports } = require('../controllers/reportController');

const router = express.Router();

// Reporting requires authentication; submitting requires an active (non-suspended) account
router.post('/', auth, auth.requireActiveUser, createReport);
router.get('/mine', auth, getMyReports);

module.exports = router;
