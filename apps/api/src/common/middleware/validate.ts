import type { NextFunction, Request, Response } from 'express';
import type { AnyZodObject, ZodTypeAny } from 'zod';
import { ValidationError } from '../errors/AppError';

type RequestPart = 'body' | 'query' | 'params';

interface ValidationSchema {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function validate(schemas: ValidationSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      for (const part of ['body', 'query', 'params'] as RequestPart[]) {
        const schema = schemas[part] as AnyZodObject | undefined;
        if (!schema) continue;
        const parsed = schema.parse(req[part]);
        if (part === 'query') {
          // Express 4 allows replacing the query object. This ensures only
          // validated, coerced values reach handlers.
          Object.defineProperty(req, 'query', { value: parsed, writable: true, configurable: true });
        } else {
          req[part] = parsed as never;
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function assertObjectId(value: string, label = 'identifier'): string {
  if (!/^[a-f0-9]{24}$/i.test(value)) throw new ValidationError(`The ${label} is invalid.`);
  return value;
}
