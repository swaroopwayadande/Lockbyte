'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const config = require('./config');
const routes = require('./routes');
const { issueCsrf, requireCsrf } = require('./middleware/csrf');
const { globalLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/error');
const logger = require('./config/logger');

const app = express();

if (config.isProduction) app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' },
  })
);

const allowedOrigins = new Set(config.allowedOrigins);
app.use(
  cors({
    origin(origin, callback) {
      // Non-browser clients (no Origin header) are allowed; browser requests
      // must match the strict allowlist.
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  })
);

app.use(express.json({ limit: '1mb', strict: true }));
app.use(express.urlencoded({ extended: false, limit: '256kb' }));
app.use(cookieParser());
app.use(issueCsrf);
app.use(globalLimiter);
app.use(requireCsrf);

app.use(config.apiPrefix, routes);
app.use(notFound);
app.use(errorHandler);

process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection', { reason: String(reason) }));

module.exports = app;
