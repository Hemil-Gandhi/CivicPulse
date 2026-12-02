import type { NextFunction, Request, Response } from 'express';

const DANGEROUS_KEYS = new Set(['$where', '$ne', '$gt', '$gte', '$lt', '$lte', '$in', '$nin', '$or', '$and', '$nor', '$expr', '$regex', '$options', '__proto__', 'constructor', 'prototype']);

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 12) return undefined;
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, depth + 1));
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(key) || key.startsWith('$')) continue;
      output[key] = sanitizeValue(item, depth + 1);
    }
    return output;
  }
  return value;
}

/**
 * Defence-in-depth against NoSQL operator injection. Zod validation remains the
 * primary input contract; this middleware removes Mongo operators and prototype
 * pollution keys before any handler sees them.
 */
export function sanitizeRequest(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body) as Record<string, unknown>;
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeValue(req.params) as typeof req.params;
  }
  if (req.query && typeof req.query === 'object') {
    const sanitized = sanitizeValue(req.query) as Record<string, unknown>;
    Object.defineProperty(req, 'query', { value: sanitized, writable: true, configurable: true });
  }
  next();
}
