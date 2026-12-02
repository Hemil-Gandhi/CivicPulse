# CivicPulse --- Product & Engineering Build Specification

> **Document:** `BUILD.md`\
> **Version:** 1.0\
> **Product:** CivicPulse\
> **Initial pilot:** Vadodara, Gujarat, India\
> **Product type:** Citizen-facing civic issue reporting, community
> verification and civic intelligence platform\
> **Primary goal:** Help residents discover, report, track and verify
> public-infrastructure issues while giving authorised civic teams
> actionable operational insights.

------------------------------------------------------------------------

## 1. Product vision

CivicPulse is a civic intelligence platform that connects residents,
communities, field workers and authorised municipal teams around
public-space problems.

A resident should be able to open the app, see issues around them,
report a new issue with a photograph and location, follow its progress,
and verify whether the work was actually completed. Multiple reports
about the same physical issue should be intelligently grouped instead of
creating unnecessary duplicate workload. City-level dashboards should
reveal recurring hotspots, response times, overdue work and repeat
failures.

### 1.1 Product principles

1.  **Evidence first:** Reports should include location, time and
    optional media evidence. Resolution claims should also include
    evidence.
2.  **Transparent status:** Citizens should understand what happened to
    a report and when.
3.  **Community participation:** Nearby residents can confirm, add
    context or dispute a resolution.
4.  **Privacy by design:** Do not expose reporter phone numbers, exact
    home locations or private profile data publicly.
5.  **Accessible by default:** Mobile-first, low-bandwidth friendly,
    keyboard accessible and multilingual.
6.  **Human accountability:** AI may assist classification and
    prioritisation but must not make final enforcement, blame or public
    accusations.
7.  **Interoperable:** Municipal integrations must use documented,
    authorised APIs and agreements. Never imply an official partnership
    without one.
8.  **Measurable impact:** Track time to acknowledgement, time to
    resolution, reopen rate and repeat-issue rate---not just number of
    complaints.

### 1.2 Important market positioning

India already has civic grievance products, including the Swachhata
platform. CivicPulse must not be marketed as the first app that lets
people photograph and geo-tag a civic complaint. Its differentiation is
the combination of:

-   cross-category civic issue mapping;
-   duplicate and recurrence intelligence;
-   community confirmation and resolution challenges;
-   public, privacy-safe service-performance analytics;
-   neighbourhood-level issue trends;
-   evidence-backed issue lifecycle;
-   a configurable workflow and integration layer for multiple local
    bodies.

Before launch, perform a competitor and user study in the target city.
Treat the differentiators above as product hypotheses to validate, not
proof that no competitor offers similar functionality.

------------------------------------------------------------------------

## 2. Goals, non-goals and success measures

### 2.1 Initial goals

-   Let a citizen report a public civic issue in under 90 seconds.
-   Make nearby open issues discoverable on a map and in a list.
-   Reduce duplicate reports through proximity and image-assisted
    suggestions.
-   Provide a traceable status timeline.
-   Require evidence when an issue is marked resolved.
-   Allow citizens to confirm or challenge a resolution.
-   Give authorised operators a queue, assignment and SLA dashboard.
-   Produce neighbourhood-level trend and hotspot analytics.
-   Support English and Gujarati initially, with Hindi-ready
    localisation.
-   Work as a responsive web app/PWA before investing in native apps.

### 2.2 Non-goals for the first release

-   Replacing official municipal complaint systems.
-   Claiming that a complaint has been submitted to a government body
    unless a verified integration confirms it.
-   Automatically issuing fines, identifying alleged offenders or
    assigning blame.
-   Publicly displaying personal contact information.
-   Emergency dispatch, police reporting or medical response.
-   Predicting individual behaviour or profiling residents.
-   Building a complex microservices platform before product-market
    validation.

### 2.3 North-star and operational metrics

  -----------------------------------------------------------------------
  Metric                              Definition
  ----------------------------------- -----------------------------------
  Verified resolution rate            Issues resolved with evidence and
                                      citizen confirmation, divided by
                                      issues marked resolved

  Median time to first action         Median time from report creation to
                                      first authorised status/action

  Median time to resolution           Median time from report creation to
                                      resolution

  Reopen rate                         Resolved issues reopened after
                                      citizen challenge

  Duplicate reduction                 Suggested duplicate reports merged
                                      or linked instead of creating
                                      separate active cases

  Repeat-issue rate                   Locations/categories with a new
                                      issue after a previous resolution

  Citizen participation               Monthly active citizens who report,
                                      confirm, comment or follow an issue

  SLA breach rate                     Cases past configured SLA divided
                                      by cases with an applicable SLA
  -----------------------------------------------------------------------

Do not use raw complaint volume as the only success metric. A rise in
reports can mean better participation, worsening infrastructure or both.

------------------------------------------------------------------------

## 3. Users, roles and permissions

Implement role-based access control (RBAC) on the server. Hiding a
button in the frontend is not authorisation.

### 3.1 Citizen

-   Register, sign in and manage profile.
-   Browse public issues and neighbourhood map.
-   Create, edit eligible drafts and submit reports.
-   Upload photos or short videos.
-   Add location manually or through browser geolocation.
-   Follow, comment on and receive updates about issues.
-   Confirm or challenge resolution.
-   Report abusive content or incorrect information.
-   Export or request deletion of personal account data where
    applicable.

### 3.2 Community contributor

A citizen with additional trust signals, not a government official.

-   Confirm that an issue exists.
-   Add a recent observation or evidence.
-   Confirm or dispute a resolution.
-   Flag duplicate or misleading reports.
-   Earn non-monetary contribution badges only after abuse controls are
    in place.

Do not let community contributors change official workflow status.

### 3.3 Field worker

-   View only assigned cases and permitted location/category data.
-   Accept or decline an assignment with a reason.
-   Update progress.
-   Upload work-in-progress and completion evidence.
-   Add internal notes visible only to authorised staff.
-   Record materials/work details where configured.

### 3.4 Department operator

-   View department queue.
-   Validate reports and classify them.
-   Assign cases to teams.
-   Change workflow status according to permissions.
-   Set priority with a recorded reason.
-   Request additional information.
-   Review citizen challenges.
-   View department analytics.

### 3.5 Supervisor

-   View department and ward performance.
-   Reassign cases and escalate overdue work.
-   Review disputed closures.
-   Configure team assignments and category SLAs where authorised.
-   Audit status changes and evidence.

### 3.6 City administrator

-   Manage wards, zones, departments and categories.
-   Invite and deactivate staff.
-   Configure workflow and SLA policies.
-   View city-wide reports.
-   Configure integrations and feature flags.
-   Access audit logs and security events.

### 3.7 Platform administrator

-   Manage tenants/cities and platform-level configuration.
-   Manage system health, billing/quotas if introduced, and support
    access.
-   Cannot silently alter citizen evidence or erase audit history.

### 3.8 Permission model

Use permissions such as:

-   `issue:create`
-   `issue:read:public`
-   `issue:read:assigned`
-   `issue:read:department`
-   `issue:classify`
-   `issue:assign`
-   `issue:update_status`
-   `issue:resolve`
-   `issue:reopen`
-   `issue:moderate`
-   `analytics:read:ward`
-   `analytics:read:city`
-   `settings:manage`
-   `users:manage`
-   `audit:read`

Every protected API must check the authenticated user, tenant/city
scope, role and object-level access.

------------------------------------------------------------------------

## 4. Core product modules

## Module 1 --- Authentication, onboarding and profiles

### Features

-   Email/password registration for development.
-   Phone OTP provider adapter for production; do not hardcode or
    simulate OTP in production.
-   Optional Google sign-in later.
-   Access token and rotating refresh-token flow.
-   Logout from current/all sessions.
-   Profile: display name, preferred language, optional locality and
    notification preferences.
-   Account verification and suspicious-login controls.
-   Consent and privacy notice version tracking.
-   Guest browsing of public issues; account required to submit or
    interact.

### Screens

-   Welcome / choose language.
-   Sign up / sign in.
-   OTP verification.
-   Forgot password.
-   Profile and preferences.
-   Active sessions and account deletion request.

### Acceptance criteria

