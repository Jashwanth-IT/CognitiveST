'use strict';

/**
 * @file session.controller.js
 * @description Orchestrator controller bridging Express backend with Python FastAPI AI Quality Service
 */

const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const Session = require('../models/Session');
const Patient = require('../models/Patient');
const logger = require('../config/logger');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';

// ─────────────────────────────────────────────────────────────────────────────
// Stage 1 — Audio Quality Gate
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @route POST /api/sessions/:sessionId/assess-audio
 * @desc Accepts uploaded audio file, streams to FastAPI AI Quality Gate, updates MongoDB Session quality state.
 * @access Protected
 */
exports.assessSessionAudio = async (req, res) => {
  const { sessionId } = req.params;

  // 1. Verify session existence in MongoDB
  const session = await Session.findById(sessionId);
  if (!session) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlink(req.file.path, () => {});
    }
    return res.status(404).json({ error: 'Session not found' });
  }

  // 2. Ensure audio file was attached
  if (!req.file) {
    return res.status(400).json({ error: 'Audio file is required under the "audio" field' });
  }

  let aiResponse;
  try {
    // 3. Prepare FormData stream to forward to FastAPI AI service
    const form = new FormData();
    form.append('file', fs.createReadStream(req.file.path), {
      filename: req.file.originalname,
      contentType: req.file.mimetype || 'audio/wav',
    });

    logger.info(`[Quality Gate] Forwarding audio file '${req.file.filename}' to FastAPI at ${AI_SERVICE_URL}/quality/assess-audio`);

    aiResponse = await axios.post(`${AI_SERVICE_URL}/quality/assess-audio`, form, {
      headers: { ...form.getHeaders() },
      timeout: 20000,
    });
  } catch (err) {
    logger.error('[Quality Gate Error] FastAPI Audio Assessment failed:', err.message);

    if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
      return res.status(503).json({
        error: 'AI Quality Service is currently unavailable. Please verify the AI service is running.',
      });
    }

    const status = err.response?.status || 500;
    const message = err.response?.data?.detail || 'Failed to analyze audio quality';
    return res.status(status).json({ error: message });
  } finally {
    // 4. Always clean up temporary audio file from disk
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlink(req.file.path, (unlinkErr) => {
        if (unlinkErr) logger.error('Failed to remove temp audio file:', unlinkErr);
      });
    }
  }

  const { quality_score, passed, metrics, message } = aiResponse.data;

  // 5. Update Session record in MongoDB
  session.qualityPassed = Boolean(passed);
  session.fusedScore = Math.round(quality_score * 100);
  await session.save();

  // 6. Return unified response to client
  return res.status(200).json({
    success: true,
    sessionId: session._id,
    quality: { score: quality_score, passed, metrics, message },
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// Stage 1 — Questionnaire Quality Gate
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @route POST /api/sessions/:sessionId/assess-questionnaire
 * @desc Forwards questionnaire JSON to FastAPI AI Quality Gate & updates MongoDB Session.
 * @access Protected
 */
exports.assessSessionQuestionnaire = async (req, res) => {
  const { sessionId } = req.params;
  const { answers, total_questions } = req.body;

  // 1. Verify session existence in MongoDB
  const session = await Session.findById(sessionId);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  let aiResponse;
  try {
    logger.info(`[Quality Gate] Forwarding questionnaire data to FastAPI at ${AI_SERVICE_URL}/quality/assess-questionnaire`);

    aiResponse = await axios.post(
      `${AI_SERVICE_URL}/quality/assess-questionnaire`,
      { answers, total_questions },
      { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
    );
  } catch (err) {
    logger.error('[Quality Gate Error] FastAPI Questionnaire Assessment failed:', err.message);

    if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
      return res.status(503).json({
        error: 'AI Quality Service is currently unavailable. Please verify the AI service is running.',
      });
    }

    const status = err.response?.status || 500;
    const message = err.response?.data?.detail || 'Failed to analyze questionnaire quality';
    return res.status(status).json({ error: message });
  }

  const { quality_score, passed, completeness_pct, message } = aiResponse.data;

  // 2. Update Session record in MongoDB
  session.qualityPassed = Boolean(passed);
  session.fusedScore = Math.round(quality_score * 100);
  await session.save();

  // 3. Return unified response to client
  return res.status(200).json({
    success: true,
    sessionId: session._id,
    quality: { score: quality_score, passed, completeness_pct, message },
  });
};

// ═══════════════════════════════════════════════════════════════════════════
// Module 3 — Multimodal Cognitive Screening Fusion
// ═══════════════════════════════════════════════════════════════════════════

/**
 * @route  POST /api/sessions/:sessionId/screen
 * @desc   Runs quality-weighted multimodal cognitive risk screening.
 *
 *         Workflow:
 *           1. Load Session from MongoDB (must contain questionnaire sub-doc).
 *           2. Load linked Patient to retrieve age.
 *           3. Validate that all five MMSE sub-scores are present.
 *           4. Build the /predict/fuse payload from session + patient data.
 *           5. POST to FastAPI AI service and receive the fusion result.
 *           6. Persist full ML prediction (risk class, SHAP, modality scores)
 *              back into the Session document.
 *           7. Return the updated session to the caller.
 *
 * @access Protected (JWT)
 */
exports.runMultimodalScreening = async (req, res) => {
  const { sessionId } = req.params;

  // ── 1. Fetch Session ──────────────────────────────────────────────────────
  const session = await Session.findById(sessionId);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  // ── 2. Fetch linked Patient for age ──────────────────────────────────────
  let patient;
  try {
    patient = await Patient.findById(session.patientId).select('age name');
  } catch (_) {
    patient = null;
  }
  if (!patient) {
    return res.status(404).json({
      error: 'Patient record linked to this session could not be found.',
    });
  }

  // ── 3. Validate questionnaire data is present ────────────────────────────
  const q = session.questionnaire;
  const REQUIRED_Q_FIELDS = ['orientation', 'registration', 'attention', 'recall', 'language'];
  const missingFields = REQUIRED_Q_FIELDS.filter(
    (f) => q?.[f] === null || q?.[f] === undefined
  );
  if (missingFields.length > 0) {
    return res.status(400).json({
      error: 'Questionnaire data is incomplete. Please submit cognitive scores before screening.',
      missingFields,
    });
  }

  // ── 4. Build FastAPI /predict/fuse payload ───────────────────────────────
  const fusePayload = {
    session_id: String(session._id),
    questionnaire_data: {
      orientation_score:  Number(q.orientation),
      registration_score: Number(q.registration),
      attention_score:    Number(q.attention),
      recall_score:       Number(q.recall),
      language_score:     Number(q.language),
      age:                Number(patient.age) || 70,
    },
    audio_file_path: session.audioFilePath || null,
    quality_scores: {
      speech_quality:        Number(session.qualityMetrics?.speechQualityScore)        || 0.0,
      questionnaire_quality: Number(session.qualityMetrics?.questionnaireQualityScore) || 1.0,
    },
  };

  logger.info(
    `[Screening] POST /predict/fuse  session=${sessionId}  ` +
    `audio=${Boolean(fusePayload.audio_file_path)}  ` +
    `speechQuality=${fusePayload.quality_scores.speech_quality}`
  );

  // ── 5. Call FastAPI AI service ────────────────────────────────────────────
  let aiData;
  try {
    const aiResponse = await axios.post(
      `${AI_SERVICE_URL}/predict/fuse`,
      fusePayload,
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 30000,   // Allow up to 30 s for SHAP + optional acoustic extraction
      }
    );
    aiData = aiResponse.data;
  } catch (err) {
    logger.error('[Screening Error] FastAPI /predict/fuse failed:', err.message);

    if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
      return res.status(503).json({
        error: 'AI Screening Service is currently unavailable. Please verify the AI service is running.',
      });
    }

    const httpStatus = err.response?.status || 500;
    const detail     = err.response?.data?.detail || 'Multimodal screening inference failed.';
    return res.status(httpStatus).json({ error: detail });
  }

  // ── 6. Persist ML prediction into Session document ───────────────────────
  session.mlPrediction = {
    riskClass:      aiData.risk_class,
    fusedRiskScore: aiData.fused_risk_score,
    confidence:     aiData.confidence,
    modalityBreakdown: {
      speechRisk:        aiData.modality_breakdown?.speech_risk        ?? null,
      questionnaireRisk: aiData.modality_breakdown?.questionnaire_risk ?? null,
    },
    weightsApplied: {
      speechWeight:        aiData.weights_applied?.speech_weight        ?? null,
      questionnaireWeight: aiData.weights_applied?.questionnaire_weight ?? null,
    },
    shapExplanations: (aiData.shap_explanations || []).map((s) => ({
      feature:                 s.feature,
      impact:                  s.impact,
      clinical_interpretation: s.clinical_interpretation,
    })),
    screenedAt: new Date(),
  };

  // Mirror fused risk score into the top-level fusedScore field (0–100 int)
  session.fusedScore = Math.round(aiData.fused_risk_score * 100);

  await session.save();

  logger.info(
    `[Screening] Complete  session=${sessionId}  ` +
    `risk_class="${aiData.risk_class}"  fused_score=${aiData.fused_risk_score}`
  );

  // ── 7. Return updated session to caller ──────────────────────────────────
  return res.status(200).json({
    success: true,
    sessionId: session._id,
    screening: {
      riskClass:         aiData.risk_class,
      fusedRiskScore:    aiData.fused_risk_score,
      confidence:        aiData.confidence,
      modalityBreakdown: aiData.modality_breakdown,
      weightsApplied:    aiData.weights_applied,
      shapExplanations:  aiData.shap_explanations,
      screenedAt:        session.mlPrediction.screenedAt,
    },
    session: {
      _id:          session._id,
      patientId:    session.patientId,
      doctorId:     session.doctorId,
      riskClass:    session.riskClass,
      fusedScore:   session.fusedScore,
      mlPrediction: session.mlPrediction,
      updatedAt:    session.updatedAt,
    },
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// Session Lifecycle Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @route  POST /api/sessions
 * @desc   Create a blank screening session for a given patient.
 *         Called by the frontend before audio upload or questionnaire submission.
 * @access Protected (JWT)
 */
exports.createSession = async (req, res) => {
  const { patientId } = req.body;

  const patient = await Patient.findById(patientId);
  if (!patient) {
    return res.status(404).json({ error: 'Patient not found' });
  }

  const session = await Session.create({
    patientId,
    doctorId: req.user._id,
    qualityPassed: false,
  });

  logger.info(`[Session] Created  session=${session._id}  patient=${patientId}`);

  return res.status(201).json({
    success: true,
    sessionId: session._id,
    session,
  });
};

/**
 * @route  PATCH /api/sessions/:sessionId
 * @desc   Store questionnaire scores, audio file path, and quality metrics
 *         onto an existing session document before calling /screen.
 *
 *         Accepted body fields (all optional, merged into session):
 *           questionnaire: { orientation, registration, attention, recall, language }
 *           audioFilePath: string
 *           qualityMetrics: { speechQualityScore, questionnaireQualityScore }
 *
 * @access Protected (JWT)
 */
exports.updateSessionData = async (req, res) => {
  const { sessionId } = req.params;
  const { questionnaire, audioFilePath, qualityMetrics } = req.body;

  const session = await Session.findById(sessionId);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  if (questionnaire) {
    session.questionnaire = {
      ...session.questionnaire?.toObject?.() ?? {},
      ...questionnaire,
    };
  }
  if (audioFilePath !== undefined) {
    session.audioFilePath = audioFilePath;
  }
  if (qualityMetrics) {
    session.qualityMetrics = {
      ...session.qualityMetrics?.toObject?.() ?? {},
      ...qualityMetrics,
    };
  }

  await session.save();
  logger.info(`[Session] Updated  session=${sessionId}`);

  return res.status(200).json({ success: true, session });
};

// ─────────────────────────────────────────────────────────────────────────────
// Patient History
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @route  GET /api/sessions/patient/:patientId
 * @desc   Return all sessions belonging to a specific patient, newest first.
 *         Only sessions that have completed the ML screening step (mlPrediction
 *         is non-null) are surfaced as "history" records.
 * @access Protected (JWT)
 */
exports.getSessionsByPatient = async (req, res) => {
  const { patientId } = req.params;

  // Validate the patientId is a real patient
  const patient = await Patient.findById(patientId).select('name age gender').lean();
  if (!patient) {
    return res.status(404).json({ error: 'Patient not found' });
  }

  const sessions = await Session.find({ patientId })
    .sort({ createdAt: -1 })
    .select(
      '_id patientId doctorId fusedScore riskClass mlPrediction qualityMetrics createdAt updatedAt'
    )
    .lean();

  // Only include sessions that have a completed screening result
  const completed = sessions.filter((s) => s.mlPrediction?.riskClass != null);

  logger.info(
    `[Session] Patient history  patient=${patientId}  total=${sessions.length}  completed=${completed.length}`
  );

  return res.status(200).json({
    success:    true,
    patient,
    sessions:   completed,
    totalCount: completed.length,
  });
};
