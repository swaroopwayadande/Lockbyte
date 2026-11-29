'use strict';

const multer = require('multer');
const mongoose = require('mongoose');
const config = require('../config');
const logger = require('../config/logger');
const ApiError = require('../utils/ApiError');

function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.path}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, _next) {
  let status = 500;
  let message = 'An unexpected error occurred';
  let details;

  if (error instanceof ApiError) {
    status = error.statusCode;
    message = error.message;
    details = error.details;
  } else if (error instanceof multer.MulterError) {
    status = 400;
    message = error.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : `Upload error: ${error.code}`;
  } else if (error instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = 'Validation failed';
    details = Object.values(error.errors).map((e) => ({ path: e.path, message: e.message }));
  } else if (error && error.code === 11000) {
    status = 409;
    message = 'A record with these details already exists';
  } else if (error && (error.name === 'CastError' || error.name === 'BSONTypeError')) {
    status = 400;
    message = 'Invalid identifier';
  } else if (error && error.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON body';
  }

  if (status >= 500) logger.error('Unhandled request error', { method: req.method, path: req.path, reason: error.message });

  if (res.headersSent) return;
  res.status(status).json({
    success: false,
    error: message,
    ...(details && config.env !== 'production' ? { details } : {}),
  });
}

module.exports = { notFound, errorHandler };
