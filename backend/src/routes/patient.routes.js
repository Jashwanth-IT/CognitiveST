'use strict';

/**
 * @file patient.routes.js
 * @description Patient management routes (/api/patients)
 */

const express = require('express');
const { body, param } = require('express-validator');
const { getPatients, createPatient, getPatient } = require('../controllers/patient.controller');
const { protect } = require('../middleware/auth.middleware');
const validate = require('../middleware/validate.middleware');

const router = express.Router();

// Protect all patient routes with JWT authentication middleware
router.use(protect);

/**
 * @route GET /api/patients
 * @desc Fetch all patients belonging to the logged-in doctor
 */
router.get('/', getPatients);

/**
 * @route POST /api/patients
 * @desc Create a new patient profile
 */
router.post(
  '/',
  [
    body('name').trim().notEmpty().withMessage('Patient name is required'),
    body('age')
      .isInt({ min: 0, max: 150 })
      .withMessage('Age must be an integer between 0 and 150'),
    body('gender')
      .isIn(['male', 'female', 'other'])
      .withMessage('Gender must be "male", "female", or "other"'),
    body('medicalNotes').optional().isString().trim(),
  ],
  validate,
  createPatient
);

/**
 * @route GET /api/patients/:id
 * @desc Fetch a specific patient by ID
 */
router.get(
  '/:id',
  [param('id').isMongoId().withMessage('Invalid patient ID format')],
  validate,
  getPatient
);

module.exports = router;
