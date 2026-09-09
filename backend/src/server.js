'use strict';
require('dotenv').config();
require('express-async-errors');

const app = require('./app');
const { connectDB } = require('./config/database');
const logger = require('./config/logger');

const PORT = process.env.PORT || 5000;

async function startServer() {
  await connectDB();
  app.listen(PORT, () => {
    logger.info(`🚀 CDSS Backend running on port ${PORT} [${process.env.NODE_ENV}]`);
  });
}

startServer().catch((err) => {
  logger.error('Fatal startup error:', err);
  process.exit(1);
});
