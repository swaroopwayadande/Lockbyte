'use strict';

const mongoose = require('mongoose');
const config = require('./index');
const logger = require('./logger');

async function connect() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  mongoose.set('strictQuery', true);
  const uri = config.isTest && config.mongo.testUri ? config.mongo.testUri : config.mongo.uri;
  await mongoose.connect(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 10000 });
  logger.info('MongoDB connected');
  return mongoose.connection;
}

async function disconnect() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

module.exports = { connect, disconnect };