-   A user cannot access protected routes without a valid session.
-   Refresh tokens are stored securely, hashed server-side and rotated.
-   Login attempts are rate-limited.
-   Public profile responses never include password hashes, OTPs,
    refresh tokens or private phone/email fields.

------------------------------------------------------------------------

## Module 2 --- Citizen home and neighbourhood discovery

### Features

-   Nearby issue feed with list and map views.
-   Filters: category, status, distance, date, severity and ward.
-   Search by locality, landmark or issue reference.
-   "Near me" location permission with manual location fallback.
-   Issue cards with category, short description, status, distance band,
    report date and confirmation count.
-   Recently updated and unresolved nearby sections.
-   Map/list toggle and accessible list alternative.
-   Saved/followed issues.

### Map behaviour

-   Cluster pins at low zoom levels.
-   Fetch map data by bounding box and filters; never download every
    city issue.
-   Use GeoJSON Point coordinates in `[longitude, latitude]` order.
-   Do not show a reporter's exact private location. Public coordinates
    should be snapped or generalised when the report could expose a home
    or vulnerable person.
-   Provide a "report incorrect map pin" action.

### Acceptance criteria

-   Map and list show the same filtered issue set.
-   Map requests are paginated or bounded by map viewport.
-   A user can use the application without granting location permission.

------------------------------------------------------------------------

## Module 3 --- Civic issue reporting

### Supported initial categories

Configure categories in the database, not as hardcoded frontend-only
values.

1.  Roads and potholes.
2.  Streetlights and public lighting.
3.  Garbage and sanitation.
4.  Drainage and sewage.
5.  Water leakage and public water supply.
6.  Footpaths and pedestrian access.
7.  Public property damage.
8.  Traffic signage and public-road obstructions.
9.  Parks and public spaces.
10. Other / needs review.

Category availability can vary by city and department.

### Report flow

1.  Tap **Report an issue**.
2.  Select a category or choose "Help me identify it".
3.  Capture or upload evidence.
4.  Add a short description; voice-to-text can be added later.
5.  Pin location using GPS, map selection or manual address.
6.  Review nearby possible duplicates.
7.  Confirm privacy and submission details.
8.  Submit and receive a unique reference ID.
9.  Show the initial status and expected next step.

### Required fields

-   `categoryId`
-   `description`
-   `location.coordinates`
-   `location.source` (`gps`, `map_pin`, `manual`)
-   `media[]` (at least one image recommended; configurable per
    category)
-   `consentVersion`
-   `clientSubmittedAt` (informational only; server time is
    authoritative)

### Optional fields

-   Landmark.
-   Cross street.
-   Accessibility impact.
-   Whether the issue is recurring.
-   Voice note.
-   Anonymous public display preference.

### Validation

-   Enforce upload type and size on the server.
-   Strip image EXIF metadata before public display, including embedded
    GPS.
-   Validate coordinates and city boundary.
-   Detect likely personal data in public descriptions and warn or
    redact where appropriate.
-   Reject empty, abusive, spam or irrelevant submissions through
    moderation workflow.
-   Do not let clients choose their own priority score.

### Acceptance criteria

-   A report is not considered submitted until the backend has persisted
    it.
-   Failed uploads can be retried safely.
-   Duplicate submission caused by a retry does not create multiple
    issues (idempotency key).
-   The user receives a reference ID and can see the report in My
    Reports.

------------------------------------------------------------------------

## Module 4 --- Media evidence and secure storage

### Features

-   Image upload with preview and compression.
-   Optional short video support after image workflow is stable.
-   Upload progress and retry.
-   Private original media storage.
-   Separate sanitised public derivatives.
-   Malware scanning where supported.
-   Signed URLs for private evidence.
-   Media moderation status: `pending`, `approved`, `rejected`,
    `restricted`.
-   Evidence metadata: uploader, timestamp, issue ID, checksum and
    visibility.

### Storage design

Use an object storage provider such as AWS S3, Cloudflare R2 or an
equivalent S3-compatible service. Store object keys in MongoDB, not raw
file bytes.

Development may use MinIO. Do not make a production bucket public. Use
short-lived signed URLs and server-side access checks.

------------------------------------------------------------------------

## Module 5 --- AI issue classification and assistance

AI is an assistive feature. Users and authorised staff must be able to
correct it.

### Capabilities

-   Suggest issue category from image and description.
-   Generate a concise, neutral report title.
-   Extract visible contextual clues without claiming certainty.
-   Detect low-quality or irrelevant uploads.
-   Translate descriptions between supported languages.
-   Suggest missing details to the reporter.
-   Estimate duplicate similarity using text, location and image
    embeddings.
-   Recommend a priority band for human review.

### Suggested architecture

-   Python + FastAPI AI service.
-   A replaceable model provider interface.
-   Vision model for image understanding.
-   Text embedding model for semantic similarity.
-   Optional vector search (MongoDB Atlas Vector Search or a separate
    vector store).
-   Queue-based asynchronous processing.

### AI result schema

``` json
{
  "suggestedCategory": "roads_potholes",
  "confidence": 0.84,
  "suggestedTitle": "Pothole near the bus stop",
  "possibleSafetyImpact": "moderate",
  "needsHumanReview": true,
  "explanation": "The image appears to show damaged road surface.",
  "modelVersion": "configured-model-version"
}
```

The values above are illustrative only.

### Guardrails

-   Never claim the AI has verified a fact that it has only inferred
    from an image.
-   Never infer a person's identity, caste, religion, health, income or
    other sensitive trait.
-   Never identify or accuse a person or organisation from an image.
-   Do not auto-publish high-impact allegations.
-   Store model name/version, confidence, input references and human
    corrections.
-   Provide a manual category and description path if the AI service is
    unavailable.
-   Do not send personal data to an external model provider without
    appropriate notice, lawful basis, data minimisation and vendor
    review.

------------------------------------------------------------------------

## Module 6 --- Duplicate detection and issue clustering

This is a core CivicPulse differentiator.

### Workflow

1.  On report draft, search open issues in a configurable radius (for
    example 100--250 metres).
2.  Compare category, time, text similarity and image similarity.
3.  Return possible matches with distance and status.
4.  Ask the citizen: "Is this the same issue?"
5.  If confirmed, add the new observation/evidence to the existing issue
    or create a linked report according to policy.
6.  If not the same, allow a separate report.
7.  Let authorised operators merge mistaken duplicates with a full audit
    record.

### Important design rule

Do not automatically merge solely because two reports are close
together. Two separate potholes can exist on the same road. Use a
confidence threshold and user/operator confirmation.

### Data concepts

-   `duplicateCandidates`
-   `relatedIssueIds`
-   `mergeHistory`
-   `observations`
-   `duplicateDecision`
-   `duplicateDecisionBy`
-   `duplicateDecisionAt`

------------------------------------------------------------------------

## Module 7 --- Issue lifecycle and transparent timeline

### Suggested statuses

-   `submitted`
-   `under_review`
-   `acknowledged`
-   `assigned`
-   `in_progress`
-   `awaiting_information`
-   `resolved_pending_verification`
-   `resolved_verified`
-   `reopened`
-   `rejected`
-   `closed`

Keep `rejected` distinct from `closed`. Every rejection must include a
public-safe reason and an appeal/review route where configured.

### Workflow

``` text
Submitted
   |
Under review
   |--------------------> Rejected (reason + review path)
   |
Acknowledged
   |
Assigned
   |
In progress
   |
Resolved pending verification
   |--------------------> Citizen challenges -> Reopened
   |
Citizen confirmation or configured verification policy
   |
Resolved verified
```

If citizens do not respond within the configured verification window,
the system may move the issue to `closed_unverified` only if the city
policy allows it. Never label it citizen-verified.

### Timeline events

Each transition records:

-   Previous status.
-   New status.
-   Actor ID and role.
-   Timestamp from server.
-   Public note.
-   Internal note (private).
-   Evidence references.
-   Reason code.
-   Source (`citizen`, `operator`, `field_worker`, `system`,
    `integration`).

Timeline events should be append-only. Corrections should be new events,
not edits to historical records.

------------------------------------------------------------------------

## Module 8 --- Community confirmation and verification

### Features

