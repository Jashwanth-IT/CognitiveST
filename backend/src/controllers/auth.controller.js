'use strict';

/**
 * @file auth.controller.js
 * @description Controllers for User Authentication (Registration & Login)
 */

const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || 'cdss-super-secret-jwt-key-2026';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

/**
 * Helper to generate JWT token for authenticated user.
 * @param {string} id - User ObjectId
 * @returns {string} Signed JWT token
 */
const signToken = (id) => {
  return jwt.sign({ id }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
};

/**
 * @route POST /api/auth/register
 * @desc Register a new Doctor or Admin user
 * @access Public
 */
exports.register = async (req, res) => {
  const { name, email, password, role } = req.body;

  // Check if user already exists
  const existingUser = await User.findOne({ email: email.toLowerCase() });
  if (existingUser) {
    return res.status(409).json({ error: 'A user with this email address already exists.' });
  }

  // Create new user (User model pre-save hook will hash passwordHash using bcrypt)
  const user = await User.create({
    name,
    email,
    passwordHash: password,
    role: role || 'doctor',
  });

  const token = signToken(user._id);

  res.status(201).json({
    message: 'User registered successfully',
    token,
    user: user.toJSON(),
  });
};

/**
 * @route POST /api/auth/login
 * @desc Authenticate User (Doctor/Admin) & Return JWT Token
 * @access Public
 */
exports.login = async (req, res) => {
  const { email, password } = req.body;

  // Fetch user including the hidden passwordHash field
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  // Compare candidate password with stored bcrypt hash
  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = signToken(user._id);

  res.status(200).json({
    message: 'Login successful',
    token,
    user: user.toJSON(),
  });
};

/**
 * @route GET /api/auth/me
 * @desc Fetch current authenticated doctor/admin details
 * @access Protected
 */
exports.getMe = async (req, res) => {
  res.status(200).json({
    user: req.user.toJSON(),
  });
};
