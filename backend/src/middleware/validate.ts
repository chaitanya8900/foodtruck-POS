import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { ValidationError } from './errorHandler';

interface ValidationSchemas {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}

export function validate(schemas: ValidationSchemas) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (schemas.body) {
        req.body = await schemas.body.parseAsync(req.body);
      }
      if (schemas.query) {
        req.query = await schemas.query.parseAsync(req.query) as Request['query'];
      }
      if (schemas.params) {
        req.params = await schemas.params.parseAsync(req.params) as Request['params'];
      }
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const issues = error.issues.map((e) => ({
          field: e.path.join('.'),
          message: e.message
        }));
        const passwordIssue = issues.find(issue => /password$/i.test(issue.field));
        next(new ValidationError(passwordIssue?.message ?? 'Validation failed for requested data', issues));
      } else {
        next(error);
      }
    }
  };
}

export default validate;
