'use strict';

/**
 * @file auth.middleware.js
 * @description JWT Authentication and Role-Based Authorization Middleware
 */

const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || 'cdss-super-secret-jwt-key-2026';

/**
 * Protect routes using JWT Bearer authentication.
 * Verifies token, extracts user ID, loads user from database, and attaches to req.user.
 */
exports.protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ error: 'Access denied. Authorization token required.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({ error: 'The user belonging to this token no longer exists.' });
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Authentication token has expired. Please log in again.' });
    }
    return res.status(401).json({ error: 'Invalid authentication token.' });
  }
};

/**
 * Restrict endpoint access to specific user roles (e.g. 'admin', 'doctor').
 * @param  {...string} roles - Permitted roles
 */
exports.restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Permission denied. Insufficient role privileges.' });
    }
    next();
  };
};
