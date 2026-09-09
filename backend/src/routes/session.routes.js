'use strict';

/**
 * @file session.routes.js
 * @description Routes for CDSS Session Quality Gate Assessment (/api/sessions)
 */

const express = require('express');
const { body, param } = require('express-validator');
const {
  assessSessionAudio,
  assessSessionQuestionnaire,
} = require('../controllers/session.controller');
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const validate = require('../middleware/validate.middleware');

const router = express.Router();

// Protect all session routes with JWT authentication middleware
router.use(protect);

/**
 * @route POST /api/sessions/:sessionId/assess-audio
 * @desc Upload audio file & orchestrate quality gate assessment via FastAPI AI Service
 */
router.post(
  '/:sessionId/assess-audio',
  [param('sessionId').isMongoId().withMessage('Invalid session ID format')],
  validate,
  upload.single('audio'),
  assessSessionAudio
);

/**
 * @route POST /api/sessions/:sessionId/assess-questionnaire
 * @desc Submit questionnaire JSON & orchestrate quality gate assessment via FastAPI AI Service
 */
router.post(
  '/:sessionId/assess-questionnaire',
  [
    param('sessionId').isMongoId().withMessage('Invalid session ID format'),
    body('answers').isArray().withMessage('Answers must be an array of question responses'),
    body('total_questions')
      .isInt({ min: 1 })
      .withMessage('total_questions must be a positive integer'),
  ],
  validate,
  assessSessionQuestionnaire
);

module.exports = router;
