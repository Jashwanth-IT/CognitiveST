'use strict';

/**
 * @file upload.middleware.js
 * @description Multer upload middleware for handling temporary audio file uploads (.wav, .mp3)
 */

const path = require('path');
const fs = require('fs');
const multer = require('multer');

// Ensure destination upload directory exists
const UPLOAD_DIR = path.join(__dirname, '../../uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Storage configuration with unique timestamps
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname).toLowerCase() || '.wav';
    cb(null, `audio-${uniqueSuffix}${ext}`);
  },
});

// File validation filter for audio files (.wav, .mp3)
const fileFilter = (_req, file, cb) => {
  const allowedExtensions = ['.wav', '.mp3'];
  const ext = path.extname(file.originalname).toLowerCase();
  
  const allowedMimeTypes = [
    'audio/wav',
    'audio/x-wav',
    'audio/wave',
    'audio/mpeg',
    'audio/mp3',
    'application/octet-stream', // Handles some browser audio recordings
  ];

  if (allowedExtensions.includes(ext) || allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new Error(
        `Invalid audio file type '${file.originalname}'. Only .wav and .mp3 files are allowed.`
      ),
      false
    );
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB maximum file size
  },
});

module.exports = upload;
