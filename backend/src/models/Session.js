'use strict';

/**
 * @file Session.js
 * @description Mongoose model for CDSS Analysis Sessions
 */

const mongoose = require('mongoose');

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
