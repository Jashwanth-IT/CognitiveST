'use strict';

/**
 * @file patient.controller.js
 * @description Controllers for Patient Management (CRUD for Doctor's assigned patients)
 */

const Patient = require('../models/Patient');

/**
 * @route GET /api/patients
 * @desc Fetch all patients belonging to the logged-in doctor
 * @access Protected (Doctor / Admin)
 */
exports.getPatients = async (req, res) => {
  // If user is admin, allow optional filter or fetch all; otherwise filter by doctorId
  const filter = req.user.role === 'admin' ? {} : { doctorId: req.user._id };

  const patients = await Patient.find(filter)
    .populate('doctorId', 'name email role')
    .sort({ createdAt: -1 });

  res.status(200).json({
    count: patients.length,
    patients,
  });
};

/**
 * @route POST /api/patients
 * @desc Create a new patient profile linked to the logged-in doctor
 * @access Protected (Doctor / Admin)
 */
exports.createPatient = async (req, res) => {
  const { name, age, gender, medicalNotes } = req.body;

  const patient = await Patient.create({
    doctorId: req.user._id,
    name,
    age,
    gender,
    medicalNotes: medicalNotes || '',
  });

  res.status(201).json({
    message: 'Patient profile created successfully',
    patient,
  });
};

/**
 * @route GET /api/patients/:id
 * @desc Fetch specific patient details by ID
 * @access Protected (Doctor / Admin)
 */
exports.getPatient = async (req, res) => {
  const { id } = req.params;

  const patient = await Patient.findById(id).populate('doctorId', 'name email role');

  if (!patient) {
    return res.status(404).json({ error: 'Patient not found' });
  }

  // Ensure doctor only accesses their own patients (unless admin)
  if (req.user.role !== 'admin' && patient.doctorId._id.toString() !== req.user._id.toString()) {
    return res.status(403).json({ error: 'Access denied. Patient belongs to another clinician.' });
  }

  res.status(200).json({
    patient,
  });
};
