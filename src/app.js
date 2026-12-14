const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');

const env = require('./config/env');
const logger = require('./config/logger');
const AppError = require('./common/errors/app-error');
const ERROR_CODES = require('./common/errors/error-codes');
const notFoundMiddleware = require('./common/middleware/not-found.middleware');
const errorMiddleware = require('./common/middleware/error.middleware');
const apiV1Router = require('./routes');

const app = express();

// Trust reverse proxy headers (Docker / Nginx / AWS ALB)
app.set('trust proxy', 1);

// Security HTTP headers
app.use(helmet());

// Strict CORS configuration
app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without an Origin header (curl, healthchecks, mobile apps)
      if (!origin) {
        return callback(null, true);
      }
      if (env.allowedOrigins.includes(origin.replace(/\/+$/, ''))) {
        return callback(null, true);
      }
      return callback(
        AppError.forbidden('CORS policy does not allow access from this origin', ERROR_CODES.FORBIDDEN)
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Signed HttpOnly cookie parser
app.use(cookieParser(env.COOKIE_SECRET));

// Body parsers with bounded payload size
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Attach request ID and log HTTP requests
app.use((req, res, next) => {
  req.id = crypto.randomUUID();
  const startedAt = Date.now();

  res.on('finish', () => {
    logger.http('HTTP request completed', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
      userId: req.user?.id,
    });
  });

  next();
});

// Global API rate limiting
const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests, please try again later',
    error: {
      code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
    },
  },
});

app.use('/api/v1', apiLimiter);

// OpenAPI / Swagger UI documentation
const openApiPath = path.resolve(__dirname, '../docs/openapi.yaml');
try {
  const swaggerDocument = YAML.load(openApiPath);
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
} catch (err) {
  logger.warn('Could not load OpenAPI specification for Swagger UI', {
    path: openApiPath,
    error: err.message,
  });
}

// Mount versioned API routes
app.use('/api/v1', apiV1Router);

// 404 and centralized error handling
app.use(notFoundMiddleware);
app.use(errorMiddleware);

module.exports = app;
