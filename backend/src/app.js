'use strict';
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth.routes');
const patientRoutes = require('./routes/patient.routes');
const sessionRoutes = require('./routes/session.routes');
const alertRoutes = require('./routes/alert.routes');
const aiRoutes = require('./routes/ai.routes');
const { errorHandler } = require('./middleware/error.middleware');

const app = express();

// ── Security middleware
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN, credentials: true }));
app.use(compression());
app.use(morgan('combined'));

// ── Rate limiting
app.use('/api/', rateLimit({ windowMs: 15 * 60 * 1000, max: 200 }));

// ── Body parsing
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));

// ── Health check (no auth)
app.get('/api/health', (_req, res) =>
  res.json({ status: 'ok', service: 'cdss-backend', ts: new Date().toISOString() })
);

// ── Routes
app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/ai', aiRoutes);

// ── 404 fallthrough
app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));

// ── Global error handler
app.use(errorHandler);

module.exports = app;