-   "I see this issue too" confirmation.
-   Add a fresh observation/photo.
-   "This is still not fixed" challenge.
-   "The issue appears fixed" confirmation.
-   Optional structured questions based on category.
-   Rate limits and abuse detection.
-   Verified/unverified labels based on evidence and policy.

### Verification policy

A configurable policy may require: - completion evidence from assigned
staff; - a citizen confirmation; or - review by an authorised supervisor
when no citizen responds.

Avoid a simple majority vote for high-impact cases. Community signals
are supporting evidence, not proof of official work completion.

### Anti-abuse

-   One confirmation per account per issue in a defined time window.
-   Rate limits by account/device/IP, respecting privacy.
-   Detect coordinated suspicious activity.
-   Allow moderation and appeals.
-   Do not publicly expose a contributor's exact location or phone
    number.

------------------------------------------------------------------------

## Module 9 --- Department and field operations portal

### Department queue

-   Filter by ward, category, priority, status, SLA and date.
-   Sort by oldest, highest priority and SLA breach.
-   Bulk assignment only with confirmation and audit trail.
-   Case detail with map, evidence and history.
-   Internal notes separate from public updates.
-   Reopen and escalation workflows.

### Field worker workspace

-   Assigned task list.
-   Navigation link to issue location.
-   Accept/decline with reason.
-   Start work / pause / complete.
-   Upload before/after evidence.
-   Add completion note.
-   Work offline draft support as a later enhancement.

### Assignment logic

Start with transparent rule-based assignment: - category-to-department
mapping; - ward/zone ownership; - active team workload; - manual
supervisor override.

Do not claim automated assignment is optimal until measured.

------------------------------------------------------------------------

## Module 10 --- SLA, escalation and accountability

### Configuration

SLA rules must be configurable per city, category, severity and working
calendar.

Fields: - `targetAcknowledgementMinutes` - `targetResolutionMinutes` -
`workingCalendarId` - `pauseConditions` - `escalationLevels` -
`effectiveFrom` - `effectiveTo` - `policyVersion`

Do not invent official municipal SLAs. Use pilot defaults labelled as
CivicPulse demonstration targets until a participating authority
approves actual service targets.

### Escalation

-   Reminder before deadline.
-   Mark overdue after deadline.
-   Notify responsible operator.
-   Escalate to supervisor after configurable delay.
-   Record every escalation.
-   Show overdue counts on dashboards.
-   Exclude approved pause periods only when the policy permits.

### Public transparency

Show safe aggregate statistics, not private employee performance details
or unverified accusations. Clearly explain the denominator, time period
and data coverage behind every metric.

------------------------------------------------------------------------

## Module 11 --- Notifications and subscriptions

### Channels

-   In-app notifications (MVP).
-   Email (optional).
-   Push notifications through a supported web push provider.
-   SMS/WhatsApp only through approved providers and consented
    templates.

### Notification events

-   Report received.
-   Report needs more information.
-   Report acknowledged.
-   Assignment/status change.
-   Work started.
-   Resolution evidence uploaded.
-   Verification requested.
-   Issue reopened.
-   Issue resolved.
-   Followed neighbourhood update.
-   SLA escalation (staff only).

### Preferences

Users can select channels, categories and neighbourhoods. Provide
unsubscribe and notification controls. Avoid sending every nearby update
to every user.

------------------------------------------------------------------------

## Module 12 --- Civic map and hotspot intelligence

### Map layers

-   Open issues.
-   In-progress issues.
-   Resolved issues (toggle).
-   Issue density/heatmap.
-   Category filters.
-   Ward boundaries (only from licensed/authorised data).
-   Repeat-issue locations.
-   Public facilities layer (optional, data-source dependent).

### Analytics

-   Issue count by category and ward.
-   Median acknowledgement/resolution time.
-   SLA compliance.
-   Repeat issue rate.
-   Reopen rate.
-   Seasonal/time-of-day patterns.
-   Hotspot clusters.
-   Before/after trend at the same location.

### Rules

-   Aggregate data at suitable geographic levels.
-   Suppress low-count groups where re-identification is possible.
-   Do not show exact report coordinates where they could expose private
    residences or vulnerable people.
-   Include data freshness and coverage notes.
-   Do not imply that a hotspot map proves negligence or causation.

------------------------------------------------------------------------

## Module 13 --- Admin configuration and moderation

### City configuration

-   City/tenant profile.
-   Wards and zones.
-   Departments.
-   Categories and subcategories.
-   SLA policies.
-   Workflow rules.
-   Language strings.
-   Map defaults and privacy radius.
-   Notification templates.
-   Feature flags.
-   Integration configuration.

### Moderation queue

-   Spam and duplicate flags.
-   Personal information exposure.
-   Abusive or defamatory content.
-   Irrelevant images.
-   Dangerous misinformation.
-   Appeals and moderator notes.

Moderators should have reason codes and audit trails. Provide a clear
appeal path for users whose reports are rejected or hidden.

------------------------------------------------------------------------

## Module 14 --- Public transparency portal

A public web page should work without login and show:

-   City-level summary.
-   Ward-level aggregate issue trends.
-   Resolution and overdue statistics.
-   Recent public issues.
-   Methodology and definitions.
-   Last data update.
-   Known data limitations.
-   How to report an issue.

Do not publish private reporter details, internal notes, personal staff
contact details or unredacted evidence.

------------------------------------------------------------------------

## Module 15 --- Integrations and open data

Build adapters, not hard dependencies.

Potential integrations: - Municipal grievance platforms (only with
formal approval and documented API access). - Official ward/zone
boundary data. - Weather data for contextual analytics. - Map/geocoding
providers. - Email/SMS/push providers. - Object storage. - Identity/OTP
providers.

### Integration requirements

-   API key/secret stored in secret manager.
-   Webhook signature verification.
-   Idempotency keys.
-   Retry with exponential backoff.
-   Dead-letter queue.
-   Integration health dashboard.
-   Correlation IDs.
-   Audit log of every external sync.
-   Explicit mapping between CivicPulse and external case IDs.
-   Clear sync status: `not_connected`, `pending`, `synced`, `failed`,
    `needs_review`.

Never scrape private government systems, bypass access controls or claim
a successful government submission if no authorised API response
confirms it.

------------------------------------------------------------------------

## 5. Recommended technology stack

Choose a stack that is achievable by a small student team and can grow
without premature complexity.

  --------------------------------------------------------------------------
  Layer                   Recommended choice         Purpose
  ----------------------- -------------------------- -----------------------
  Citizen web app         Angular 20, standalone     Responsive PWA
                          components, TypeScript     

  Admin/operations portal Angular 20 feature areas   Department and admin
                                                     workflows

  UI                      Angular Material or a      Accessible UI
                          consistent custom design   components
                          system                     

  Styling                 SCSS + design tokens       Responsive visual
                                                     system

  Maps                    MapLibre GL JS             Interactive map

  Map data                OpenStreetMap-compatible   Basemap, subject to
                          provider                   provider policy

  Backend                 Node.js LTS + Express +    REST API
                          TypeScript                 

  Validation              Zod                        Request and environment
                                                     validation

  Database                MongoDB Atlas or local     Core records and
                          MongoDB                    GeoJSON

  Cache/queue             Redis + BullMQ             Background jobs and
                                                     rate-limit support

  AI service              Python + FastAPI           Classification and
                                                     similarity

  File storage            S3-compatible storage /    Evidence media
                          Cloudflare R2              

  Realtime                Socket.IO or Server-Sent   Live status updates
                          Events                     

  API docs                OpenAPI / Swagger          API documentation

  Testing                 Vitest/Jest, Supertest,    Unit, API and
                          Playwright                 end-to-end tests

  Containers              Docker + Docker Compose    Local reproducible
                                                     setup

  CI/CD                   GitHub Actions             Lint, test, build and
                                                     deploy

  Monitoring              Sentry + structured logs + Errors and operations
                          metrics                    
  --------------------------------------------------------------------------

### Architecture recommendation

Start with a **modular monolith backend** and a separate optional AI
service. Do not begin with many microservices. A modular monolith is
easier to build, test, deploy and debug. Split a module into a service
only when load, team ownership or operational needs justify it.

