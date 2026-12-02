import argon2 from 'argon2';
import type { IssueStatus, Role } from '@civicpulse/contracts';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { computeSlaDeadlines, DEFAULT_WORKING_CALENDAR } from '../domain/sla';
import {
  Assignment,
  AuditLog,
  Category,
  City,
  Counter,
  Department,
  FeatureFlag,
  Follow,
  Issue,
  IssueEvent,
  Media,
  ModerationCase,
  Notification,
  Observation,
  RefreshToken,
  SlaPolicy,
  Team,
  User,
  Ward,
  nextSequence,
} from '../models';

const DEMO_DOMAIN = '@civicpulse.demo';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

interface DemoUser {
  key: string;
  displayName: string;
  email: string;
  roles: Role[];
  departmentCodes?: string[];
  wardCodes?: string[];
  verified?: boolean;
  color: string;
}

const DEMO_USERS: DemoUser[] = [
  {
    key: 'admin',
    displayName: 'Aarav Mehta',
    email: `admin${DEMO_DOMAIN}`,
    roles: ['city_admin'],
    verified: true,
    color: '#0F766E',
  },
  {
    key: 'citizen',
    displayName: 'Priya Shah',
    email: `citizen${DEMO_DOMAIN}`,
    roles: ['citizen'],
    verified: true,
    color: '#B45309',
  },
  {
    key: 'contributor',
    displayName: 'Rohan Desai',
    email: `contributor${DEMO_DOMAIN}`,
    roles: ['community_contributor'],
    verified: true,
    color: '#1D4ED8',
  },
  {
    key: 'operator',
    displayName: 'Neha Joshi',
    email: `operator${DEMO_DOMAIN}`,
    roles: ['department_operator'],
    departmentCodes: ['ROADS', 'SANITATION'],
    verified: true,
    color: '#7C3AED',
  },
  {
    key: 'supervisor',
    displayName: 'Vikram Patel',
    email: `supervisor${DEMO_DOMAIN}`,
    roles: ['supervisor'],
    departmentCodes: ['ROADS', 'SANITATION', 'WATER', 'DRAINAGE', 'LIGHTS', 'PARKS'],
    verified: true,
    color: '#BE123C',
  },
  {
    key: 'field',
    displayName: 'Imran Shaikh',
    email: `field${DEMO_DOMAIN}`,
    roles: ['field_worker'],
    departmentCodes: ['SANITATION', 'ROADS'],
    wardCodes: ['W01', 'W02', 'W06'],
    verified: true,
    color: '#166534',
  },
];

const WARD_BOUNDS = [
  { name: 'Sayajigunj', code: 'W01', zone: 'North', west: 73.17, south: 22.31, east: 73.21, north: 22.35 },
  { name: 'Alkapuri', code: 'W02', zone: 'West', west: 73.16, south: 22.29, east: 73.2, north: 22.31 },
  { name: 'Fatehgunj', code: 'W03', zone: 'East', west: 73.21, south: 22.31, east: 73.25, north: 22.35 },
  { name: 'Manjalpur', code: 'W04', zone: 'South', west: 73.17, south: 22.25, east: 73.21, north: 22.29 },
  { name: 'Akota', code: 'W05', zone: 'West', west: 73.13, south: 22.27, east: 73.17, north: 22.31 },
  { name: 'Karelibaug', code: 'W06', zone: 'Central', west: 73.21, south: 22.27, east: 73.25, north: 22.31 },
];

const DEPARTMENTS = [
  { code: 'ROADS', name: 'Roads & Bridges' },
  { code: 'SANITATION', name: 'Sanitation & Solid Waste' },
  { code: 'WATER', name: 'Water Supply' },
  { code: 'DRAINAGE', name: 'Storm Water & Drainage' },
  { code: 'LIGHTS', name: 'Street Lighting' },
  { code: 'PARKS', name: 'Parks & Gardens' },
  { code: 'TRAFFIC', name: 'Traffic & Public Safety' },
];

