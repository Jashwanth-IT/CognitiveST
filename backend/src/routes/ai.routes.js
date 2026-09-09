'use strict';
const express = require('express');
const {
  analyzeDrugInteractions, predictSepsis, generateDiagnosisSuggestions, summarizePatient,
} = require('../controllers/ai.controller');
const { protect } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(protect);
router.post('/drug-interactions', analyzeDrugInteractions);
router.post('/predict/sepsis', predictSepsis);
router.post('/diagnose', generateDiagnosisSuggestions);
router.get('/summarize/:patientId', summarizePatient);

module.exports = router;
