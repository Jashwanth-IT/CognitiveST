'use strict';

/**
 * @file session.controller.js
 * @description Orchestrator controller bridging Express backend with Python FastAPI AI Quality Service
 */

const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const Session = require('../models/Session');
const logger = require('../config/logger');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';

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
      headers: {
        ...form.getHeaders(),
      },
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
  res.status(200).json({
    success: true,
    sessionId: session._id,
    quality: {
      score: quality_score,
      passed,
      metrics,
      message,
    },
  });
};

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
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 10000,
      }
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
  res.status(200).json({
    success: true,
    sessionId: session._id,
    quality: {
      score: quality_score,
      passed,
      completeness_pct,
      message,
    },
  });
};