const CATEGORIES = [
  {
    slug: 'pothole',
    name: 'Pothole / damaged road',
    nameGu: 'ખાડો / તૂટેલો રસ્તો',
    description: 'Potholes, broken paving, damaged speed breakers or unsafe road surfaces.',
    icon: 'road',
    color: '#B45309',
    department: 'ROADS',
    ackMinutes: 480,
    resolveMinutes: 2880,
  },
  {
    slug: 'garbage',
    name: 'Garbage accumulation',
    nameGu: 'કચરાનો ઢગલો',
    description: 'Missed collection, overflowing bins or illegal dumping in a public place.',
    icon: 'trash',
    color: '#15803D',
    department: 'SANITATION',
    ackMinutes: 480,
    resolveMinutes: 1440,
  },
  {
    slug: 'water-leak',
    name: 'Water leak / supply issue',
    nameGu: 'પાણીની લીકેજ / પુરવઠાની સમસ્યા',
    description: 'Leaking pipes, low pressure, contaminated supply or a broken public tap.',
    icon: 'droplet',
    color: '#0369A1',
    department: 'WATER',
    ackMinutes: 240,
    resolveMinutes: 1440,
  },
  {
    slug: 'drainage',
    name: 'Blocked drain / waterlogging',
    nameGu: 'બંધ ગટર / પાણી ભરાવો',
    description: 'Blocked storm-water drains, open manholes or repeated waterlogging.',
    icon: 'drain',
    color: '#1D4ED8',
    department: 'DRAINAGE',
    ackMinutes: 240,
    resolveMinutes: 1440,
  },
  {
    slug: 'streetlight',
    name: 'Streetlight not working',
    nameGu: 'શેરીની લાઇટ બંધ',
    description: 'Dark stretches, flickering lamps or damaged poles on a public street.',
    icon: 'bulb',
    color: '#A16207',
    department: 'LIGHTS',
    ackMinutes: 1440,
    resolveMinutes: 4320,
  },
  {
    slug: 'park',
    name: 'Park maintenance',
    nameGu: 'બગીચાની જાળવણી',
    description: 'Broken play equipment, overgrown areas, damaged benches or unsafe park paths.',
    icon: 'tree',
    color: '#166534',
    department: 'PARKS',
    ackMinutes: 1440,
    resolveMinutes: 5760,
  },
  {
    slug: 'public-safety',
    name: 'Public safety hazard',
    nameGu: 'જાહેર સલામતીનું જોખમ',
    description: 'Open utility covers, dangling wires, unstable structures or other immediate hazards.',
    icon: 'warning',
    color: '#BE123C',
    department: 'ROADS',
    ackMinutes: 120,
    resolveMinutes: 720,
  },
  {
    slug: 'encroachment',
    name: 'Footpath encroachment',
    nameGu: 'ફૂટપાથ પર કબજો',
    description: 'Blocked footpaths, illegal stalls or debris forcing pedestrians onto the road.',
    icon: 'walk',
    color: '#7C3AED',
    department: 'TRAFFIC',
    ackMinutes: 1440,
    resolveMinutes: 4320,
  },
  {
    slug: 'stray-animals',
    name: 'Stray animal concern',
    nameGu: 'ભટકતા પ્રાણીઓની ચિંતા',
    description: 'Injured or aggressive stray animals, or unsafe handling of community animals.',
    icon: 'paw',
    color: '#A16207',
    department: 'SANITATION',
    ackMinutes: 720,
    resolveMinutes: 2880,
  },
  {
    slug: 'other',
    name: 'Other civic issue',
    nameGu: 'અન્ય નાગરિક સમસ્યા',
    description: 'A public-space problem that does not fit another category.',
    icon: 'pin',
    color: '#475569',
    department: 'TRAFFIC',
    ackMinutes: 1440,
    resolveMinutes: 4320,
  },
] as const;

interface IssueSeed {
  category: string;
  ward: string;
  title: string;
  description: string;
  status: IssueStatus;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  daysAgo: number;
  reporter: 'citizen' | 'contributor';
  confirmations: number;
  observations: number;
  breached?: boolean;
  reopened?: boolean;
}

