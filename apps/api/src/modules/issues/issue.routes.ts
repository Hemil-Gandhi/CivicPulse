import { Router } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { authenticate, optionalAuth } from '../../common/middleware/auth';
import { validate } from '../../common/middleware/validate';
import {
  contentReportLimiter,
  observationLimiter,
  reportLimiter,
} from '../../common/middleware/rateLimit';
import {
  addObservation,
  appeal,
  challenge,
  createIssue,
  duplicates,
  follow,
  issueDetail,
  listIssues,
  mapIssues,
  nearbyIssues,
  reportContent,
  unfollow,
  updateIssue,
} from './issue.controller';
import {
  appealSchema,
  challengeResolutionSchema,
  createIssueSchema,
  duplicateQuerySchema,
  issueIdParamsSchema,
  listIssuesQuerySchema,
  mapQuerySchema,
  nearbyQuerySchema,
  observationSchema,
  reportContentSchema,
  updateIssueSchema,
} from './issue.schemas';

export const issueRouter = Router();

issueRouter.get('/', optionalAuth, validate({ query: listIssuesQuerySchema }), asyncHandler(listIssues));
issueRouter.get('/nearby', optionalAuth, validate({ query: nearbyQuerySchema }), asyncHandler(nearbyIssues));
issueRouter.get('/map', optionalAuth, validate({ query: mapQuerySchema }), asyncHandler(mapIssues));
issueRouter.get('/duplicates', authenticate, validate({ query: duplicateQuerySchema }), asyncHandler(duplicates));

issueRouter.post('/', authenticate, reportLimiter, validate({ body: createIssueSchema }), asyncHandler(createIssue));
issueRouter.get('/:id', optionalAuth, validate({ params: issueIdParamsSchema }), asyncHandler(issueDetail));
issueRouter.patch(
  '/:id',
  authenticate,
  validate({ params: issueIdParamsSchema, body: updateIssueSchema }),
  asyncHandler(updateIssue),
);
issueRouter.post('/:id/follow', authenticate, validate({ params: issueIdParamsSchema }), asyncHandler(follow));
issueRouter.delete('/:id/follow', authenticate, validate({ params: issueIdParamsSchema }), asyncHandler(unfollow));
issueRouter.post(
  '/:id/observations',
  authenticate,
  observationLimiter,
  validate({ params: issueIdParamsSchema, body: observationSchema }),
  asyncHandler(addObservation),
);
issueRouter.post(
  '/:id/challenge-resolution',
  authenticate,
  observationLimiter,
  validate({ params: issueIdParamsSchema, body: challengeResolutionSchema }),
  asyncHandler(challenge),
);
issueRouter.post(
  '/:id/report-content',
  authenticate,
  contentReportLimiter,
  validate({ params: issueIdParamsSchema, body: reportContentSchema }),
  asyncHandler(reportContent),
);
issueRouter.post(
  '/:id/appeal',
  authenticate,
  contentReportLimiter,
  validate({ params: issueIdParamsSchema, body: appealSchema }),
  asyncHandler(appeal),
);
