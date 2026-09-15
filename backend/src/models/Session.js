'use strict';

/**
 * @file Session.js
 * @description Mongoose model for CDSS Analysis Sessions
 *
 * Extended in Module 3 to store:
 *   - questionnaire  : MMSE/MoCA cognitive sub-scale scores
 *   - audioFilePath  : server-side path to uploaded audio file
 *   - qualityMetrics : Stage 1 quality gate scores
 *   - mlPrediction   : Module 3 fusion inference result + SHAP explanations
 */

const mongoose = require('mongoose');

// ── SHAP contribution sub-document ─────────────────────────────────────────
const shapExplanationSchema = new mongoose.Schema(
  {
    feature: { type: String, required: true },
    impact:  { type: Number, required: true },
    clinical_interpretation: { type: String, default: '' },
  },
  { _id: false }
);

// ── ML Prediction result sub-document ──────────────────────────────────────
const mlPredictionSchema = new mongoose.Schema(
  {
    riskClass:       { type: String, default: null },   // "Normal" | "MCI Suspect" | "High Risk"
    fusedRiskScore:  { type: Number, default: null, min: 0, max: 1 },
    confidence:      { type: Number, default: null, min: 0, max: 1 },
    modalityBreakdown: {
      speechRisk:        { type: Number, default: null },
      questionnaireRisk: { type: Number, default: null },
    },
    weightsApplied: {
      speechWeight:        { type: Number, default: null },
      questionnaireWeight: { type: Number, default: null },
    },
    shapExplanations: { type: [shapExplanationSchema], default: [] },
    screenedAt: { type: Date, default: null },
  },
  { _id: false }
);

// ── Main Session schema ─────────────────────────────────────────────────────
const sessionSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'Patient reference (patientId) is required'],
      index: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Doctor reference (doctorId) is required'],
      index: true,
    },
    qualityPassed: {
      type: Boolean,
      default: false,
      required: true,
    },
    fusedScore: {
      type: Number,
      default: 0,
      min: [0, 'Fused score cannot be negative'],
      max: [100, 'Fused score cannot exceed 100'],
    },
    riskClass: {
      type: String,
      enum: {
        values: ['Low', 'Moderate', 'High', 'Critical'],
        message: '{VALUE} is not a valid risk class. Allowed: Low, Moderate, High, Critical',
      },
      default: 'Low',
      required: true,
    },

    // ── Module 3 additions ────────────────────────────────────────────────
    /** MMSE / MoCA cognitive sub-scale scores submitted by the clinician. */
    questionnaire: {
      orientation:   { type: Number, default: null, min: 0, max: 5 },
      registration:  { type: Number, default: null, min: 0, max: 3 },
      attention:     { type: Number, default: null, min: 0, max: 5 },
      recall:        { type: Number, default: null, min: 0, max: 3 },
      language:      { type: Number, default: null, min: 0, max: 9 },
    },

    /** Absolute server-side path to the session audio recording. */
    audioFilePath: {
      type: String,
      default: null,
      trim: true,
    },

    /** Quality gate scores produced by Stage 1 (stored for fusion weighting). */
    qualityMetrics: {
      speechQualityScore:        { type: Number, default: 0.0, min: 0, max: 1 },
      questionnaireQualityScore: { type: Number, default: 1.0, min: 0, max: 1 },
    },

    /** Full ML inference result from POST /predict/fuse. */
    mlPrediction: {
      type: mlPredictionSchema,
      default: null,
    },

    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

sessionSchema.index({ patientId: 1, doctorId: 1, createdAt: -1 });

module.exports = mongoose.model('Session', sessionSchema);