const ISSUES: IssueSeed[] = [
  {
    category: 'pothole',
    ward: 'W01',
    title: 'Deep pothole near Sayajigunj bus stop',
    description:
      'A deep pothole has formed in the left lane just before the Sayajigunj bus stop. Two-wheelers are swerving into traffic to avoid it, especially after dark.',
    status: 'in_progress',
    priority: 'high',
    daysAgo: 4,
    reporter: 'citizen',
    confirmations: 9,
    observations: 4,
    breached: false,
  },
  {
    category: 'garbage',
    ward: 'W02',
    title: 'Overflowing bins behind Alkapuri market',
    description:
      'The community bins behind the vegetable market have not been cleared for three days. Waste is spilling onto the service lane and attracting stray dogs.',
    status: 'resolved_pending_verification',
    priority: 'normal',
    daysAgo: 6,
    reporter: 'citizen',
    confirmations: 14,
    observations: 6,
  },
  {
    category: 'water-leak',
    ward: 'W05',
    title: 'Burst water pipe flooding Akota lane',
    description:
      'A burst pipeline is releasing a steady stream of water across the lane near Akota garden. The road surface is beginning to erode and residents are losing supply pressure.',
    status: 'acknowledged',
    priority: 'urgent',
    daysAgo: 1,
    reporter: 'contributor',
    confirmations: 21,
    observations: 8,
    breached: false,
  },
  {
    category: 'drainage',
    ward: 'W04',
    title: 'Blocked storm drain causes waterlogging in Manjalpur',
    description:
      'The drain outside the society gate is blocked with silt and plastic. A short rain shower leaves ankle-deep water across the entrance, making it hard for seniors and children to pass.',
    status: 'assigned',
    priority: 'high',
    daysAgo: 3,
    reporter: 'citizen',
    confirmations: 7,
    observations: 3,
  },
  {
    category: 'streetlight',
    ward: 'W03',
    title: 'Three streetlights dark on Fatehgunj road',
    description:
      'The streetlights between the college gate and the main junction are not working. The stretch is completely dark after 8 pm and feels unsafe for pedestrians.',
    status: 'under_review',
    priority: 'normal',
    daysAgo: 2,
    reporter: 'citizen',
    confirmations: 5,
    observations: 2,
  },
  {
    category: 'park',
    ward: 'W02',
    title: 'Broken swing in Alkapuri park',
    description:
      'One of the swings in the children’s play area has a broken chain and a sharp metal edge. Parents have tied a warning cloth around it but it needs a proper repair.',
    status: 'resolved_verified',
    priority: 'normal',
    daysAgo: 14,
    reporter: 'citizen',
    confirmations: 11,
    observations: 5,
  },
  {
    category: 'public-safety',
    ward: 'W06',
    title: 'Open manhole cover near Karelibaug school',
    description:
      'An uncovered manhole sits directly beside the school crossing. It is hard to see in the morning rush and children walk within a metre of it.',
    status: 'resolved_verified',
    priority: 'urgent',
    daysAgo: 9,
    reporter: 'contributor',
    confirmations: 26,
    observations: 7,
  },
  {
    category: 'encroachment',
    ward: 'W01',
    title: 'Footpath blocked by construction material',
    description:
      'Bricks and sand have been left across the footpath near the railway crossing for over a week. Pedestrians are forced onto the main road at a blind curve.',
    status: 'reopened',
    priority: 'high',
    daysAgo: 21,
    reporter: 'citizen',
    confirmations: 12,
    observations: 6,
    reopened: true,
  },
  {
    category: 'pothole',
    ward: 'W04',
    title: 'Road patch failing near Manjalpur circle',
    description:
      'A previous repair has started crumbling after the last rain. The loose gravel is skidding for cyclists approaching the circle.',
    status: 'submitted',
    priority: 'normal',
    daysAgo: 0,
    reporter: 'citizen',
    confirmations: 2,
    observations: 1,
  },
  {
    category: 'garbage',
    ward: 'W06',
    title: 'Illegal dumping beside Karelibaug garden',
    description:
      'Construction debris and household waste are being dumped every night along the garden wall. The pile is now blocking the walking path.',
    status: 'in_progress',
    priority: 'normal',
    daysAgo: 5,
    reporter: 'contributor',
    confirmations: 8,
    observations: 4,
  },
  {
    category: 'water-leak',
    ward: 'W03',
    title: 'Low water pressure in Fatehgunj colony',
    description:
      'Supply has been weak for five days and the upper floors receive almost no water in the morning. Several households are buying tankers unnecessarily.',
    status: 'awaiting_information',
    priority: 'normal',
    daysAgo: 7,
    reporter: 'citizen',
    confirmations: 6,
    observations: 2,
  },
  {
    category: 'drainage',
    ward: 'W02',
    title: 'Sewage smell from roadside drain',
    description:
      'A drain near the Alkapuri shopping lane is releasing a strong smell and dark water. Shopkeepers report it worsening over the weekend.',
    status: 'acknowledged',
    priority: 'high',
    daysAgo: 1,
    reporter: 'citizen',
    confirmations: 4,
    observations: 2,
  },
  {
    category: 'streetlight',
    ward: 'W05',
    title: 'Damaged streetlight pole leaning over path',
    description:
      'A pole near the Akota community hall is leaning after a vehicle strike. The light still flickers and the base looks unstable.',
    status: 'assigned',
    priority: 'high',
    daysAgo: 2,
    reporter: 'contributor',
    confirmations: 3,
    observations: 1,
  },
  {
    category: 'stray-animals',
    ward: 'W04',
    title: 'Injured stray dog near Manjalpur market',
    description:
      'A limping stray dog has been near the market for two days. It appears to have a leg injury and is visibly distressed when people approach.',
    status: 'under_review',
    priority: 'normal',
    daysAgo: 1,
    reporter: 'citizen',
    confirmations: 3,
    observations: 2,
  },
  {
    category: 'pothole',
    ward: 'W03',
    title: 'Potholes on school route in Fatehgunj',
    description:
      'A cluster of potholes makes the school route unsafe for cycle rickshaws. The largest is roughly a foot wide and fills with water.',
    status: 'resolved_verified',
    priority: 'normal',
    daysAgo: 18,
    reporter: 'citizen',
    confirmations: 15,
    observations: 5,
  },
  {
    category: 'garbage',
    ward: 'W01',
    title: 'Waste not collected from Sayajigunj lane',
    description:
      'The collection vehicle has skipped our lane for four days. Residents have stacked bags outside the gate and the pile is growing.',
    status: 'resolved_pending_verification',
    priority: 'normal',
    daysAgo: 5,
    reporter: 'contributor',
    confirmations: 10,
    observations: 3,
  },
  {
    category: 'public-safety',
    ward: 'W04',
    title: 'Loose electric wire hanging near bus stop',
    description:
      'A wire is hanging low over the footpath beside the bus stop. It is unclear whether it is live and people are ducking under it.',
    status: 'closed',
    priority: 'urgent',
    daysAgo: 30,
    reporter: 'citizen',
    confirmations: 19,
    observations: 5,
  },
  {
    category: 'park',
    ward: 'W05',
    title: 'Lights and benches damaged in Akota garden',
    description:
      'Two benches are missing planks and the path lights at the north entrance have been broken for weeks. The garden is popular with morning walkers.',
    status: 'in_progress',
    priority: 'normal',
    daysAgo: 8,
    reporter: 'citizen',
    confirmations: 6,
    observations: 3,
    breached: true,
  },
  {
    category: 'drainage',
    ward: 'W06',
    title: 'Open drain cover at Karelibaug junction',
    description:
      'A storm drain cover has been missing for several days. A temporary barricade has fallen over and two-wheelers are at risk after dark.',
    status: 'resolved_verified',
    priority: 'high',
    daysAgo: 12,
    reporter: 'contributor',
    confirmations: 17,
    observations: 4,
  },
  {
    category: 'encroachment',
    ward: 'W02',
    title: 'Vendor stalls blocking Alkapuri footpath',
    description:
      'Stalls have expanded across most of the footpath outside the market, leaving no clear space for wheelchairs or prams. This happens every evening.',
    status: 'rejected',
    priority: 'low',
    daysAgo: 16,
    reporter: 'citizen',
    confirmations: 2,
    observations: 1,
  },
  {
    category: 'other',
    ward: 'W03',
    title: 'Abandoned vehicle blocking Fatehgunj service lane',
    description:
      'A car with flat tyres has been parked in the service lane for over two weeks. It blocks access for waste collection and emergency vehicles.',
    status: 'closed',
    priority: 'low',
    daysAgo: 40,
    reporter: 'citizen',
    confirmations: 4,
    observations: 1,
  },
  {
    category: 'water-leak',
    ward: 'W01',
    title: 'Public tap running continuously at Sayajigunj',
    description:
      'A public tap near the station approach has been running for two days. Water is pooling on the pavement and running into the drain.',
    status: 'submitted',
    priority: 'normal',
    daysAgo: 0,
    reporter: 'contributor',
    confirmations: 1,
    observations: 0,
  },
];

