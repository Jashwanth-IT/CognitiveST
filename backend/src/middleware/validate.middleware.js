'use strict';

/**
 * @file validate.middleware.js
 * @description Express middleware to catch and format express-validator errors
 */

const { validationResult } = require('express-validator');

/**
 * Validates request input against express-validator rules.
 * If validation errors exist, returns a 400 Bad Request with structured field details.
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Input validation failed',
      details: errors.array().map((err) => ({
        field: err.path || err.param,
        message: err.msg,
      })),
    });
  }
  next();
};

module.exports = validate;
