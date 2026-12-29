import { Request, Response, NextFunction } from 'express';
import { env } from '../config';
import { HttpStatus } from '../enums';
import { AppError, REQUEST_ERRORS } from '../errors';
import { fail } from '../shared/api-response';
import { logger } from '../shared/logger';

export const errorHandlerMiddleware = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (err instanceof AppError) {
    if (!err.isOperational) {
      logUnexpectedError(err);
    }

    res.status(err.statusCode).json(fail(err.message, err.details));
    return;
  }

  const refusal = getRequestRefusal(err);

  if (refusal) {
    res.status(refusal.status).json(fail(refusal.message));
    return;
  }

  logUnexpectedError(err);

  const message = env.isProduction ? 'Internal server error' : getErrorMessage(err);
  res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(fail(message));
};

/**
 * Recognises errors raised by Express or its body parsers because the request
 * itself is unreadable. Their own message, stack and body can quote what the
 * client sent (JSON.parse does), so only the status is taken from them.
 */
function getRequestRefusal(err: unknown): { status: number; message: string } | null {
  if (!(err instanceof Error)) {
    return null;
  }

  const { status, expose } = err as Error & { status?: unknown; expose?: unknown };

  // The router marks an undecodable path parameter this way, without `expose`.
  if (err instanceof URIError && status === HttpStatus.BAD_REQUEST) {
    return { status, message: REQUEST_ERRORS.MALFORMED_URL };
  }

  // `expose` is how http-errors says a client error; a bare 4xx status may
  // come from anywhere, for example a failed call to another service.
  if (expose !== true || typeof status !== 'number' || status < 400 || status >= 500) {
    return null;
  }

  return { status, message: getRefusalMessage(status) };
}

function getRefusalMessage(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return REQUEST_ERRORS.MALFORMED_BODY;
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return REQUEST_ERRORS.BODY_TOO_LARGE;
    case HttpStatus.UNSUPPORTED_MEDIA_TYPE:
      return REQUEST_ERRORS.UNSUPPORTED_BODY_ENCODING;
    default:
      return REQUEST_ERRORS.UNPROCESSABLE_REQUEST;
  }
}

/**
 * Logs chosen fields only. The logger serialises every enumerable property, and
 * errors carry request data there: a failed query keeps its parameters.
 */
function logUnexpectedError(err: unknown): void {
  if (!(err instanceof Error)) {
    logger.error('Unhandled error', { error: { name: typeof err } });
    return;
  }

  const { code } = err as Error & { code?: unknown };

  logger.error('Unhandled error', {
    error: { name: err.name, message: err.message, stack: err.stack, code },
  });
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }

  return 'Internal server error';
}
