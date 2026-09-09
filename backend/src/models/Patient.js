'use strict';

/**
 * @file Patient.js
 * @description Mongoose model for Patient profiles associated with a primary Doctor
 */

const mongoose = require('mongoose');

const patientSchema = new mongoose.Schema(
  {
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Doctor reference (doctorId) is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Patient name is required'],
      trim: true,
    },
    age: {
      type: Number,
      required: [true, 'Patient age is required'],
      min: [0, 'Age must be at least 0'],
      max: [150, 'Age must be reasonable'],
    },
    gender: {
      type: String,
      required: [true, 'Patient gender is required'],
      enum: {
        values: ['male', 'female', 'other'],
        message: '{VALUE} is not a valid gender. Allowed: male, female, other',
      },
    },
    medicalNotes: {
      type: String,
      default: '',
      trim: true,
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

patientSchema.index({ doctorId: 1, name: 'text' });

module.exports = mongoose.model('Patient', patientSchema);
