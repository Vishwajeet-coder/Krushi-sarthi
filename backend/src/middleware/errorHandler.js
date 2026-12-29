import { ApiError } from '../utils/ApiError.js';

export function notFoundHandler(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(error, req, res, next) {
  const parserStatus = ['entity.parse.failed', 'entity.too.large'].includes(error?.type) ? error.status : undefined;
  const statusCode = error instanceof ApiError ? error.statusCode : ([400, 413].includes(parserStatus) ? parserStatus : 500);
  const message = statusCode === 500 ? 'Internal server error'
    : parserStatus === 400 ? 'Malformed JSON request body'
      : parserStatus === 413 ? 'JSON request body is too large' : error.message;

  if (statusCode === 500) console.error('Unhandled request error');

  res.status(statusCode).json({
    success: false,
    statusCode,
    message,
  });
}
