import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import logger from '../utils/logger';

export class AppError extends Error {
  public statusCode: number;
  public isOperational: boolean;
  public details?: any;

  constructor(message: string, statusCode: number = 500, details?: any) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.isOperational = true;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string = 'Validation Error', details?: any) {
    super(message, 400, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Unauthorized: Authentication required') {
    super(message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Forbidden: Insufficient permissions') {
    super(message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string = 'Resource not found') {
    super(message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message: string = 'Conflict: Resource already exists') {
    super(message, 409);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message: string = 'Too many requests. Please try again later.') {
    super(message, 429);
  }
}

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
): void {
  // If it's a ZodError that leaked past validation middleware
  if (err instanceof ZodError) {
    const formattedErrors = err.issues.map((e) => ({
      path: e.path.join('.'),
      message: e.message
    }));

    const primaryMessage = err.issues[0]?.message || 'Validation failed';
    res.status(400).json({
      success: false,
      message: primaryMessage,
      error: primaryMessage,
      details: formattedErrors
    });
    return;
  }

  // If it's a custom operational AppError
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, route: req.route?.path }, 'Operation failed');
    }

    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      error: err.message,
      ...(err.details ? { details: err.details } : {})
    });
    return;
  }

  if (err.message?.includes('BRANCH_TABLE_LIMIT_REACHED')) {
    const message = 'Table limit reached. Contact your Super Admin to request more tables from the provider.';
    res.status(409).json({ success: false, message, error: message });
    return;
  }

  if (err.message?.includes('BRANCH_STAFF_LIMIT_REACHED')) {
    const message = 'Staff limit reached. Contact your Super Admin to request more staff profiles from the provider.';
    res.status(409).json({ success: false, message, error: message });
    return;
  }

  const databaseCode = err.code || err.errorCode;
  if (['P1001', 'P1002', 'P1017', 'P2024'].includes(databaseCode)) {
    logger.error({ databaseCode, route: req.route?.path }, 'Database connection unavailable');
    const message = 'The database is temporarily unavailable. Please try again.';
    res.status(503).json({ success: false, message, error: message });
    return;
  }

  // Prisma unique constraint error
  if (err.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'Field';
    const msg = `A record with this ${target} already exists.`;
    res.status(409).json({
      success: false,
      message: msg,
      error: msg
    });
    return;
  }

  // Prisma record not found
  if (err.code === 'P2025') {
    const msg = 'Record not found.';
    res.status(404).json({
      success: false,
      message: msg,
      error: msg
    });
    return;
  }

  // Prisma invalid UUID / inconsistent column data error
  if (err.message && (err.message.includes('Error creating UUID') || err.message.includes('Inconsistent column data'))) {
    res.status(400).json({
      success: false,
      message: 'Invalid identifier format.',
      error: 'Invalid identifier format.'
    });
    return;
  }

  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    const tooLarge = err.type === 'entity.too.large';
    const message = tooLarge ? 'Request body is too large' : 'Invalid request body';
    res.status(tooLarge ? 413 : 400).json({ success: false, message, error: message });
    return;
  }

  // Fallback 500 internal server error
  logger.error({ err, route: req.route?.path, method: req.method }, 'Unhandled Exception');

  const errorMsg = 'Internal server error';
  res.status(500).json({
    success: false,
    message: errorMsg,
    error: errorMsg
  });
}
