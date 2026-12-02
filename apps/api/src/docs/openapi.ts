import { env } from '../config/env';

const errorResponse = {
  description: 'Error response',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ApiError' },
    },
  },
};

const success = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ApiSuccess' },
    },
  },
});

const idParam = {
  name: 'id',
  in: 'path' as const,
  required: true,
  schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
};

const pageParams = [
  { name: 'page', in: 'query' as const, schema: { type: 'integer', minimum: 1, default: 1 } },
  { name: 'pageSize', in: 'query' as const, schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 } },
];

export function buildOpenApiDocument() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'CivicPulse API',
      version: '1.0.0',
      description:
        'Civic issue reporting, community verification and municipal operations API. Demo deployments use synthetic data and demonstration service targets; they are not official municipal SLAs.',
      contact: { name: 'CivicPulse', url: env.API_PUBLIC_URL },
      license: { name: 'Proprietary - pilot deployment' },
    },
    servers: [{ url: '/api/v1', description: 'Versioned API' }],
    tags: [
      { name: 'Auth' },
      { name: 'Public discovery' },
      { name: 'Citizen issues' },
      { name: 'Media' },
      { name: 'Operations' },
      { name: 'Notifications' },
      { name: 'Analytics' },
      { name: 'Admin' },
      { name: 'Health' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
      schemas: {
        ApiSuccess: {
          type: 'object',
          required: ['success', 'data', 'meta'],
          properties: {
            success: { type: 'boolean', const: true },
            data: {},
            meta: {
              type: 'object',
              required: ['requestId'],
              properties: { requestId: { type: 'string' } },
              additionalProperties: true,
            },
          },
        },
        ApiError: {
          type: 'object',
          required: ['success', 'error', 'meta'],
          properties: {
            success: { type: 'boolean', const: false },
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      field: { type: 'string' },
                      message: { type: 'string' },
                      code: { type: 'string' },
                    },
                  },
                },
              },
            },
            meta: {
              type: 'object',
              properties: { requestId: { type: 'string' } },
              additionalProperties: true,
            },
          },
        },
        GeoPoint: {
          type: 'object',
          required: ['type', 'coordinates'],
          properties: {
            type: { type: 'string', const: 'Point' },
            coordinates: {
              type: 'array',
              minItems: 2,
              maxItems: 2,
              items: { type: 'number' },
            },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/health': {
        get: {
          tags: ['Health'],
          summary: 'Liveness probe',
          security: [],
          responses: {
            200: {
              description: 'Service is alive',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: { type: 'string' },
                      uptimeSeconds: { type: 'number' },
                      version: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/health/ready': {
        get: {
          tags: ['Health'],
          summary: 'Readiness probe (database, cache, storage)',
          security: [],
          responses: { 200: { description: 'Ready' }, 503: { description: 'Not ready' } },
        },
      },
      '/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Create a citizen account',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['displayName', 'email', 'password', 'cityId'],
                  properties: {
                    displayName: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                    password: { type: 'string', minLength: 12 },
                    phone: { type: 'string' },
                    cityId: { type: 'string' },
                    preferredLanguage: { type: 'string', enum: ['en', 'gu', 'hi'] },
                  },
                },
              },
            },
          },
          responses: { 201: success('Account created'), 400: errorResponse, 409: errorResponse },
        },
      },
      '/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Sign in',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['email', 'password'],
                  properties: {
                    email: { type: 'string', format: 'email' },
                    password: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { 200: success('Signed in'), 401: errorResponse, 429: errorResponse },
        },
      },
      '/auth/refresh': {
        post: {
          tags: ['Auth'],
          summary: 'Rotate the refresh token and issue a new access token',
          security: [],
          parameters: [{ name: 'X-CSRF-Token', in: 'header', required: true, schema: { type: 'string' } }],
          responses: { 200: success('New session'), 401: errorResponse, 403: errorResponse },
        },
      },
      '/auth/me': {
        get: { tags: ['Auth'], summary: 'Current profile', responses: { 200: success('Profile'), 401: errorResponse } },
        patch: { tags: ['Auth'], summary: 'Update profile', responses: { 200: success('Updated profile'), 400: errorResponse } },
      },
      '/issues': {
        get: {
          tags: ['Public discovery'],
          summary: 'Search public issues',
          security: [],
          parameters: [
            ...pageParams,
            { name: 'categoryId', in: 'query', schema: { type: 'string' } },
            { name: 'wardId', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'lat', in: 'query', schema: { type: 'number' } },
            { name: 'lng', in: 'query', schema: { type: 'number' } },
            { name: 'radius', in: 'query', schema: { type: 'number' } },
            { name: 'sort', in: 'query', schema: { type: 'string', enum: ['recent', 'oldest', 'confirmations', 'nearest'] } },
            { name: 'cursor', in: 'query', schema: { type: 'string' } },
          ],
          responses: { 200: success('Paginated public issues'), 400: errorResponse },
        },
        post: {
          tags: ['Citizen issues'],
          summary: 'Submit an issue report (idempotent)',
          parameters: [
            {
              name: 'Idempotency-Key',
              in: 'header',
              required: true,
              schema: { type: 'string', minLength: 8, maxLength: 128 },
            },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['categoryId', 'description', 'location', 'consentVersion'],
                  properties: {
                    categoryId: { type: 'string' },
                    title: { type: 'string', maxLength: 160 },
                    description: { type: 'string', maxLength: 5000 },
                    location: {
                      type: 'object',
                      required: ['coordinates', 'source'],
                      properties: {
                        coordinates: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } },
                        source: { type: 'string', enum: ['gps', 'map_pin', 'manual'] },
                      },
                    },
                    mediaIds: { type: 'array', items: { type: 'string' }, maxItems: 6 },
                    landmark: { type: 'string' },
                    consentVersion: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { 201: success('Issue submitted'), 400: errorResponse, 409: errorResponse, 429: errorResponse },
        },
      },
      '/issues/{id}': {
        get: {
          tags: ['Public discovery'],
          summary: 'Public issue detail',
          security: [],
          parameters: [idParam],
          responses: { 200: success('Issue detail'), 404: errorResponse },
        },
        patch: {
          tags: ['Citizen issues'],
          summary: 'Edit an eligible report (version check)',
          parameters: [idParam],
          responses: { 200: success('Updated issue'), 409: errorResponse },
        },
      },
      '/issues/nearby': {
        get: {
          tags: ['Public discovery'],
          summary: 'Nearby issues',
          security: [],
          parameters: [
            { name: 'lat', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'lng', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'radius', in: 'query', schema: { type: 'number', default: 1000 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          ],
          responses: { 200: success('Nearby issues'), 400: errorResponse },
        },
      },
      '/issues/map': {
        get: {
          tags: ['Public discovery'],
          summary: 'Bounded-viewport map query',
          security: [],
          parameters: [
            { name: 'bbox', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'categoryId', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', maximum: 500 } },
          ],
          responses: { 200: success('GeoJSON FeatureCollection'), 400: errorResponse },
        },
      },
      '/issues/{id}/observations': {
        post: {
          tags: ['Citizen issues'],
          summary: 'Add an observation, confirmation or resolution verification',
          parameters: [idParam],
          responses: { 201: success('Issue detail'), 400: errorResponse, 409: errorResponse },
        },
      },
      '/issues/{id}/challenge-resolution': {
        post: {
          tags: ['Citizen issues'],
          summary: 'Challenge a resolution (reopens the case)',
          parameters: [idParam],
          responses: { 200: success('Issue detail'), 400: errorResponse },
        },
      },
      '/issues/{id}/follow': {
        post: { tags: ['Citizen issues'], summary: 'Follow issue', parameters: [idParam], responses: { 200: success('Follow state') } },
        delete: { tags: ['Citizen issues'], summary: 'Unfollow issue', parameters: [idParam], responses: { 200: success('Follow state') } },
      },
      '/me/issues': {
        get: {
          tags: ['Citizen issues'],
          summary: 'My reports',
          parameters: pageParams,
          responses: { 200: success('My issues'), 401: errorResponse },
        },
      },
      '/media/upload': {
        post: {
          tags: ['Media'],
          summary: 'Upload a photo or short video (multipart)',
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: {
                    file: { type: 'string', format: 'binary' },
                    stage: { type: 'string', enum: ['report', 'observation', 'completion'] },
                    caption: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { 201: success('Media metadata'), 400: errorResponse, 429: errorResponse },
        },
      },
      '/media/{id}/public': {
        get: {
          tags: ['Media'],
          summary: 'Serve a sanitised public image derivative',
          security: [],
          parameters: [idParam, { name: 'variant', in: 'query', schema: { type: 'string', enum: ['public', 'thumbnail'] } }],
          responses: { 200: { description: 'WebP image' }, 404: errorResponse },
        },
      },
      '/media/{id}/access': {
        get: {
          tags: ['Media'],
          summary: 'Get authorised signed access to originals',
          parameters: [idParam],
          responses: { 200: success('Signed URLs'), 403: errorResponse },
        },
      },
      '/operations/issues': {
        get: {
          tags: ['Operations'],
          summary: 'Scoped operations queue',
          parameters: [
            ...pageParams,
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'departmentId', in: 'query', schema: { type: 'string' } },
            { name: 'wardId', in: 'query', schema: { type: 'string' } },
            { name: 'priority', in: 'query', schema: { type: 'string' } },
            { name: 'overdue', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
            { name: 'unassigned', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'sort', in: 'query', schema: { type: 'string', enum: ['oldest', 'newest', 'priority', 'sla', 'updated'] } },
          ],
          responses: { 200: success('Queue'), 403: errorResponse },
        },
      },
      '/operations/issues/{id}': {
        get: { tags: ['Operations'], summary: 'Staff issue detail', parameters: [idParam], responses: { 200: success('Issue detail') } },
      },
      '/operations/issues/{id}/assign': {
        post: {
          tags: ['Operations'],
          summary: 'Assign department, team and assignee',
          parameters: [idParam],
          responses: { 200: success('Issue detail'), 403: errorResponse },
        },
      },
      '/operations/issues/{id}/status': {
        patch: {
          tags: ['Operations'],
          summary: 'Apply a workflow transition with reason/evidence/version checks',
          parameters: [idParam],
          responses: { 200: success('Issue detail'), 400: errorResponse, 409: errorResponse },
        },
      },
      '/operations/issues/{id}/notes': {
        post: { tags: ['Operations'], summary: 'Add a public update or internal note', parameters: [idParam], responses: { 201: success('Issue detail') } },
      },
      '/operations/issues/{id}/evidence': {
        post: { tags: ['Operations'], summary: 'Attach completion evidence', parameters: [idParam], responses: { 201: success('Issue detail') } },
      },
      '/operations/issues/{id}/escalate': {
        post: { tags: ['Operations'], summary: 'Escalate to a supervisor or city admin', parameters: [idParam], responses: { 200: success('Issue detail') } },
      },
      '/operations/my-assignments': {
        get: {
          tags: ['Operations'],
          summary: 'Field worker assignments',
          parameters: [...pageParams, { name: 'status', in: 'query', schema: { type: 'string' } }],
          responses: { 200: success('Assignments') },
        },
      },
      '/operations/assignments/{id}/accept': {
        post: { tags: ['Operations'], summary: 'Accept an assignment', parameters: [idParam], responses: { 200: success('Accepted') } },
      },
      '/operations/assignments/{id}/decline': {
        post: { tags: ['Operations'], summary: 'Decline an assignment with a reason', parameters: [idParam], responses: { 200: success('Declined') } },
      },
      '/notifications': {
        get: {
          tags: ['Notifications'],
          summary: 'My notifications',
          parameters: [...pageParams, { name: 'unreadOnly', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } }],
          responses: { 200: success('Notifications') },
        },
      },
      '/notifications/unread-count': {
        get: { tags: ['Notifications'], summary: 'Unread count', responses: { 200: success('Unread count') } },
      },
      '/analytics/overview': {
        get: {
          tags: ['Analytics'],
          summary: 'Scoped KPI overview',
          parameters: [
            { name: 'periodDays', in: 'query', schema: { type: 'integer', default: 30 } },
            { name: 'departmentId', in: 'query', schema: { type: 'string' } },
            { name: 'wardId', in: 'query', schema: { type: 'string' } },
          ],
          responses: { 200: success('Analytics overview'), 403: errorResponse },
        },
      },
      '/analytics/by-category': { get: { tags: ['Analytics'], summary: 'Category breakdown', responses: { 200: success('Breakdown') } } },
      '/analytics/by-ward': { get: { tags: ['Analytics'], summary: 'Ward comparison', responses: { 200: success('Breakdown') } } },
      '/analytics/sla': { get: { tags: ['Analytics'], summary: 'SLA performance by priority', responses: { 200: success('SLA performance') } } },
      '/analytics/hotspots': { get: { tags: ['Analytics'], summary: 'Privacy-generalised hotspots', responses: { 200: success('Hotspots') } } },
      '/analytics/repeat-issues': { get: { tags: ['Analytics'], summary: 'Repeat issue groups', responses: { 200: success('Repeat issues') } } },
      '/analytics/trends': { get: { tags: ['Analytics'], summary: 'Daily time series', responses: { 200: success('Trends') } } },
      '/admin/overview': {
        get: { tags: ['Admin'], summary: 'Administrator overview', responses: { 200: success('Overview'), 403: errorResponse } },
      },
      '/admin/cities': {
        get: { tags: ['Admin'], summary: 'List cities', responses: { 200: success('Cities') } },
        post: { tags: ['Admin'], summary: 'Create a city (platform admin)', responses: { 201: success('City created') } },
      },
      '/admin/wards': {
        get: { tags: ['Admin'], summary: 'List wards', responses: { 200: success('Wards') } },
        post: { tags: ['Admin'], summary: 'Create a ward', responses: { 201: success('Ward created') } },
      },
      '/admin/departments': {
        get: { tags: ['Admin'], summary: 'List departments', responses: { 200: success('Departments') } },
        post: { tags: ['Admin'], summary: 'Create a department', responses: { 201: success('Department created') } },
      },
      '/admin/categories': {
        get: { tags: ['Admin'], summary: 'List categories', responses: { 200: success('Categories') } },
        post: { tags: ['Admin'], summary: 'Create a category', responses: { 201: success('Category created') } },
      },
      '/admin/teams': {
        get: { tags: ['Admin'], summary: 'List teams', responses: { 200: success('Teams') } },
        post: { tags: ['Admin'], summary: 'Create a team', responses: { 201: success('Team created') } },
      },
      '/admin/sla-policies': {
        get: { tags: ['Admin'], summary: 'List SLA policies', responses: { 200: success('Policies') } },
        post: { tags: ['Admin'], summary: 'Create an SLA policy', responses: { 201: success('Policy created') } },
      },
      '/admin/staff': {
        get: {
          tags: ['Admin'],
          summary: 'List staff',
          parameters: [...pageParams, { name: 'role', in: 'query', schema: { type: 'string' } }],
          responses: { 200: success('Staff') },
        },
      },
      '/admin/staff/invite': {
        post: { tags: ['Admin'], summary: 'Invite staff member (password setup link)', responses: { 201: success('Invitation created') } },
      },
      '/admin/feature-flags': {
        get: { tags: ['Admin'], summary: 'List feature flags', responses: { 200: success('Flags') } },
        put: { tags: ['Admin'], summary: 'Create or update a feature flag', responses: { 200: success('Flag saved') } },
      },
      '/admin/integrations': {
        get: { tags: ['Admin'], summary: 'List integration records', responses: { 200: success('Integrations') } },
        post: { tags: ['Admin'], summary: 'Register an integration (approval required before activation)', responses: { 201: success('Integration created') } },
      },
      '/admin/audit-logs': {
        get: {
          tags: ['Admin'],
          summary: 'Search audit logs',
          parameters: [...pageParams, { name: 'action', in: 'query', schema: { type: 'string' } }, { name: 'resourceType', in: 'query', schema: { type: 'string' } }],
          responses: { 200: success('Audit logs') },
        },
      },
      '/admin/moderation': {
        get: {
          tags: ['Admin'],
          summary: 'Moderation queue',
          parameters: [...pageParams, { name: 'status', in: 'query', schema: { type: 'string' } }],
          responses: { 200: success('Moderation cases') },
        },
      },
      '/admin/moderation/{id}': {
        patch: { tags: ['Admin'], summary: 'Apply a moderation action', parameters: [idParam], responses: { 200: success('Moderation case') } },
      },
      '/cities': {
        get: { tags: ['Public discovery'], summary: 'Public cities', security: [], responses: { 200: success('Cities') } },
      },
      '/cities/{slug}': {
        get: {
          tags: ['Public discovery'],
          summary: 'Public city configuration',
          security: [],
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: success('City configuration'), 404: errorResponse },
        },
      },
      '/cities/{slug}/summary': {
        get: {
          tags: ['Public discovery'],
          summary: 'Public city statistics with suppression rules',
          security: [],
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: success('City summary') },
        },
      },
      '/categories': {
        get: { tags: ['Public discovery'], summary: 'Active categories', security: [], responses: { 200: success('Categories') } },
      },
      '/wards': {
        get: { tags: ['Public discovery'], summary: 'Active wards with privacy-suppressed counts', security: [], responses: { 200: success('Wards') } },
      },
      '/wards/{id}/summary': {
        get: {
          tags: ['Public discovery'],
          summary: 'Public ward statistics',
          security: [],
          parameters: [idParam],
          responses: { 200: success('Ward summary') },
        },
      },
    },
  };
}
