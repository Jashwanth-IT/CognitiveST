'use strict';

/**
 * @file session.test.js
 * @description Integration tests for Quality Gate Orchestration Routes (/api/sessions)
 */

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const axios = require('axios');
const path = require('path');
const fs = require('fs');

const app = require('../src/app');
const User = require('../src/models/User');
const Patient = require('../src/models/Patient');
const Session = require('../src/models/Session');

jest.mock('axios');

let mongoServer;
let doctorToken;
let doctorUser;
let testPatient;
let testSession;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
  await Patient.deleteMany({});
  await Session.deleteMany({});
  jest.clearAllMocks();

  // Create doctor user & JWT token
  const docRes = await request(app).post('/api/auth/register').send({
    name: 'Dr. Integration',
    email: 'integration@cdss.org',
    password: 'securepassword123',
    role: 'doctor',
  });
  doctorToken = docRes.body.token;
  doctorUser = docRes.body.user;

  // Create patient
  testPatient = await Patient.create({
    doctorId: doctorUser._id,
    name: 'Test Patient',
    age: 40,
    gender: 'male',
  });

  // Create session
  testSession = await Session.create({
    patientId: testPatient._id,
    doctorId: doctorUser._id,
    qualityPassed: false,
    fusedScore: 0,
    riskClass: 'Low',
  });
});

describe('Quality Gate Session Routes (/api/sessions)', () => {
  describe('POST /api/sessions/:sessionId/assess-audio', () => {
    it('should upload audio file, forward to FastAPI, update Session DB, and return unified response', async () => {
      // Mock FastAPI audio quality response
      axios.post.mockResolvedValueOnce({
        data: {
          quality_score: 0.85,
          passed: true,
          metrics: {
            snr_db: 22.4,
            silence_ratio: 0.15,
            clipping_ratio: 0.0,
          },
          message: 'Audio quality optimal for feature extraction.',
        },
      });

      // Create a dummy WAV file buffer
      const dummyBuffer = Buffer.from('RIFF....WAVEfmt ....data....');

      const res = await request(app)
        .post(`/api/sessions/${testSession._id}/assess-audio`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .attach('audio', dummyBuffer, 'sample.wav');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.sessionId).toBe(testSession._id.toString());
      expect(res.body.quality).toBeDefined();
      expect(res.body.quality.score).toBe(0.85);
      expect(res.body.quality.passed).toBe(true);
      expect(res.body.quality.metrics.snr_db).toBe(22.4);

      // Verify Session document updated in MongoDB
      const updatedSession = await Session.findById(testSession._id);
      expect(updatedSession.qualityPassed).toBe(true);
      expect(updatedSession.fusedScore).toBe(85);

      // Verify temporary files in uploads/ directory were cleaned up
      const uploadsDir = path.join(__dirname, '../uploads');
      if (fs.existsSync(uploadsDir)) {
        const files = fs.readdirSync(uploadsDir);
        expect(files.length).toBe(0);
      }
    });

    it('should return 404 if sessionId does not exist in DB', async () => {
      const fakeSessionId = new mongoose.Types.ObjectId();
      const dummyBuffer = Buffer.from('RIFF....WAVEfmt ....data....');

      const res = await request(app)
        .post(`/api/sessions/${fakeSessionId}/assess-audio`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .attach('audio', dummyBuffer, 'sample.wav');

      expect(res.status).toBe(404);
      expect(res.body.error).toMatch(/session not found/i);
    });

    it('should handle FastAPI service offline (503 Service Unavailable)', async () => {
      // Mock network connection failure
      const networkError = new Error('connect ECONNREFUSED 127.0.0.1:8000');
      networkError.code = 'ECONNREFUSED';
      axios.post.mockRejectedValueOnce(networkError);

      const dummyBuffer = Buffer.from('RIFF....WAVEfmt ....data....');

      const res = await request(app)
        .post(`/api/sessions/${testSession._id}/assess-audio`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .attach('audio', dummyBuffer, 'sample.wav');

      expect(res.status).toBe(503);
      expect(res.body.error).toMatch(/unavailable/i);
    });
  });

  describe('POST /api/sessions/:sessionId/assess-questionnaire', () => {
    it('should forward questionnaire payload to FastAPI, update Session DB, and return unified response', async () => {
      axios.post.mockResolvedValueOnce({
        data: {
          quality_score: 1.0,
          passed: true,
          completeness_pct: 100.0,
          message: 'Questionnaire complete.',
        },
      });

      const res = await request(app)
        .post(`/api/sessions/${testSession._id}/assess-questionnaire`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          answers: [5, 4, 3, 5, 2, 4, 5, 3, 4, 5],
          total_questions: 10,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.sessionId).toBe(testSession._id.toString());
      expect(res.body.quality.score).toBe(1.0);
      expect(res.body.quality.passed).toBe(true);
      expect(res.body.quality.completeness_pct).toBe(100.0);

      // Verify Session document updated in MongoDB
      const updatedSession = await Session.findById(testSession._id);
      expect(updatedSession.qualityPassed).toBe(true);
      expect(updatedSession.fusedScore).toBe(100);
    });
  });
});