const CATEGORY_IMAGE: Record<string, string> = {
  pothole: '/demo/issue-pothole.svg',
  garbage: '/demo/issue-garbage.svg',
  'water-leak': '/demo/issue-water.svg',
  drainage: '/demo/issue-drainage.svg',
  streetlight: '/demo/issue-streetlight.svg',
  park: '/demo/issue-park.svg',
  'public-safety': '/demo/issue-safety.svg',
  encroachment: '/demo/issue-encroachment.svg',
  'stray-animals': '/demo/issue-stray.svg',
  other: '/demo/issue-other.svg',
};

function isoDaysAgo(days: number, extraHours = 0): Date {
  return new Date(Date.now() - days * DAY - extraHours * HOUR);
}

function jitter(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function publicCoordinates(lng: number, lat: number, seed: number): [number, number] {
  const angle = jitter(seed) * Math.PI * 2;
  const radius = 0.0005 + jitter(seed + 1) * 0.0008;
  return [
    Number((lng + Math.cos(angle) * radius).toFixed(6)),
    Number((lat + Math.sin(angle) * radius).toFixed(6)),
  ];
}

async function wipeDemo(cityId: unknown): Promise<void> {
  const userIds = await User.find({ email: new RegExp(`${DEMO_DOMAIN.replace('.', '\\.')}$`) }).distinct('_id');
  const issueIds = await Issue.find({ cityId }).distinct('_id');
  await Promise.all([
    IssueEvent.collection.deleteMany({ cityId }),
    Observation.deleteMany({ cityId }),
    Assignment.deleteMany({ cityId }),
    Follow.deleteMany({ cityId }),
    Notification.deleteMany({ cityId }),
    ModerationCase.deleteMany({ cityId }),
    AuditLog.collection.deleteMany({ cityId }),
    FeatureFlag.deleteMany({ cityId }),
    Media.deleteMany({ cityId }),
    Issue.deleteMany({ cityId }),
    Team.deleteMany({ cityId }),
    SlaPolicy.deleteMany({ cityId }),
    Category.deleteMany({ cityId }),
    Department.deleteMany({ cityId }),
    Ward.deleteMany({ cityId }),
    RefreshToken.deleteMany({ userId: { $in: userIds } }),
    User.deleteMany({ _id: { $in: userIds } }),
    Counter.deleteMany({ key: /^issue:/ }),
    City.deleteOne({ _id: cityId }),
  ]);
  if (issueIds.length > 0) {
    logger.info({ issues: issueIds.length }, 'Removed previous demo issues');
  }
}

export async function ensureDemoSeed(): Promise<{ created: boolean; summary?: Record<string, unknown> }> {
  const existing = await City.findOne({ slug: env.DEFAULT_CITY_SLUG }).lean();
  if (existing && !env.SEED_FORCE) {
    return { created: false };
  }
  if (existing) {
    await wipeDemo(existing._id);
  }

  const city = await City.create({
    name: 'Vadodara',
    slug: env.DEFAULT_CITY_SLUG,
    state: 'Gujarat',
    country: 'India',
    timezone: 'Asia/Kolkata',
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'gu', 'hi'],
    boundary: {
      type: 'Polygon',
      coordinates: [
        [
          [73.08, 22.22],
          [73.3, 22.22],
          [73.3, 22.4],
          [73.08, 22.4],
          [73.08, 22.22],
        ],
      ],
    },
    center: { type: 'Point', coordinates: [73.1812, 22.3072] },
    settings: {
      privacyRadiusMeters: 100,
      publicSuppressionThreshold: 5,
      verificationWindowDays: 7,
      allowClosedUnverified: true,
      mapDefaultZoom: 12,
      mapCenter: [73.1812, 22.3072],
      slaDemoLabel: 'CivicPulse demonstration target - not an official municipal SLA.',
      supportEmail: 'support@civicpulse.demo',
      grievanceContact: 'grievance@civicpulse.demo',
      allowAnonymousReports: true,
    },
    isActive: true,
    isDemo: true,
  });

  const departments = new Map<string, any>();
  for (const department of DEPARTMENTS) {
    const created = await Department.create({
      cityId: city._id,
      name: department.name,
      code: department.code,
      isActive: true,
      isDemo: true,
    });
    departments.set(department.code, created);
  }

  const wards = new Map<string, any>();
  for (const ward of WARD_BOUNDS) {
    const created = await Ward.create({
      cityId: city._id,
      name: ward.name,
      code: ward.code,
      zone: ward.zone,
      boundary: {
        type: 'Polygon',
        coordinates: [
          [
            [ward.west, ward.south],
            [ward.east, ward.south],
            [ward.east, ward.north],
            [ward.west, ward.north],
            [ward.west, ward.south],
          ],
        ],
      },
      isActive: true,
      isDemo: true,
    });
    wards.set(ward.code, created);
  }

  const passwordHash = await argon2.hash(env.demoUserPassword, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
  const adminPasswordHash = await argon2.hash(env.demoAdminPassword, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  const users = new Map<string, any>();
  for (const demo of DEMO_USERS) {
    const created = await User.create({
      displayName: demo.displayName,
      email: demo.email,
      passwordHash: demo.key === 'admin' ? adminPasswordHash : passwordHash,
      roles: demo.roles,
      cityId: city._id,
      departmentIds: (demo.departmentCodes ?? []).map((code) => departments.get(code)?._id).filter(Boolean),
      wardIds: (demo.wardCodes ?? []).map((code) => wards.get(code)?._id).filter(Boolean),
      preferredLanguage: 'en',
      notificationPreferences: { inApp: true, email: false, push: false },
      isVerified: demo.verified ?? false,
      isActive: true,
      consentVersion: '2026-01',
      consentedAt: new Date(),
      avatarColor: demo.color,
      contributionPoints: demo.roles.includes('community_contributor') ? 120 : 0,
      badges: demo.roles.includes('community_contributor') ? ['first-confirmations'] : [],
    });
    users.set(demo.key, created);
  }

  const slaPolicies = new Map<string, any>();
  for (const definition of CATEGORIES) {
    const department = definition.department ? departments.get(definition.department) : null;
    const policy: any = await SlaPolicy.create({
      cityId: city._id,
      name: `${definition.name} - demonstration target`,
      categoryId: null,
      priority: 'normal',
      acknowledgementMinutes: definition.ackMinutes,
      resolutionMinutes: definition.resolveMinutes,
      workingCalendar: DEFAULT_WORKING_CALENDAR,
      escalationRules: [
        { afterMinutes: definition.ackMinutes, toRole: 'supervisor', notifyRoles: ['supervisor', 'city_admin'] },
        { afterMinutes: definition.resolveMinutes, toRole: 'city_admin', notifyRoles: ['city_admin'] },
      ],
      version: 1,
      effectiveFrom: isoDaysAgo(180),
      isActive: true,
      isDemo: true,
      demoLabel: 'CivicPulse demonstration target - not an official municipal SLA.',
    } as any);
    const category = await Category.create({
      cityId: city._id,
      name: definition.name,
      nameGu: definition.nameGu,
      slug: definition.slug,
      description: definition.description,
      icon: definition.icon,
      color: definition.color,
      departmentId: department?._id ?? null,
      requiredMedia: false,
      defaultSlaPolicyId: policy._id,
      isActive: true,
      sortOrder: CATEGORIES.findIndex((item) => item.slug === definition.slug),
      isDemo: true,
    });
    policy.categoryId = category._id;
    await policy.save();
    slaPolicies.set(definition.slug, policy);
    if (department) {
      department.categoryIds = [...(department.categoryIds ?? []), category._id];
      await department.save();
    }
  }

  const teams = new Map<string, any>();
  for (const department of departments.values()) {
    const team = await Team.create({
      cityId: city._id,
      name: `${department.name} field team`,
      departmentId: department._id,
      wardIds: [...wards.values()].map((ward) => ward._id),
      memberIds: [users.get('field')?._id].filter(Boolean),
      isActive: true,
      isDemo: true,
    });
    teams.set(department.code, team);
  }

  const allCategories = await Category.find({ cityId: city._id });
  const categoryBySlug = new Map(allCategories.map((category) => [category.slug, category]));

  const createdIssues: any[] = [];
  for (let index = 0; index < ISSUES.length; index += 1) {
    const seed = ISSUES[index]!;
    const category = categoryBySlug.get(seed.category)!;
    const ward = wards.get(seed.ward)!;
    const policy = slaPolicies.get(seed.category)!;
    const department = category.departmentId ? await Department.findById(category.departmentId) : null;
    const reporter = users.get(seed.reporter)!;
    const createdAt = isoDaysAgo(seed.daysAgo, 3 + jitter(index) * 8);
    const wardRecord = WARD_BOUNDS.find((item) => item.code === seed.ward)!;
    const lng = wardRecord.west + (wardRecord.east - wardRecord.west) * (0.25 + jitter(index + 2) * 0.5);
    const lat = wardRecord.south + (wardRecord.north - wardRecord.south) * (0.25 + jitter(index + 3) * 0.5);
    const [publicLng, publicLat] = publicCoordinates(lng, lat, index + 4);

    const deadlines = computeSlaDeadlines(createdAt, {
      acknowledgementMinutes: policy.acknowledgementMinutes,
      resolutionMinutes: policy.resolutionMinutes,
      workingCalendar: DEFAULT_WORKING_CALENDAR,
    });

    const acknowledged =
      seed.status !== 'submitted' && seed.status !== 'under_review' && seed.status !== 'rejected';
    const assigned = ['assigned', 'in_progress', 'resolved_pending_verification', 'resolved_verified', 'closed', 'awaiting_information'].includes(seed.status);
    const started = ['in_progress', 'resolved_pending_verification', 'resolved_verified', 'closed'].includes(seed.status);
    const resolved = ['resolved_pending_verification', 'resolved_verified', 'closed'].includes(seed.status);
    const verified = ['resolved_verified', 'closed'].includes(seed.status);

    const acknowledgedAt = acknowledged ? new Date(createdAt.getTime() + 4 * HOUR) : null;
    const assignedAt = assigned ? new Date(createdAt.getTime() + 9 * HOUR) : null;
    const startedAt = started ? new Date(createdAt.getTime() + 26 * HOUR) : null;
    const resolvedAt = resolved ? new Date(createdAt.getTime() + (2 + index % 3) * DAY) : null;
    const verifiedAt = verified && resolvedAt ? new Date(resolvedAt.getTime() + 2 * DAY) : null;
    const closedAt = seed.status === 'closed' && verifiedAt ? new Date(verifiedAt.getTime() + DAY) : null;

    const media = await Media.create({
      cityId: city._id,
      uploadedBy: reporter._id,
      storageKey: `seed/${category.slug}-${index}.svg`,
      derivativeKeys: { public: `seed/${category.slug}-${index}.svg`, thumbnail: `seed/${category.slug}-${index}.svg` },
      originalMimeType: 'image/svg+xml',
      mimeType: 'image/svg+xml',
      sizeBytes: 24000,
      width: 1200,
      height: 800,
      checksum: `demo-${category.slug}-${index}`,
      visibility: 'public',
      moderationStatus: 'approved',
      stage: 'report',
      caption: 'Synthetic demonstration illustration',
      externalUrl: CATEGORY_IMAGE[category.slug] ?? '/demo/issue-other.svg',
      isSynthetic: true,
    });

    let completionMedia: any = null;
    if (resolved) {
      completionMedia = await Media.create({
        cityId: city._id,
        uploadedBy: users.get('field')!._id,
        storageKey: `seed/completed-${index}.svg`,
        derivativeKeys: { public: `seed/completed-${index}.svg`, thumbnail: `seed/completed-${index}.svg` },
        originalMimeType: 'image/svg+xml',
        mimeType: 'image/svg+xml',
        sizeBytes: 22000,
        width: 1200,
        height: 800,
        checksum: `demo-completed-${index}`,
        visibility: 'public',
        moderationStatus: 'approved',
        stage: 'completion',
        caption: 'Synthetic completion evidence illustration',
        externalUrl: '/demo/resolved.svg',
        isSynthetic: true,
      });
    }

    const acknowledgementDueAt = deadlines.acknowledgementDueAt;
    const resolutionDueAt = deadlines.resolutionDueAt;
    const breach = Boolean(seed.breached) || (resolvedAt ? resolvedAt > resolutionDueAt : false) || (!resolved && resolutionDueAt < new Date());

    const issue = await Issue.create({
      referenceCode: `CP-VAD-${String(await nextSequence('issue:VAD')).padStart(6, '0')}`,
      cityId: city._id,
      wardId: ward._id,
      categoryId: category._id,
      reporterId: reporter._id,
      reporterAnonymous: false,
      title: seed.title,
      description: seed.description,
      descriptionPublic: seed.description,
      status: seed.status,
      priority: seed.priority,
      priorityReason: seed.priority === 'urgent' ? 'Potential immediate public safety impact.' : null,
      location: { type: 'Point', coordinates: [Number(lng.toFixed(6)), Number(lat.toFixed(6))] },
      publicLocation: { type: 'Point', coordinates: [publicLng, publicLat] },
      locationSource: index % 3 === 0 ? 'gps' : 'map_pin',
      landmark: ward.name,
      crossStreet: null,
      accessibilityImpact: seed.category === 'pothole' || seed.category === 'public-safety',
      isRecurring: seed.reopened ?? false,
      mediaIds: [media._id],
      completionMediaIds: completionMedia ? [completionMedia._id] : [],
      assignedDepartmentId: department?._id ?? null,
      assignedTeamId: department ? teams.get(department.code)?._id ?? null : null,
      assignedTo: assigned ? users.get('field')!._id : null,
      sla: {
        policyId: policy._id,
        policyName: policy.name,
        policyVersion: 1,
        acknowledgementMinutes: policy.acknowledgementMinutes,
        resolutionMinutes: policy.resolutionMinutes,
        workingCalendar: DEFAULT_WORKING_CALENDAR,
        escalationRules: policy.escalationRules,
        acknowledgementDueAt,
        resolutionDueAt,
        acknowledgementMetAt: acknowledgedAt && acknowledgedAt <= acknowledgementDueAt ? acknowledgedAt : null,
        resolutionMetAt: resolvedAt && resolvedAt <= resolutionDueAt ? resolvedAt : null,
        acknowledgementBreachedAt: acknowledgedAt && acknowledgedAt > acknowledgementDueAt ? acknowledgedAt : null,
        resolutionBreachedAt: breach ? (resolvedAt ?? new Date()) : null,
        escalatedLevel: breach ? 1 : 0,
        lastEscalatedAt: breach ? new Date() : null,
        pausedAt: null,
        pauseReason: null,
        demoLabel: 'CivicPulse demonstration target - not an official municipal SLA.',
      },
      verification: {
        citizenConfirmed: verified ? Math.max(3, seed.confirmations) : seed.status === 'resolved_pending_verification' ? 2 : 0,
        citizenChallenged: seed.reopened ? 2 : 0,
        reporterConfirmed: verified,
        windowEndsAt:
          seed.status === 'resolved_pending_verification'
            ? new Date(Date.now() + 5 * DAY)
            : resolvedAt
              ? new Date(resolvedAt.getTime() + 7 * DAY)
              : null,
        supervisorVerifiedBy: verified ? users.get('supervisor')!._id : null,
        supervisorVerifiedAt: verifiedAt,
        outcome: verified ? 'citizen_verified' : seed.reopened ? 'challenged' : 'pending',
      },
      moderationStatus: 'visible',
      observationCount: seed.observations,
      confirmationCount: seed.confirmations,
      followCount: Math.max(1, Math.round(seed.confirmations / 3)),
      reopenCount: seed.reopened ? 1 : 0,
      version: 2,
      submittedAt: createdAt,
      clientSubmittedAt: createdAt,
      consentVersion: '2026-01',
      consentAcceptedAt: createdAt,
      acknowledgedAt,
      firstActionAt: acknowledgedAt,
      resolvedAt,
      verifiedAt,
      closedAt,
      reopenedAt: seed.reopened ? new Date(Date.now() - 2 * DAY) : null,
      lastActivityAt: closedAt ?? verifiedAt ?? resolvedAt ?? acknowledgedAt ?? createdAt,
      source: 'seed',
      isSynthetic: true,
    });

    await media.updateOne({ _id: media._id }, { $set: { issueId: issue._id } });
    if (completionMedia) {
      await completionMedia.updateOne({ _id: completionMedia._id }, { $set: { issueId: issue._id } });
    }

    const events: any[] = [
      {
        issueId: issue._id,
        cityId: city._id,
        eventType: 'created',
        toStatus: 'submitted',
        actorId: reporter._id,
        actorRole: reporter.roles[0],
        actorDisplayName: reporter.displayName,
        publicNote: 'Report submitted with photo and location.',
        source: 'citizen',
        evidenceIds: [media._id],
        createdAt,
      },
    ];

    if (seed.status !== 'submitted') {
      if (seed.status === 'rejected') {
        events.push({
          issueId: issue._id,
          cityId: city._id,
          eventType: 'status_changed',
          fromStatus: 'submitted',
          toStatus: 'rejected',
          actorId: users.get('operator')!._id,
          actorRole: 'department_operator',
          actorDisplayName: users.get('operator')!.displayName,
          publicNote:
            'This report was reviewed and closed because the described obstruction is within a designated vending zone. The reporter may appeal.',
          internalNote: 'Verified against the evening vending schedule.',
          reasonCode: 'NOT_A_VIOLATION',
          source: 'operator',
          createdAt: new Date(createdAt.getTime() + 8 * HOUR),
        });
      } else {
        events.push({
          issueId: issue._id,
          cityId: city._id,
          eventType: 'status_changed',
          fromStatus: 'submitted',
          toStatus: 'under_review',
          actorId: users.get('operator')!._id,
          actorRole: 'department_operator',
          actorDisplayName: users.get('operator')!.displayName,
          publicNote: 'The report is being reviewed by the responsible department.',
          source: 'operator',
          createdAt: new Date(createdAt.getTime() + 2 * HOUR),
        });
      }
    }
    if (acknowledgedAt) {
      events.push({
        issueId: issue._id,
        cityId: city._id,
        eventType: 'acknowledged',
        fromStatus: 'under_review',
        toStatus: 'acknowledged',
        actorId: users.get('operator')!._id,
        actorRole: 'department_operator',
        actorDisplayName: users.get('operator')!.displayName,
        publicNote: 'The department acknowledged this report and will assess the site.',
        source: 'operator',
        createdAt: acknowledgedAt,
      });
    }
    if (assignedAt) {
      events.push({
        issueId: issue._id,
        cityId: city._id,
        eventType: 'assigned',
        fromStatus: 'acknowledged',
        toStatus: 'assigned',
        actorId: users.get('operator')!._id,
        actorRole: 'department_operator',
        actorDisplayName: users.get('operator')!.displayName,
        publicNote: `Assigned to the ${department?.name ?? 'responsible'} field team.`,
        source: 'operator',
        createdAt: assignedAt,
      });
    }
    if (startedAt) {
      events.push({
        issueId: issue._id,
        cityId: city._id,
        eventType: 'work_started',
        fromStatus: 'assigned',
        toStatus: 'in_progress',
        actorId: users.get('field')!._id,
        actorRole: 'field_worker',
        actorDisplayName: users.get('field')!.displayName,
        publicNote: 'The field team started work at the site.',
        source: 'field_worker',
        createdAt: startedAt,
      });
    }
    if (resolvedAt) {
      events.push({
        issueId: issue._id,
        cityId: city._id,
        eventType: 'resolution_submitted',
        fromStatus: 'in_progress',
        toStatus: 'resolved_pending_verification',
        actorId: users.get('field')!._id,
        actorRole: 'field_worker',
        actorDisplayName: users.get('field')!.displayName,
        publicNote: 'Work is complete and completion evidence has been uploaded. Nearby residents can confirm or challenge the resolution.',
        source: 'field_worker',
        evidenceIds: completionMedia ? [completionMedia._id] : [],
        createdAt: resolvedAt,
      });
    }
    if (verifiedAt) {
      events.push({
        issueId: issue._id,
        cityId: city._id,
        eventType: 'resolution_confirmed',
        fromStatus: 'resolved_pending_verification',
        toStatus: 'resolved_verified',
        actorId: users.get('supervisor')!._id,
        actorRole: 'supervisor',
        actorDisplayName: users.get('supervisor')!.displayName,
        publicNote: 'Nearby residents confirmed the resolution and a supervisor verified the evidence.',
        source: 'operator',
        createdAt: verifiedAt,
      });
    }
    if (closedAt) {
      events.push({
        issueId: issue._id,
        cityId: city._id,
        eventType: 'status_changed',
        fromStatus: 'resolved_verified',
        toStatus: 'closed',
        actorId: users.get('supervisor')!._id,
        actorRole: 'supervisor',
        actorDisplayName: users.get('supervisor')!.displayName,
        publicNote: 'The verification window closed and the case is complete.',
        source: 'operator',
        createdAt: closedAt,
      });
    }
    if (seed.reopened) {
      events.push({
        issueId: issue._id,
        cityId: city._id,
        eventType: 'reopened',
        fromStatus: 'resolved_pending_verification',
        toStatus: 'reopened',
        actorId: users.get('citizen')!._id,
        actorRole: 'citizen',
        actorDisplayName: users.get('citizen')!.displayName,
        publicNote: 'A nearby resident challenged the resolution: the footpath is still blocked.',
        reasonCode: 'STILL_PRESENT',
        source: 'citizen',
        createdAt: new Date(Date.now() - 2 * DAY),
      });
    }
    if (seed.status === 'awaiting_information') {
      events.push({
        issueId: issue._id,
        cityId: city._id,
        eventType: 'status_changed',
        fromStatus: 'acknowledged',
        toStatus: 'awaiting_information',
        actorId: users.get('operator')!._id,
        actorRole: 'department_operator',
        actorDisplayName: users.get('operator')!.displayName,
        publicNote: 'The department needs the building or flat number to locate the affected supply line.',
        source: 'operator',
        createdAt: new Date(createdAt.getTime() + 18 * HOUR),
      });
    }
    await IssueEvent.insertMany(events);

    if (assigned) {
      const assignment = await Assignment.create({
        issueId: issue._id,
        cityId: city._id,
        departmentId: department?._id,
        teamId: department ? teams.get(department.code)?._id ?? null : null,
        assigneeId: users.get('field')!._id,
        assignedBy: users.get('operator')!._id,
        status: verified ? 'completed' : started ? 'in_progress' : 'pending',
        note: 'Please inspect the site and upload before/after evidence.',
        acceptedAt: assignedAt,
        startedAt,
        completedAt: resolvedAt,
        isSynthetic: true,
      });
      await issue.updateOne({ _id: issue._id }, { $set: { assignmentId: assignment._id } });
    }

    const observerKeys = ['contributor', 'citizen', 'field', 'supervisor'];
    for (let observation = 0; observation < Math.min(seed.observations, 5); observation += 1) {
      const observerKey = observerKeys[(index + observation) % observerKeys.length] ?? 'citizen';
      const observer = users.get(observerKey)!;
      const type =
        observation === 0
          ? 'confirm'
          : observation === 1
            ? 'additional_context'
            : observation === 2
              ? 'still_present'
              : 'confirm';
      await Observation.create({
        issueId: issue._id,
        cityId: city._id,
        userId: observer._id,
        type,
        description:
          type === 'additional_context'
            ? 'I passed this location this morning and the problem is still present. It affects pedestrians and cyclists most.'
            : type === 'still_present'
              ? 'Still unresolved as of my last visit.'
              : null,
        mediaIds: [],
        isVerifiedContributor: observer.roles.includes('community_contributor'),
        moderationStatus: 'visible',
        isSynthetic: true,
      });
    }

    for (let follow = 0; follow < Math.min(4, Math.ceil(seed.confirmations / 4)); follow += 1) {
      const follower = users.get(['citizen', 'contributor', 'field', 'supervisor'][follow]!)!;
      await Follow.updateOne(
        { userId: follower._id, issueId: issue._id },
        { $setOnInsert: { cityId: city._id, createdAt } },
        { upsert: true },
      );
    }

    createdIssues.push(issue);
  }

  const citizen = users.get('citizen')!;
  const contributor = users.get('contributor')!;
  const admin = users.get('admin')!;
  const notifications = [
    {
      userId: citizen._id,
      type: 'report_received',
      title: 'Report received',
      body: 'Your pothole report near Sayajigunj bus stop was received. Reference CP-VAD-000001.',
      issueId: createdIssues[0]!._id,
      readAt: null,
    },
    {
      userId: citizen._id,
      type: 'verification_requested',
      title: 'Can you verify this fix?',
      body: 'The Alkapuri market bin area has been cleaned. Please confirm whether the issue is resolved.',
      issueId: createdIssues[1]!._id,
      readAt: null,
    },
    {
      userId: citizen._id,
      type: 'issue_resolved',
      title: 'Resolution verified',
      body: 'The broken swing in Alkapuri park was repaired and verified by the community.',
      issueId: createdIssues[5]!._id,
      readAt: new Date(Date.now() - DAY),
    },
    {
      userId: contributor._id,
      type: 'neighbourhood_update',
      title: 'Issue near you needs a second look',
      body: 'A water leak in Akota has been acknowledged. Add context if you are nearby.',
      issueId: createdIssues[2]!._id,
      readAt: null,
    },
    {
      userId: admin._id,
      type: 'sla_escalation',
      title: 'SLA target breached',
      body: 'An in-progress park maintenance case in Akota has passed its demonstration resolution target.',
      issueId: createdIssues[17]!._id,
      readAt: null,
    },
  ];
  for (const notification of notifications) {
    await Notification.create({
      ...notification,
      cityId: city._id,
      data: { issueId: String(notification.issueId) },
      deliveryChannels: ['in_app'],
      deliveryStatus: 'sent',
      isSynthetic: true,
    });
  }

  await ModerationCase.create({
    cityId: city._id,
    issueId: createdIssues[19]!._id,
    targetType: 'issue',
    targetId: String(createdIssues[19]!._id),
    reportedBy: contributor._id,
    reason: 'misinformation',
    details: 'The report may describe a permitted vending zone. Please review the boundaries.',
    status: 'open',
    isSynthetic: true,
  });

  const flags = [
    { key: 'public_analytics', name: 'Public ward analytics', enabled: true, isPublic: true },
    { key: 'community_observations', name: 'Community observations', enabled: true, isPublic: true },
    { key: 'resolution_verification', name: 'Citizen resolution verification', enabled: true, isPublic: true },
    { key: 'ai_classification', name: 'AI category suggestions', enabled: false, isPublic: false },
  ];
  for (const flag of flags) {
    await FeatureFlag.create({ ...flag, cityId: city._id, description: 'Synthetic demonstration configuration.' });
  }

  await AuditLog.create({
    actorId: admin._id,
    actorRole: 'city_admin',
    cityId: city._id,
    action: 'demo.seeded',
    resourceType: 'City',
    resourceId: String(city._id),
    afterSummary: { issues: createdIssues.length, users: DEMO_USERS.length },
  });

  const summary = {
    city: city.name,
    wards: wards.size,
    departments: departments.size,
    categories: allCategories.length,
    users: DEMO_USERS.length,
    issues: createdIssues.length,
    demoAccounts: DEMO_USERS.map((user) => ({
      email: user.email,
      roles: user.roles,
      password: user.key === 'admin' ? env.demoAdminPassword : env.demoUserPassword,
    })),
  };
  logger.info({ summary }, 'Synthetic CivicPulse demo data seeded');
  return { created: true, summary };
}
