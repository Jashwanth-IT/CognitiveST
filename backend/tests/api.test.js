'use strict';

/**
 * @file api.test.js
 * @description Unit and Integration tests for Authentication & Patient Management Endpoints
 */

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const User = require('../src/models/User');
const Patient = require('../src/models/Patient');
const Session = require('../src/models/Session');

let mongoServer;
let doctorToken;
let doctorUser;
let adminToken;
let adminUser;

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
});

describe('1. Mongoose Models Schema Verification', () => {
  it('should create a User model with hashed password and role doctor', async () => {
    const user = await User.create({
      name: 'Dr. Gregory House',
      email: 'house@diagnostics.org',
      passwordHash: 'secret123',
      role: 'doctor',
    });

    expect(user._id).toBeDefined();
    expect(user.name).toBe('Dr. Gregory House');
    expect(user.role).toBe('doctor');
    // Verify password was hashed
    expect(user.passwordHash).not.toBe('secret123');
    expect(await user.comparePassword('secret123')).toBe(true);

    const json = user.toJSON();
    expect(json.passwordHash).toBeUndefined();
  });

  it('should create a Patient model linked to doctorId', async () => {
    const doctor = await User.create({
      name: 'Dr. Allison Cameron',
      email: 'cameron@diagnostics.org',
      passwordHash: 'pass123',
      role: 'doctor',
    });

    const patient = await Patient.create({
      doctorId: doctor._id,
      name: 'John Doe',
      age: 45,
      gender: 'male',
      medicalNotes: 'Complaining of chest discomfort.',
    });

    expect(patient._id).toBeDefined();
    expect(patient.doctorId.toString()).toBe(doctor._id.toString());
    expect(patient.name).toBe('John Doe');
    expect(patient.age).toBe(45);
    expect(patient.gender).toBe('male');
    expect(patient.medicalNotes).toBe('Complaining of chest discomfort.');
    expect(patient.createdAt).toBeDefined();
  });

  it('should create a Session model linked to patientId and doctorId', async () => {
    const doctor = await User.create({
      name: 'Dr. Eric Foreman',
      email: 'foreman@diagnostics.org',
      passwordHash: 'pass123',
      role: 'doctor',
    });

    const patient = await Patient.create({
      doctorId: doctor._id,
      name: 'Jane Smith',
      age: 32,
      gender: 'female',
    });

    const session = await Session.create({
      patientId: patient._id,
      doctorId: doctor._id,
      qualityPassed: true,
      fusedScore: 88.5,
      riskClass: 'High',
    });

    expect(session._id).toBeDefined();
    expect(session.patientId.toString()).toBe(patient._id.toString());
    expect(session.doctorId.toString()).toBe(doctor._id.toString());
    expect(session.qualityPassed).toBe(true);
    expect(session.fusedScore).toBe(88.5);
    expect(session.riskClass).toBe('High');
  });
});

describe('2. Auth Routes (/api/auth)', () => {
  it('POST /api/auth/register - should register a new doctor', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Dr. James Wilson',
        email: 'wilson@oncology.org',
        password: 'securepassword123',
        role: 'doctor',
      });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user).toBeDefined();
    expect(res.body.user.name).toBe('Dr. James Wilson');
    expect(res.body.user.email).toBe('wilson@oncology.org');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('POST /api/auth/register - should reject invalid input (e.g. short password)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Dr. Short',
        email: 'short@test.org',
        password: '123',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Input validation failed');
    expect(res.body.details).toBeDefined();
  });

  it('POST /api/auth/register - should reject duplicate email', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Dr. Existing',
      email: 'dup@test.org',
      password: 'password123',
    });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Dr. Duplicate',
      email: 'dup@test.org',
      password: 'password123',
    });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/i);
  });

  it('POST /api/auth/login - should authenticate user and return JWT', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Dr. Lisa Cuddy',
      email: 'cuddy@hospital.org',
      password: 'adminpassword',
      role: 'admin',
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'cuddy@hospital.org',
      password: 'adminpassword',
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe('cuddy@hospital.org');
  });

  it('POST /api/auth/login - should reject incorrect password', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Dr. Robert Chase',
      email: 'chase@surgery.org',
      password: 'correctpassword',
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'chase@surgery.org',
      password: 'wrongpassword',
    });

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/invalid email or password/i);
  });
});

describe('3. Patient Routes (/api/patients)', () => {
  beforeEach(async () => {
    // Setup doctor user & token
    const doctorRes = await request(app).post('/api/auth/register').send({
      name: 'Dr. Primary',
      email: 'primary@test.org',
      password: 'doctorpassword',
      role: 'doctor',
    });
    doctorToken = doctorRes.body.token;
    doctorUser = doctorRes.body.user;

    // Setup another doctor
    const otherDoctorRes = await request(app).post('/api/auth/register').send({
      name: 'Dr. Other',
      email: 'other@test.org',
      password: 'doctorpassword',
      role: 'doctor',
    });
    const otherToken = otherDoctorRes.body.token;

    // Create patient for other doctor
    await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        name: 'Other Patient',
        age: 60,
        gender: 'male',
      });
  });

  it('POST /api/patients - should create a new patient linked to logged-in doctor', async () => {
    const res = await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        name: 'Alice Cooper',
        age: 50,
        gender: 'female',
        medicalNotes: 'History of hypertension.',
      });

    expect(res.status).toBe(201);
    expect(res.body.patient).toBeDefined();
    expect(res.body.patient.name).toBe('Alice Cooper');
    expect(res.body.patient.age).toBe(50);
    expect(res.body.patient.gender).toBe('female');
    expect(res.body.patient.doctorId).toBe(doctorUser._id);
  });

  it('GET /api/patients - should fetch only patients belonging to logged-in doctor', async () => {
    // Create 2 patients for doctor
    await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ name: 'Patient One', age: 30, gender: 'male' });

    await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ name: 'Patient Two', age: 40, gender: 'female' });

    const res = await request(app)
      .get('/api/patients')
      .set('Authorization', `Bearer ${doctorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
    expect(res.body.patients.length).toBe(2);
    expect(res.body.patients.every((p) => p.doctorId._id === doctorUser._id)).toBe(true);
  });

  it('GET /api/patients/:id - should fetch specific patient details', async () => {
    const createRes = await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ name: 'Patient Single', age: 28, gender: 'other', medicalNotes: 'No allergies.' });

    const patientId = createRes.body.patient._id;

    const res = await request(app)
      .get(`/api/patients/${patientId}`)
      .set('Authorization', `Bearer ${doctorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.patient).toBeDefined();
    expect(res.body.patient._id).toBe(patientId);
    expect(res.body.patient.name).toBe('Patient Single');
  });

  it('GET /api/patients/:id - should return 400 for invalid mongo ID', async () => {
    const res = await request(app)
      .get('/api/patients/invalid-id-123')
      .set('Authorization', `Bearer ${doctorToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Input validation failed');
  });

  it('GET /api/patients - should return 401 if request is unauthenticated', async () => {
    const res = await request(app).get('/api/patients');
    expect(res.status).toBe(401);
  });
});
