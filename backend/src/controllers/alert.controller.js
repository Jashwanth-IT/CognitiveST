'use strict';
const Alert = require('../models/Alert');

exports.getAlerts = async (req, res) => {
  const { patientId, status, severity } = req.query;
  const filter = {};
  if (patientId) filter.patientId = patientId;
  if (status) filter.status = status;
  if (severity) filter.severity = severity;

  const alerts = await Alert.find(filter)
    .populate('patientId', 'mrn demographics.name')
    .populate('acknowledgedBy', 'name')
    .sort({ severity: -1, createdAt: -1 })
    .limit(100);
  res.json({ alerts });
};

exports.createAlert = async (req, res) => {
  const alert = await Alert.create(req.body);
  res.status(201).json({ alert });
};

exports.acknowledgeAlert = async (req, res) => {
  const alert = await Alert.findByIdAndUpdate(
    req.params.id,
    { status: 'acknowledged', acknowledgedBy: req.user._id, acknowledgedAt: new Date() },
    { new: true }
  );
  if (!alert) return res.status(404).json({ error: 'Alert not found' });
  res.json({ alert });
};