### High-level architecture

``` text
Citizen PWA                 Operations/Admin Portal
     |                                  |
     +--------------- HTTPS ------------+
                        |
                 API Gateway / Nginx
                        |
              Node.js + Express API
      +-----------------+-------------------+
      |                 |                   |
  Auth & Users      Issues & Workflow   Admin & Analytics
      |                 |                   |
      +-----------------+-------------------+
                        |
              MongoDB + Redis/BullMQ
                        |
           Background Worker Processes
             |          |          |
          Media       Alerts      AI jobs
             |          |          |
        Object Store  Providers  FastAPI AI
                        |
               External Integrations
          (only authorised and configured)
```

------------------------------------------------------------------------

## 6. Repository and folder structure

Use a monorepo initially.

``` text
civicpulse/
├── apps/
│   ├── web/                         # Angular citizen + operations app
│   │   ├── src/app/
│   │   │   ├── core/                # Auth, guards, interceptors, config
│   │   │   ├── shared/              # Reusable components and pipes
│   │   │   ├── layouts/             # Public, citizen, admin layouts
│   │   │   ├── features/
│   │   │   │   ├── auth/
│   │   │   │   ├── home/
│   │   │   │   ├── map/
│   │   │   │   ├── issues/
│   │   │   │   ├── report/
│   │   │   │   ├── my-reports/
│   │   │   │   ├── community/
│   │   │   │   ├── notifications/
│   │   │   │   ├── department/
│   │   │   │   ├── field-work/
│   │   │   │   ├── analytics/
│   │   │   │   ├── moderation/
│   │   │   │   └── settings/
│   │   │   └── app.routes.ts
│   │   └── ...
│   └── api/                         # Node.js Express TypeScript API
│       └── src/
│           ├── config/
│           ├── common/
│           │   ├── errors/
│           │   ├── middleware/
│           │   ├── validators/
│           │   └── utils/
│           ├── modules/
│           │   ├── auth/
│           │   ├── users/
│           │   ├── cities/
│           │   ├── wards/
│           │   ├── departments/
│           │   ├── categories/
│           │   ├── issues/
│           │   ├── media/
│           │   ├── observations/
│           │   ├── duplicates/
│           │   ├── assignments/
│           │   ├── verification/
│           │   ├── sla/
│           │   ├── notifications/
│           │   ├── analytics/
│           │   ├── moderation/
│           │   ├── integrations/
│           │   └── audit/
│           ├── jobs/
│           ├── routes/
│           ├── app.ts
│           └── server.ts
├── services/
│   └── ai-service/                  # Python FastAPI (phase 2)
│       ├── app/
│       │   ├── routers/
│       │   ├── services/
│       │   ├── schemas/
│       │   └── main.py
│       ├── tests/
│       └── requirements.txt
├── packages/
│   ├── contracts/                   # Shared API schemas/types if desired
│   └── config/                      # Shared lint/format config
├── infra/
│   ├── docker/
│   ├── nginx/
│   └── scripts/
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── database/
│   ├── security/
│   └── decisions/
├── .github/workflows/
├── docker-compose.yml
├── .env.example
├── .gitignore
├── README.md
└── BUILD.md
```

Keep feature modules independent. Each backend module should generally
contain `model`, `schema`, `service`, `controller`, `routes` and tests.
Avoid putting all logic in one controller.

------------------------------------------------------------------------

## 7. Database design (MongoDB)

Use MongoDB with indexes and validation. Store timestamps in UTC. Store
GeoJSON points in longitude/latitude order.

### 7.1 `users`

``` json
{
  "_id": "ObjectId",
  "displayName": "Sample Citizen",
  "email": "citizen@example.test",
  "phone": null,
  "passwordHash": "hashed-value",
  "roles": ["citizen"],
  "cityId": "ObjectId",
  "preferredLanguage": "en",
  "notificationPreferences": {
    "inApp": true,
    "email": false,
    "push": false
  },
  "isVerified": false,
  "isActive": true,
  "createdAt": "Date",
  "updatedAt": "Date"
}
```

Unique indexes on normalised email and verified phone where present. Do
not store plaintext passwords or OTPs.

### 7.2 `cities`

Fields: `name`, `slug`, `state`, `country`, `timezone`,
`defaultLanguage`, `supportedLanguages`, `boundary` (optional GeoJSON
Polygon/MultiPolygon), `settings`, `isActive`.

### 7.3 `wards`

Fields: `cityId`, `name`, `code`, `boundary`, `departmentIds`,
`isActive`.

Create a 2dsphere index on boundary if using geospatial queries. Verify
geospatial query behaviour with the chosen geometry and MongoDB version.

### 7.4 `departments`

Fields: `cityId`, `name`, `code`, `categoryIds`, `wardIds`,
`contactConfig` (private), `isActive`.

### 7.5 `categories`

Fields: `cityId` (or global default), `name`, `slug`, `description`,
`icon`, `parentId`, `departmentId`, `requiredMedia`,
`defaultSlaPolicyId`, `isActive`, `sortOrder`.

### 7.6 `issues`

``` json
{
  "_id": "ObjectId",
  "referenceCode": "CP-VAD-000001",
  "cityId": "ObjectId",
  "wardId": "ObjectId",
  "categoryId": "ObjectId",
  "reporterId": "ObjectId",
  "title": "Pothole near public bus stop",
  "description": "Road surface is damaged near the bus stop.",
  "status": "submitted",
  "priority": "normal",
  "priorityReason": null,
  "location": {
    "type": "Point",
    "coordinates": [73.1812, 22.3072]
  },
  "locationSource": "map_pin",
  "publicLocation": {
    "type": "Point",
    "coordinates": [73.1812, 22.3072]
  },
  "landmark": "Example landmark",
  "mediaIds": ["ObjectId"],
  "relatedIssueIds": [],
  "assignedDepartmentId": null,
  "assignedTeamId": null,
  "assignedTo": null,
  "slaPolicySnapshot": null,
  "submittedAt": "Date",
  "acknowledgedAt": null,
  "resolvedAt": null,
  "verifiedAt": null,
  "createdAt": "Date",
  "updatedAt": "Date"
}
```

Use a private location field only where necessary and restrict its
access. `publicLocation` should be privacy-generalised. Do not expose
reporter ID in public API responses.

### 7.7 `issue_events`

Append-only timeline collection: `issueId`, `eventType`, `fromStatus`,
`toStatus`, `actorId`, `actorRole`, `publicNote`, `internalNote`,
`reasonCode`, `evidenceIds`, `source`, `createdAt`.

### 7.8 `media`

Fields: `issueId`, `uploadedBy`, `storageKey`, `mimeType`, `sizeBytes`,
`checksum`, `visibility`, `moderationStatus`, `derivativeKeys`,
`createdAt`.

### 7.9 `observations`

For independent citizen observations: `issueId`, `userId`, `type`
(`confirm`, `still_present`, `additional_context`, `resolution_confirm`,
`resolution_challenge`), `description`, `mediaIds`, `createdAt`.

### 7.10 `assignments`

Fields: `issueId`, `departmentId`, `teamId`, `assigneeId`, `assignedBy`,
`acceptedAt`, `startedAt`, `completedAt`, `declineReason`, `createdAt`.

### 7.11 `sla_policies`

Fields: `cityId`, `categoryId`, `priority`, `acknowledgementMinutes`,
`resolutionMinutes`, `workingCalendar`, `pauseRules`, `escalationRules`,
`version`, `effectiveFrom`, `effectiveTo`.

### 7.12 `notifications`

Fields: `userId`, `type`, `title`, `body`, `data`, `readAt`,
`createdAt`, `deliveryChannels`, `deliveryStatus`.

### 7.13 `audit_logs`

Fields: `actorId`, `cityId`, `action`, `resourceType`, `resourceId`,
`beforeSummary`, `afterSummary`, `ipHash` (only if justified),
`requestId`, `createdAt`.

Never store full secrets, passwords, tokens or unnecessary personal
information in logs.

### 7.14 Additional collections

-   `refresh_tokens`
-   `moderation_cases`
-   `duplicate_decisions`
-   `teams`
-   `integrations`
-   `webhook_events`
-   `feature_flags`
-   `consent_records`
-   `idempotency_records`

