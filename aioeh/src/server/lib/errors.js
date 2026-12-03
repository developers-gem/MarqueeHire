// @ts-check
export class AppError extends Error {
  /** @param {number} status @param {string} code @param {string} message @param {unknown} [details] */
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const notFound = (what = 'Resource') => new AppError(404, 'not_found', `${what} not found`);
export const badRequest = (message, details) => new AppError(400, 'bad_request', message, details);
export const unprocessable = (message, details) => new AppError(422, 'validation_failed', message, details);

/** Zod error -> field map for forms */
export function zodDetails(error) {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}
