'use strict';

/**
 * @file User.js
 * @description Mongoose model for User (Doctor / Admin) authentication & RBAC
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'User name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'User email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
      select: false, // Exclude password hash by default from queries
    },
    role: {
      type: String,
      enum: {
        values: ['doctor', 'admin'],
        message: '{VALUE} is not a valid role. Allowed roles are "doctor" or "admin".',
      },
      default: 'doctor',
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Pre-save middleware to automatically hash passwordHash if modified.
 */
userSchema.pre('save', async function (next) {
  if (!this.isModified('passwordHash')) return next();
  const salt = await bcrypt.genSalt(12);
  this.passwordHash = await bcrypt.hash(this.passwordHash, salt);
  next();
});

/**
 * Instance method to compare candidate password with stored hash.
 * @param {string} candidatePassword - Plain text password from request
 * @returns {Promise<boolean>} True if matching
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

/**
 * Transform JSON response to strip sensitive fields.
 */
userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.passwordHash;
  delete obj.__v;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