### Index strategy

Create and test indexes for: - `issues.location` --- `2dsphere`. -
`issues.cityId + status + createdAt`. -
`issues.cityId + categoryId + status`. - `issues.referenceCode` ---
unique. - `issue_events.issueId + createdAt`. -
`observations.issueId + createdAt`. -
`notifications.userId + createdAt`. -
`assignments.assigneeId + status`. - `users.email` --- unique
sparse/partial as appropriate. - `media.issueId + createdAt`.

Use `explain()` on representative queries. Add indexes based on real
query patterns, not indiscriminately.

------------------------------------------------------------------------

## 8. API design

Base path: `/api/v1`

Return a consistent envelope:

``` json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "request-id"
  }
}
```

Errors:

``` json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields.",
    "details": []
  },
  "meta": {
    "requestId": "request-id"
  }
}
```

Use correct HTTP status codes. Validate all request bodies, query
strings and path parameters.

### 8.1 Authentication

  Method   Endpoint              Purpose
  -------- --------------------- -----------------------------------------
  POST     `/auth/register`      Create account
  POST     `/auth/login`         Sign in
  POST     `/auth/refresh`       Rotate refresh token
  POST     `/auth/logout`        Revoke current session
  POST     `/auth/logout-all`    Revoke all sessions
  POST     `/auth/otp/request`   Request OTP through configured provider
  POST     `/auth/otp/verify`    Verify OTP
  GET      `/auth/me`            Current profile

### 8.2 Public discovery

  Method   Endpoint                  Purpose
  -------- ------------------------- -----------------------------
  GET      `/issues`                 Search/filter public issues
  GET      `/issues/:id`             Public issue details
  GET      `/issues/nearby`          Nearby issue search
  GET      `/issues/map`             Bounding-box map query
  GET      `/categories`             Active categories
  GET      `/cities/:slug/summary`   Public city statistics
  GET      `/wards/:id/summary`      Public ward statistics

Use cursor pagination for feeds. Map requests must include a bounded
viewport and enforce a maximum result size.

### 8.3 Citizen issues

  Method   Endpoint                             Purpose
  -------- ------------------------------------ ------------------------
  POST     `/issues`                            Submit issue
  GET      `/me/issues`                         My reports
  PATCH    `/issues/:id`                        Edit eligible report
  POST     `/issues/:id/follow`                 Follow issue
  DELETE   `/issues/:id/follow`                 Unfollow issue
  POST     `/issues/:id/observations`           Add observation
  POST     `/issues/:id/challenge-resolution`   Challenge closure
  POST     `/issues/:id/report-content`         Report abusive content

### 8.4 Media

  Method   Endpoint              Purpose
  -------- --------------------- ---------------------------------------
  POST     `/media/upload-url`   Request upload URL
  POST     `/media/complete`     Confirm upload and validate
  GET      `/media/:id/access`   Authorised signed access
  DELETE   `/media/:id`          Delete eligible media/request removal

### 8.5 Department and field work

  Method   Endpoint                                Purpose
  -------- --------------------------------------- --------------------------
  GET      `/operations/issues`                    Department queue
  POST     `/operations/issues/:id/assign`         Assign issue
  PATCH    `/operations/issues/:id/status`         Update status
  POST     `/operations/issues/:id/notes`          Add internal/public note
  POST     `/operations/issues/:id/evidence`       Attach work evidence
  POST     `/operations/issues/:id/escalate`       Escalate issue
  GET      `/operations/my-assignments`            Field worker tasks
  POST     `/operations/assignments/:id/accept`    Accept task
  POST     `/operations/assignments/:id/decline`   Decline task

### 8.6 Admin

  Method   Endpoint                  Purpose
  -------- ------------------------- ---------------------
  CRUD     `/admin/cities`           Manage cities
  CRUD     `/admin/wards`            Manage wards
  CRUD     `/admin/departments`      Manage departments
  CRUD     `/admin/categories`       Manage categories
  CRUD     `/admin/teams`            Manage teams
  CRUD     `/admin/sla-policies`     Manage SLA policies
  GET      `/admin/audit-logs`       Audit search
  GET      `/admin/moderation`       Moderation queue
  PATCH    `/admin/moderation/:id`   Moderate content

### 8.7 Analytics

  ----------------------------------------------------------------------------
  Method                  Endpoint                     Purpose
  ----------------------- ---------------------------- -----------------------
  GET                     `/analytics/overview`        City/department KPI
                                                       cards

  GET                     `/analytics/by-category`     Category breakdown

  GET                     `/analytics/by-ward`         Ward comparison

  GET                     `/analytics/sla`             SLA performance

  GET                     `/analytics/hotspots`        Aggregated hotspots

  GET                     `/analytics/repeat-issues`   Recurring
                                                       location/category
                                                       trends

  GET                     `/analytics/trends`          Time-series data
  ----------------------------------------------------------------------------

### API rules

-   Use DTOs/schemas; never return raw MongoDB documents.
-   Use a request ID/correlation ID.
-   Add rate limits to auth, report, observation and upload endpoints.
-   Use idempotency keys for report submission and external webhooks.
-   Use optimistic concurrency or version checks for sensitive status
    transitions.
-   Validate tenant/city scope on every query.
-   Document endpoints with OpenAPI.
-   Add integration tests for role and ownership restrictions.

------------------------------------------------------------------------

## 9. Frontend application requirements

### 9.1 Visual direction

Create a polished, trustworthy civic-tech product. Avoid a generic admin
template.

Suggested design: - Light neutral background for citizen experience. -
Deep navy/charcoal for navigation and operations areas. - One strong
civic accent colour used consistently. - Clear status colours with text
labels (never colour alone). - Large map/list controls. - Rounded cards
used consistently, not excessively. - Strong typography and spacing. -
Mobile bottom navigation for citizen PWA. - Desktop sidebar for
operations portal. - Skeleton loading, empty states, error states and
offline indicators.

### 9.2 Citizen navigation

-   Home
-   Explore Map
-   Report
-   My Reports
-   Profile

### 9.3 Operations navigation

-   Overview
-   Issue Queue
-   Map
-   Assignments
-   SLA & Escalations
-   Analytics
-   Moderation
-   Configuration
-   Audit Logs

### 9.4 Required screens

1.  Landing page and product explanation.
2.  Sign up/sign in.
3.  Citizen home.
4.  Explore map with filters.
5.  Issue detail and timeline.
6.  Report wizard.
7.  Duplicate suggestion dialog.
8.  My reports.
9.  Followed issues and notifications.
10. Citizen profile and privacy settings.
11. Department dashboard.
12. Issue queue and detail drawer.
13. Assignment management.
14. Field worker task view.
15. Resolution evidence upload.
16. Verification challenge review.
17. Analytics dashboard.
18. Moderation queue.
19. City/category/ward/SLA configuration.
20. Public transparency portal.

### 9.5 Accessibility and localisation

-   Target WCAG 2.2 AA as an engineering goal.
-   Semantic HTML, visible focus and keyboard navigation.
-   Screen-reader labels for map controls and upload controls.
-   Text alternatives for maps and charts.
-   Never communicate status only through colour.
-   Support English and Gujarati at MVP; prepare translation files for
    Hindi.
-   Store translation keys, not user-facing strings scattered through
    components.
-   Use a locale-aware date/number format.
-   Keep language switching available.

### 9.6 PWA and low bandwidth

-   Installable PWA.
-   Cache application shell and safe static assets.
-   Do not cache private API responses in shared caches.
-   Compress images before upload.
-   Show upload progress and retry.
-   Save report drafts locally with explicit privacy controls.
-   Do not promise background upload on every browser.
-   Provide a list view if map tiles fail.

------------------------------------------------------------------------

## 10. AI service design

AI is phase 2 after reliable reporting and workflow.

### FastAPI endpoints

  Method   Endpoint                Purpose
  -------- ----------------------- ----------------------------
  GET      `/health`               Service health
  POST     `/v1/classify`          Suggest category/title
  POST     `/v1/duplicate-score`   Similarity score
  POST     `/v1/translate`         Translate text
  POST     `/v1/quality-check`     Check image/report quality

