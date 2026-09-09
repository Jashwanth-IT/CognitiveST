'use strict';

/**
 * @file seed.js
 * @description Database seeding script to create default Doctor user
 */

require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./src/models/User');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/cdss_db';

async function seedDatabase() {
  try {
    console.log(`Connecting to MongoDB at ${MONGO_URI}...`);
    await mongoose.connect(MONGO_URI);
    console.log('✅ Connected to MongoDB');

    const email = 'doctor@cdss.com';
    const plainPassword = 'password123';

    // Remove existing user with this email if present
    await User.deleteOne({ email });

    // Create default Doctor user (passwordHash is automatically hashed by User model pre-save hook)
    const doctor = await User.create({
      name: 'Dr. Alex Taylor',
      email,
      passwordHash: plainPassword,
      role: 'doctor',
    });

    console.log('✅ Seeding completed successfully!');
    console.log(`   Doctor Name: ${doctor.name}`);
    console.log(`   Email: ${doctor.email}`);
    console.log(`   Role: ${doctor.role}`);
    console.log(`   Password: ${plainPassword}`);
  } catch (error) {
    console.error('❌ Error seeding database:', error.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
    process.exit(0);
  }
}

seedDatabase();
