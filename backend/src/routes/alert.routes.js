'use strict';
const express = require('express');
const { getAlerts, createAlert, acknowledgeAlert } = require('../controllers/alert.controller');
const { protect } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(protect);
router.route('/').get(getAlerts).post(createAlert);
router.patch('/:id/acknowledge', acknowledgeAlert);

module.exports = router;
