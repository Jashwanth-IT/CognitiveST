'use strict';
const axios = require('axios');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://ai-service:8000';

exports.analyzeDrugInteractions = async (req, res) => {
  const { data } = await axios.post(`${AI_SERVICE_URL}/analyze/drug-interactions`, req.body);
  res.json(data);
};

exports.predictSepsis = async (req, res) => {
  const { data } = await axios.post(`${AI_SERVICE_URL}/predict/sepsis`, req.body);
  res.json(data);
};

exports.generateDiagnosisSuggestions = async (req, res) => {
  const { data } = await axios.post(`${AI_SERVICE_URL}/analyze/diagnose`, req.body);
  res.json(data);
};

exports.summarizePatient = async (req, res) => {
  const { data } = await axios.get(`${AI_SERVICE_URL}/summarize/${req.params.patientId}`);
  res.json(data);
};
