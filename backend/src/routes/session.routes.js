'use strict';

/**
 * @file session.routes.js
 * @description Routes for CDSS Session Quality Gate Assessment & Cognitive Screening (/api/sessions)
 */

const express = require('express');
const { body, param } = require('express-validator');
const {
  assessSessionAudio,
  assessSessionQuestionnaire,
  runMultimodalScreening,
  createSession,
  updateSessionData,
  getSessionsByPatient,
} = require('../controllers/session.controller');
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const validate = require('../middleware/validate.middleware');

const router = express.Router();

// Protect all session routes with JWT authentication middleware
router.use(protect);

/**
 * @route POST /api/sessions
 * @desc  Create a new blank screening session for a patient
 */
router.post(
  '/',
  [body('patientId').isMongoId().withMessage('Invalid patient ID')],
  validate,
  createSession
);

/**
 * @route GET /api/sessions/patient/:patientId
 * @desc  Fetch all completed screening sessions for a specific patient, sorted newest-first.
 *        IMPORTANT: This route MUST be declared before /:sessionId routes so Express
 *        does not try to interpret the literal string "patient" as a MongoDB ObjectId.
 */
router.get(
  '/patient/:patientId',
  [param('patientId').isMongoId().withMessage('Invalid patient ID format')],
  validate,
  getSessionsByPatient
);


/**
 * @route PATCH /api/sessions/:sessionId
 * @desc  Update questionnaire scores, quality metrics, and audioFilePath on an existing session
 */
router.patch(
  '/:sessionId',
  [param('sessionId').isMongoId().withMessage('Invalid session ID format')],
  validate,
  updateSessionData
);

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

// ─────────────────────────────────────────────────────────────────────────────
// Module 3 — Multimodal Cognitive Screening
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @route POST /api/sessions/:sessionId/screen
 * @desc  Runs the full quality-weighted multimodal cognitive screening pipeline.
 *
 *        Prerequisites (must already be set on the Session document):
 *          - session.questionnaire.{orientation, registration, attention, recall, language}
 *          - session.qualityMetrics.speechQualityScore  (from Stage 1 audio gate)
 *          - session.qualityMetrics.questionnaireQualityScore
 *          - session.audioFilePath  (optional — used when speech_quality > 0)
 *
 *        Side-effects:
 *          - Writes session.mlPrediction + session.fusedScore to MongoDB.
 *
 * @access Protected (JWT)
 */
router.post(
  '/:sessionId/screen',
  [param('sessionId').isMongoId().withMessage('Invalid session ID format')],
  validate,
  runMultimodalScreening
);

module.exports = router;