### AI processing flow

1.  API saves report.
2.  API publishes `issue.created` job to queue.
3.  Worker fetches sanitised media and report text.
4.  AI service returns structured suggestions.
5.  API stores suggestions with model version.
6.  Frontend shows suggestions to authorised reviewer.
7.  Human decision is stored separately from model output.

### Reliability

-   AI service timeout must not block report creation.
-   Retry transient failures with bounded backoff.
-   Dead-letter failed jobs.
-   Track model latency, error rate and cost.
-   Allow provider/model replacement.
-   Keep deterministic rule-based fallback for core workflow.

------------------------------------------------------------------------

## 11. Background jobs and event model

Use BullMQ with Redis for asynchronous work.

Suggested jobs: - `media.process` - `media.moderate` -
`issue.classify` - `issue.find_duplicates` - `notification.dispatch` -
`sla.check` - `sla.escalate` - `analytics.aggregate` -
`integration.webhook_deliver` - `data.retention.cleanup`

Suggested domain events: - `issue.created` - `issue.acknowledged` -
`issue.assigned` - `issue.status_changed` - `issue.evidence_added` -
`issue.resolution_challenged` - `issue.resolution_verified` -
`issue.reopened` - `issue.merged` - `user.notification_requested`

Use an outbox pattern if event loss between database writes and queue
publishing becomes a concern. Jobs must be idempotent. Never rely on a
browser being open to execute SLA timers.

------------------------------------------------------------------------

## 12. Security, privacy and trust

Security is a release requirement, not a later enhancement.

### Authentication and access

-   Hash passwords using Argon2id or bcrypt with appropriate cost.
-   Short-lived access tokens.
-   Rotating, revocable refresh tokens stored hashed.
-   Secure, HttpOnly, SameSite cookies where applicable.
-   CSRF protection when cookie-based authentication is used.
-   MFA for administrator accounts.
-   Rate limits and account lockout/backoff.
-   RBAC plus object-level authorisation.
-   Tenant isolation on every database query.
-   Least-privilege database and storage credentials.

### Application security

-   Validate input with Zod.
-   Parameterise queries; prevent NoSQL injection.
-   Restrict CORS to known origins.
-   Helmet/security headers.
-   Content Security Policy.
-   Upload MIME sniffing and file signature validation.
-   Image re-encoding and EXIF stripping.
-   Malware scanning where feasible.
-   Signed, short-lived media URLs.
-   Secrets only in environment/secret manager.
-   Dependency scanning and regular patching.
-   Audit all privileged actions.
-   Backups with restore tests.

### Privacy

-   Collect the minimum personal data needed.
-   Keep reporter identity private by default.
-   Do not expose exact private location in public APIs.
-   Provide clear purpose and consent notices.
-   Support account/data requests and grievance contact.
-   Define retention periods for reports, media, logs and accounts.
-   Record consent/notice version and timestamp where appropriate.
-   Review every third-party processor and data transfer.
-   Conduct a privacy impact review before adding new data categories.

India's Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025
are relevant to this product. The Rules were notified in November 2025
with phased commencement provisions. Obtain qualified legal review of
the provisions and timelines applicable to the actual launch date, data
flows and organisation. Do not treat this document as legal advice.

Official references: - https://www.meity.gov.in/ -
https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190655 -
https://egazette.gov.in/

### Content trust and safety

-   Community posts are user-generated content and require moderation.
-   Provide report/block/appeal mechanisms.
-   Do not allow doxxing, threats or personal accusations.
-   Avoid public names of alleged offenders.
-   Do not publish private phone numbers, addresses or internal staff
    notes.
-   Clearly label unverified citizen observations.
-   Preserve an auditable record when content is hidden or removed.

------------------------------------------------------------------------

## 13. Setup requirements

### 13.1 Required software

Install:

1.  Git.
2.  Node.js LTS (use the current supported LTS release).
3.  npm (bundled with Node).
4.  Angular CLI compatible with Angular 20.
5.  Python 3.11+ for the AI service.
6.  Docker Desktop with Docker Compose.
7.  MongoDB Community or MongoDB Atlas account.
8.  Redis (Docker is easiest locally).
9.  VS Code or another IDE.
10. Postman/Insomnia or Bruno.
11. A modern browser.

Verify:

``` bash
git --version
node --version
npm --version
python --version
docker --version
docker compose version
```

Install Angular CLI:

``` bash
npm install -g @angular/cli
ng version
```

Use compatible dependency versions and commit lockfiles. Do not blindly
upgrade major versions in the middle of development.

### 13.2 Create the repository

``` bash
mkdir civicpulse
cd civicpulse
git init
mkdir -p apps services/ai-service packages infra docs
```

Create the Angular app:

``` bash
ng new web --directory apps/web --routing --style=scss --standalone
```

Create the Node API:

``` bash
mkdir -p apps/api
cd apps/api
npm init -y
npm install express mongoose cors helmet dotenv zod jsonwebtoken argon2 cookie-parser multer pino pino-http express-rate-limit
npm install bullmq ioredis socket.io
npm install -D typescript tsx ts-node-dev @types/node @types/express @types/cors @types/jsonwebtoken @types/cookie-parser @types/multer vitest supertest @types/supertest
npx tsc --init
cd ../..
```

Create the AI service later:

``` bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install fastapi uvicorn pydantic python-multipart pillow
```

Add ML/vision provider libraries only after selecting a model and
deployment approach.

### 13.3 Local Docker Compose

Create `docker-compose.yml` for local infrastructure:

``` yaml
services:
  mongodb:
    image: mongo:7
    container_name: civicpulse-mongodb
    restart: unless-stopped
    ports:
      - "27017:27017"
    environment:
      MONGO_INITDB_ROOT_USERNAME: civicpulse
      MONGO_INITDB_ROOT_PASSWORD: local_dev_only_change_me
    volumes:
      - mongo_data:/data/db

  redis:
    image: redis:7-alpine
    container_name: civicpulse-redis
    restart: unless-stopped
    ports:
      - "6379:6379"
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - redis_data:/data

  minio:
    image: minio/minio:latest
    container_name: civicpulse-minio
    restart: unless-stopped
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: civicpulse
      MINIO_ROOT_PASSWORD: local_minio_password_change_me
    ports:
      - "9000:9000"
      - "9001:9001"
    volumes:
      - minio_data:/data

volumes:
  mongo_data:
  redis_data:
  minio_data:
```

These credentials are for local development only. Change them and use
secret management for any shared or production environment. Pin tested
image versions/digests before production.

Start services:

``` bash
docker compose up -d
docker compose ps
docker compose logs -f
```

Stop:

``` bash
docker compose down
```

Stop and delete local database/storage volumes only when you
intentionally want to destroy local data:

``` bash
docker compose down -v
```

### 13.4 Environment variables

Create `.env.example` at the repository root or maintain separate
`.env.example` files per app. Never commit real `.env` files.

Example API configuration:

``` env
NODE_ENV=development
PORT=4000
API_BASE_URL=http://localhost:4000/api/v1
WEB_ORIGIN=http://localhost:4200

MONGODB_URI=mongodb://civicpulse:local_dev_only_change_me@localhost:27017/civicpulse?authSource=admin
REDIS_URL=redis://localhost:6379

JWT_ACCESS_SECRET=replace_with_long_random_secret
JWT_ACCESS_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30
COOKIE_SECURE=false
COOKIE_SAME_SITE=lax

OBJECT_STORAGE_ENDPOINT=http://localhost:9000
OBJECT_STORAGE_REGION=us-east-1
OBJECT_STORAGE_BUCKET=civicpulse-local
OBJECT_STORAGE_ACCESS_KEY=civicpulse
OBJECT_STORAGE_SECRET_KEY=local_minio_password_change_me
OBJECT_STORAGE_FORCE_PATH_STYLE=true

AI_SERVICE_URL=http://localhost:8000
AI_ENABLED=false

MAP_STYLE_URL=
GEOCODING_PROVIDER=
GEOCODING_API_KEY=

EMAIL_PROVIDER=console
EMAIL_FROM=noreply@civicpulse.local
OTP_PROVIDER=disabled

DEFAULT_CITY_SLUG=vadodara
DEFAULT_TIMEZONE=Asia/Kolkata
LOG_LEVEL=debug
```

