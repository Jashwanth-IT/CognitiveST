// MongoDB initialization script — runs on first container boot
// Creates the application database, user, and seed collections

db = db.getSiblingDB('cdss_db');

db.createUser({
  user: 'cdss_app',
  pwd: 'cdss_app_password',
  roles: [{ role: 'readWrite', db: 'cdss_db' }],
});

// Seed a default admin user (password should be changed immediately)
db.users.insertOne({
  name: 'System Administrator',
  email: 'admin@cdss.local',
  // bcrypt hash of "Admin@1234!" — change before production
  password: '$2b$12$K0lPr9NsFe6b5xZQ1wNXvuOdE6Vk3u.MVa6oCdBQQ1w2cK0.Sb.2i',
  role: 'admin',
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
});

// Create indexes for performance
db.patients.createIndex({ mrn: 1 }, { unique: true });
db.patients.createIndex({ 'demographics.name': 'text' });
db.alerts.createIndex({ patientId: 1, severity: -1, createdAt: -1 });
db.users.createIndex({ email: 1 }, { unique: true });

print('✅ CDSS database initialized successfully.');
