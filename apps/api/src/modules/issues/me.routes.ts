import { Router } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { authenticate } from '../../common/middleware/auth';
import { validate } from '../../common/middleware/validate';
import { myFollowing, myIssues } from './issue.controller';
import { myIssuesQuerySchema } from './issue.schemas';
import { z } from 'zod';

const followingQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const meRouter = Router();

meRouter.get('/issues', authenticate, validate({ query: myIssuesQuerySchema }), asyncHandler(myIssues));
meRouter.get('/following', authenticate, validate({ query: followingQuerySchema }), asyncHandler(myFollowing));
