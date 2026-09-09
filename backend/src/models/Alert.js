'use strict';
const mongoose = require('mongoose');

const alertSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
    type: {
      type: String,
      enum: ['drug_interaction', 'critical_lab', 'vital_sign', 'dosage', 'allergy', 'ai_recommendation'],
      required: true,
    },
    severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], required: true },
    title: { type: String, required: true },
    description: String,
    recommendation: String,
    confidence: { type: Number, min: 0, max: 1 },
    source: { type: String, enum: ['rule_engine', 'ai_model', 'manual'], default: 'rule_engine' },
    status: { type: String, enum: ['active', 'acknowledged', 'resolved', 'dismissed'], default: 'active' },
    acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    acknowledgedAt: Date,
    resolvedAt: Date,
    metadata: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

alertSchema.index({ patientId: 1, severity: -1, createdAt: -1 });
alertSchema.index({ status: 1 });

module.exports = mongoose.model('Alert', alertSchema);
