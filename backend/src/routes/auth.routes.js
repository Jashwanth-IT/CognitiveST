'use strict';

/**
 * @file auth.routes.js
 * @description Authentication routes (/api/auth)
 */

const express = require('express');
const { body } = require('express-validator');
const { register, login, getMe } = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth.middleware');
const validate = require('../middleware/validate.middleware');

const router = express.Router();

/**
 * @route POST /api/auth/register
 * @desc Register a new doctor/user
 */
router.post(
  '/register',
  [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('email').isEmail().withMessage('Please provide a valid email address').normalizeEmail(),
    body('password')
      .isLength({ min: 6 })
      .withMessage('Password must be at least 6 characters long'),
    body('role')
      .optional()
      .isIn(['doctor', 'admin'])
      .withMessage('Role must be either "doctor" or "admin"'),
  ],
  validate,
  register
);

/**
 * @route POST /api/auth/login
 * @desc Authenticate user & return JWT token
 */
router.post(
  '/login',
  [
    body('email').isEmail().withMessage('Please provide a valid email address').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  validate,
  login
);

/**
 * @route GET /api/auth/me
 * @desc Get current logged-in doctor profile
 */
router.get('/me', protect, getMe);

module.exports = router;
