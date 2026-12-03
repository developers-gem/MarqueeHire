// @ts-check
import { AppError } from '../lib/errors.js';
import { config } from '../config.js';
import { securityEvent } from '../services/security.js';
import { captureError } from '#shared/monitoring';

export const notFoundHandler = (req, res) => res.status(404).json({ error: { code: 'not_found', message: 'Not found' }, requestId: req.id });

/** Centralised error handler: normalises library errors, never leaks stack traces or internals in production. */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err?.name === 'MulterError') err = new AppError(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'upload_error', err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : 'Upload rejected');
  else if (err?.code === 11000) err = new AppError(409, 'duplicate', `That ${Object.keys(err.keyPattern || { value: 1 })[0]} is already in use`);
  else if (err?.name === 'ZodError') err = new AppError(422, 'validation_failed', 'Invalid request', err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  else if (err?.name === 'ValidationError' && err.errors) err = new AppError(422, 'validation_failed', 'Invalid data', Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })));
  else if (err?.name === 'CastError') err = new AppError(400, 'bad_request', 'Invalid identifier');
  else if (err?.type === 'entity.parse.failed') err = new AppError(400, 'bad_json', 'Malformed JSON body');
  else if (err?.type === 'entity.too.large') err = new AppError(413, 'too_large', 'Request body is too large');
  else if (err?.message === 'cors_blocked') { err = new AppError(403, 'cors', 'Origin not allowed'); securityEvent(req, 'cors.blocked', { summary: `CORS request from ${req.get('origin')} blocked` }); }
  const status = err instanceof AppError ? err.status : err.status || err.statusCode || 500;
  if (status >= 500) { req.log?.error({ err }, 'request failed'); captureError(err, { requestId: req.id, method: req.method, route: req.route?.path, user: req.user?.id }); }
  res.status(status).json({
    error: {
      code: err.code && typeof err.code === 'string' ? err.code : status >= 500 ? 'internal_error' : 'error',
      message: status >= 500 && config.isProd ? 'Something went wrong' : err.message,
      details: status < 500 ? err.details : undefined,
    },
    requestId: req.id,
  });
}