Generate secrets using a cryptographically secure generator, for
example:

``` bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Do not use the example credentials in a deployed environment. Validate
required variables at application startup using Zod and fail fast if
production secrets are missing.

### 13.5 Frontend environment

Use Angular environment/configuration values for: - API base URL. - Map
style URL. - Public feature flags. - Public analytics key only if
approved.

Never place private API keys, database credentials, JWT signing secrets
or storage secret keys in frontend environment files.

### 13.6 Database initialization

-   Create database user with least privilege.
-   Create collections and indexes through migrations/scripts.
-   Seed demo city, wards, categories and demo accounts.
-   Keep seed data clearly marked as fictional.
-   Never seed production with shared default admin credentials.

------------------------------------------------------------------------

## 14. Local development commands

Suggested root scripts can be added using npm workspaces or a task
runner. At minimum, document these commands:

``` bash
# Infrastructure
docker compose up -d

# API
cd apps/api
npm install
npm run dev

# Angular
cd apps/web
npm install
ng serve

# AI service (optional)
cd services/ai-service
uvicorn app.main:app --reload --port 8000
```

Expected local URLs:

  Service                 URL
  ----------------------- --------------------------------
  Citizen/admin web app   http://localhost:4200
  API                     http://localhost:4000
  API health              http://localhost:4000/health
  API docs                http://localhost:4000/api-docs
  AI service              http://localhost:8000
  AI docs                 http://localhost:8000/docs
  MinIO console           http://localhost:9001

Implement health endpoints that check the application and dependencies
separately. Do not expose sensitive diagnostics publicly in production.

------------------------------------------------------------------------

## 15. Demo data and pilot configuration

Create a demo tenant:

-   City: Vadodara (demo tenant; not an official city partnership).
-   State: Gujarat.
-   Country: India.
-   Timezone: `Asia/Kolkata`.
-   Languages: English, Gujarati; Hindi-ready.
-   Wards: seed a small fictional set for testing or import verified
    open boundary data with attribution and licence review.
-   Departments: Roads, Sanitation, Drainage, Lighting, Parks.
-   Categories: as listed in Module 3.
-   Demo users: citizen, field worker, department operator, supervisor
    and city admin.

Create fictional issue data: - pothole near a sample landmark; -
overflowing garbage bin; - non-working streetlight; - blocked
drainage; - damaged footpath.

Clearly mark all demo records as synthetic. Do not publish fabricated
complaint statistics as real city data.

------------------------------------------------------------------------

## 16. Testing strategy

### Unit tests

Test: - status transition rules; - role/permission checks; - SLA
deadline calculations; - duplicate scoring rules; - location privacy
generalisation; - category validation; - notification preference
rules; - input sanitisation.

### API integration tests

Test: - registration/login/refresh/logout; - issue submission and
idempotency; - upload validation; - nearby and map queries; - issue
ownership and city isolation; - department assignment; - field worker
status updates; - evidence requirements for resolution; - citizen
challenge and reopen; - audit event creation; - admin permissions.

### End-to-end tests

Use Playwright for: 1. Citizen registers and submits a report. 2.
Citizen sees reference code and timeline. 3. Nearby citizen confirms the
issue. 4. Operator acknowledges and assigns it. 5. Field worker uploads
completion evidence. 6. Citizen challenges an incorrect resolution. 7.
Supervisor reviews and reopens the case. 8. A later valid completion is
verified. 9. Public dashboard reflects only permitted aggregate data.

### Security tests

-   IDOR/object-level access.
-   Cross-city tenant leakage.
-   NoSQL injection.
-   XSS and CSRF where relevant.
-   Upload spoofing and oversized files.
-   Rate-limit bypass.
-   Refresh-token replay.
-   Privilege escalation.
-   Private media URL access.
-   Sensitive information in logs.

### Performance tests

Measure: - issue feed response time; - map viewport query time; - image
upload throughput; - dashboard aggregation time; - queue backlog and
retry behaviour.

Set performance budgets after measuring realistic pilot data. Do not
invent benchmark claims.

------------------------------------------------------------------------

## 17. Deployment architecture

### Development

-   Docker Compose for MongoDB, Redis and MinIO.
-   Angular dev server.
-   API dev server.
-   Optional local AI service.

### Staging

-   Separate database and storage bucket.
-   HTTPS.
-   Test OTP/email provider.
-   Seeded synthetic data.
-   Error monitoring.
-   Restricted admin access.

### Production

-   Frontend: static/PWA hosting or CDN.
-   API: container hosting with autoscaling appropriate to actual
    traffic.
-   Worker: separate process/container.
-   AI service: separately scalable, optional.
-   MongoDB Atlas or managed MongoDB with backups.
-   Managed Redis.
-   Private object storage.
-   TLS, WAF/rate limiting and secret manager.
-   Centralised structured logs and alerts.
-   Database backup and tested restore procedure.
-   Separate production and staging credentials.

### CI/CD pipeline

On every pull request: 1. Install from lockfile. 2. Lint. 3. Type-check.
4. Run unit tests. 5. Run API integration tests where infrastructure is
available. 6. Build frontend and backend. 7. Scan dependencies/secrets.
8. Publish test results.

On release: 1. Deploy to staging. 2. Run smoke tests. 3. Approve
production deployment. 4. Apply backward-compatible migrations. 5.
Deploy API/workers/frontend. 6. Verify health and key user journeys. 7.
Roll back if critical checks fail.

------------------------------------------------------------------------

## 18. Development roadmap

Build in increments. Each phase must produce a working application.

### Phase 0 --- Product discovery and design

-   Interview 20--30 residents across different neighbourhoods.
-   Interview potential civic staff/NGOs only where access is available.
-   Map existing complaint channels and their limitations.
-   Validate top five issue categories.
-   Create user journeys and clickable wireframes.
-   Define privacy and moderation policies.
-   Decide what the pilot can truthfully promise.

**Exit criteria:** Validated problem statement, prototype and
prioritised MVP backlog.

### Phase 1 --- Foundation

-   Monorepo and development tooling.
-   Angular shell and design system.
-   API skeleton and health checks.
-   MongoDB, Redis and local object storage.
-   Authentication and RBAC.
-   City, ward, department and category configuration.
-   API documentation and CI.

**Exit criteria:** Users can sign in and the system enforces role and
city access.

### Phase 2 --- Citizen MVP

-   Home feed.
-   Map/list discovery.
-   Report wizard.
-   Image upload.
-   Issue details and timeline.
-   My Reports.
-   In-app notifications.
-   Basic admin issue queue.

**Exit criteria:** A citizen can submit a report and an operator can
acknowledge it.

### Phase 3 --- Operations and trust

-   Assignments.
-   Field worker workspace.
-   Work evidence.
-   Resolution verification.
-   Reopen/challenge flow.
-   Duplicate suggestions.
-   Audit logs.
-   SLA reminders.

**Exit criteria:** An issue can move from report to evidence-backed
resolution with a traceable history.

### Phase 4 --- Civic intelligence

-   Ward/category dashboards.
-   Hotspot aggregation.
-   Repeat-issue analytics.
-   Public transparency portal.
-   Community observations.
-   Moderation queue.

**Exit criteria:** The platform provides useful aggregate insights
without exposing private data.

### Phase 5 --- AI assistance

-   AI category suggestion.
-   Translation assistance.
-   Duplicate similarity.
-   Image quality checks.
-   Human review and model monitoring.

**Exit criteria:** AI improves workflow without blocking core reporting
or making unreviewed high-impact decisions.

### Phase 6 --- Pilot and integrations

-   Pilot in a limited geographic area.
-   Recruit a small citizen group.
-   Measure reporting completion and operator workflow.
-   Fix accessibility and reliability issues.
-   Establish formal municipal/NGO collaboration if possible.
-   Add official integration only after approval and API documentation.

**Exit criteria:** Evidence of actual usage, trustworthy workflow and
measured improvement.

------------------------------------------------------------------------

## 19. MVP priority matrix

  Feature                              MVP priority   Reason
  ------------------------------------ -------------- ---------------------------------------
  Authentication and roles             Must           Secure access
  Report issue with image/location     Must           Core use case
  Issue feed and map                   Must           Discovery
  Issue status timeline                Must           Transparency
  Admin issue queue                    Must           Operational handling
  Assignment and completion evidence   Must           End-to-end workflow
  Citizen resolution challenge         Must           Trust
  In-app notifications                 Must           Updates
  Duplicate detection                  Should         Differentiation
  SLA tracking                         Should         Accountability
  Public aggregate dashboard           Should         Transparency
  AI classification                    Later          Not required to validate core product
  AI image similarity                  Later          Requires evaluation data
  WhatsApp/SMS                         Later          Provider cost and consent
  Offline field worker app             Later          Operational complexity
  Government system integration        Later          Requires formal access
  Predictive maintenance               Later          Requires reliable historical data

------------------------------------------------------------------------

## 20. Product rules and edge cases

-   A citizen may report an issue without granting GPS permission by
    selecting a map pin.
-   A report outside the configured pilot boundary must be rejected or
    routed to a clearly labelled unsupported-area flow.
-   If upload succeeds but report creation fails, allow safe retry and
    clean up orphaned media.
-   If report creation succeeds but notification fails, do not roll back
    the report.
-   If AI is unavailable, continue normal reporting.
-   If map tiles are unavailable, show the list view.
-   If two reports may be duplicates, suggest linking; do not silently
    merge.
-   If staff mark an issue resolved without required evidence, reject
    the transition.
-   If a citizen challenges resolution, move to the configured
    review/reopen workflow.
-   If no citizen responds, use `closed_unverified` or another
    explicitly unverified outcome---not citizen verified.
-   If a user deletes their account, preserve only records that must
    lawfully be retained, remove or anonymise other personal data
    according to policy, and document the process.
-   If a report contains sensitive personal information, restrict or
    redact public display.
-   If a staff account is deactivated, preserve historical attribution
    while revoking access.
-   If a case is transferred between departments, record the transfer
    event and reason.

------------------------------------------------------------------------

## 21. Definition of done

A module is not complete merely because its screen exists.

For every feature: - UI states: loading, success, empty, validation
error, server error. - API validation and authorisation. - Unit and
integration tests. - Responsive layout. - Keyboard and screen-reader
support. - Audit event for privileged changes. - Logging without secrets
or unnecessary personal data. - API documentation. - User-facing help
text where needed. - No hardcoded production credentials. - No fake
success states. - No unresolved critical security issues.

### MVP release checklist

-   [ ] Citizen can register and sign in.
-   [ ] Citizen can browse public issues without exposing private
    information.
-   [ ] Citizen can submit a report with evidence and a location.
-   [ ] Duplicate suggestions work without forced merges.
-   [ ] Operator can acknowledge, assign and update a case.
-   [ ] Field worker can upload completion evidence.
-   [ ] Citizen can confirm or challenge resolution.
-   [ ] Every workflow change is traceable.
-   [ ] SLA logic is configurable and clearly labelled.
-   [ ] Map and list views remain usable on mobile.
-   [ ] English and Gujarati UI strings exist for core flows.
-   [ ] Accessibility review completed.
-   [ ] Privacy notice and data retention policy reviewed.
-   [ ] Backups and restore tested.
-   [ ] Monitoring and error alerts configured.
-   [ ] No real government integration is claimed without approval.
-   [ ] Pilot users have tested the complete workflow.

------------------------------------------------------------------------

## 22. Risks and mitigations

  -----------------------------------------------------------------------
  Risk                                Mitigation
  ----------------------------------- -----------------------------------
  Existing platforms already accept   Differentiate through
  civic complaints                    cross-category intelligence,
                                      evidence lifecycle, duplicate
                                      handling and transparent aggregate
                                      insights

  No municipal partnership            Launch as a clearly labelled
                                      independent community platform; do
                                      not imply official handling

  Fake or malicious reports           Rate limits, evidence, moderation,
                                      reputation signals and appeals

  Incorrect AI classification         Human review, confidence thresholds
                                      and manual override

  Location privacy exposure           Public coordinate generalisation
                                      and access control

  Low citizen adoption                Neighbourhood pilot, community
                                      partners and very short report flow

  Authorities do not use dashboard    Validate operator needs before
                                      building complex features

  Map/geocoding costs                 Provider abstraction, caching
                                      within terms and usage limits

  False resolution claims             Completion evidence, citizen
                                      challenge and audit history

  Too much scope                      Modular monolith, MVP priority
                                      matrix and phase gates
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 23. Research and reference links

Use official documentation and review current terms before
implementation.

### Civic grievance ecosystem

-   Swachhata platform: https://dashboard.swachh.city/
-   Swachhata city-app integration FAQ:
    https://www.swachh.city/assets/files/Integration_FAQ_V2.1.pdf

The Swachhata integration FAQ describes requirements for city-app
integration, including compatible complaint categories/SLAs, live
complaint and resolution updates, and resolution-image evidence. Treat
these as platform-specific requirements and confirm the current version
with the platform before attempting integration.

### Privacy and India

-   Ministry of Electronics and Information Technology:
    https://www.meity.gov.in/
-   PIB notification overview for DPDP Rules, 2025:
    https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190655
-   Official Gazette: https://egazette.gov.in/

### Engineering documentation

-   Angular: https://angular.dev/
-   Node.js: https://nodejs.org/
-   Express: https://expressjs.com/
-   MongoDB: https://www.mongodb.com/docs/
-   Redis: https://redis.io/docs/
-   BullMQ: https://docs.bullmq.io/
-   FastAPI: https://fastapi.tiangolo.com/
-   MapLibre: https://maplibre.org/
-   OpenStreetMap copyright and attribution:
    https://www.openstreetmap.org/copyright
-   Docker Compose: https://docs.docker.com/compose/
-   OWASP Top 10: https://owasp.org/www-project-top-ten/
-   WCAG: https://www.w3.org/WAI/standards-guidelines/wcag/

Review map tile/geocoding provider usage policies, attribution
requirements, rate limits and caching rules. Do not assume the public
OpenStreetMap tile servers are a free production tile-hosting service.

------------------------------------------------------------------------

## 24. Instructions for an AI coding agent

When using this document with an AI coding assistant:

1.  Read this entire `BUILD.md` before writing code.
2.  Do not generate the entire platform in one response or one
    unreviewed code dump.
3.  Start with Phase 0/Phase 1 and create the repository structure.
4.  Create a task checklist and implement one module at a time.
5.  Before each module, state the files to be created/modified and the
    API/database impact.
6.  Keep TypeScript strict mode enabled.
7.  Use shared validation schemas and typed API contracts.
8.  Add tests with each feature.
9.  Never invent external API credentials, government endpoints or
    municipal partnerships.
10. Use synthetic seed data and clearly label it.
11. Do not leave placeholder buttons that appear functional.
12. Do not return success to the UI until the backend confirms the
    operation.
13. Keep secrets out of source control.
14. Run lint, type-check, tests and build after meaningful changes.
15. Update this document or a decision log when architecture changes.
16. If a requirement is ambiguous, record the assumption and choose the
    safest reversible implementation.
17. Prioritise a complete, reliable citizen-to-resolution workflow over
    decorative dashboards or premature AI.

### First implementation task

Build only the foundation:

-   Monorepo and folder structure.
-   Angular 20 standalone application shell.
-   Node.js/Express TypeScript API.
-   MongoDB connection and health check.
-   Redis connection.
-   Docker Compose.
-   Environment validation.
-   Basic logging and error middleware.
-   OpenAPI setup.
-   CI workflow.
-   README with exact setup commands.

Do not begin AI, advanced analytics or government integrations until the
foundation runs locally and the first end-to-end report workflow is
specified.

------------------------------------------------------------------------

## 25. Final product statement

**CivicPulse --- See the issue. Report it. Track the action. Verify the
change.**

CivicPulse should make public-space problems visible, make the handling
process understandable, and make completed work verifiable. Its success
should be measured by whether real neighbourhood problems are handled
more transparently and effectively---not by how many features the
application contains.
