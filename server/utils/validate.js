'use strict';

const { ZodError } = require('zod');
const ApiError = require('./ApiError');

function parse(schema, data) {
  try {
    return schema.parse(data);
  } catch (error) {
    if (error instanceof ZodError) {
      const details = error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      throw ApiError.badRequest('Invalid input', details);
    }
    throw error;
  }
}

module.exports = { parse };
