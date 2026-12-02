import mongoose from 'mongoose';
import argon2 from 'argon2';
import type { AuthUser } from '../../types/express';
import { env } from '../../config/env';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/AppError';
import { hashToken, randomToken } from '../../common/utils/crypto';
import { slugify } from '../../common/utils/sanitize';
import { ACTIVE_OPERATIONAL_STATUSES } from '../../domain/issueWorkflow';
import {
  AuditLog,
  Category,
  City,
  Department,
  FeatureFlag,
  Integration,
  Issue,
  ModerationCase,
  SlaPolicy,
  Team,
  User,
  Ward,
} from '../../models';
import { revokeAllRefreshTokens } from '../auth/token.service';
import { sendMail, staffInviteEmail } from '../../services/mailer.service';
import { recordUserAudit } from '../../services/audit.service';
import { toCategoryDto, toWardDto } from '../public/public.mapper';
import { actOnModerationCase, listModerationCases, moderationSummary } from '../moderation/moderation.service';

const ARGON_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

function isPlatformAdmin(user: AuthUser): boolean {
  return user.roles.includes('platform_admin');
}

function assertAdmin(user: AuthUser): void {
  if (!isPlatformAdmin(user) && !user.roles.includes('city_admin')) {
    throw new ForbiddenError('Administrator access is required.');
  }
}

function cityIdFor(user: AuthUser, requested?: string | null): string {
  if (isPlatformAdmin(user) && requested) return requested;
  if (isPlatformAdmin(user) && !requested) return user.cityId;
  if (requested && requested !== user.cityId) throw new ForbiddenError('You can only manage your own city.');
  return user.cityId;
}

async function ensureCity(cityId: string) {
  const city = await City.findById(cityId);
  if (!city) throw new NotFoundError('City');
  return city;
}

async function ensureDepartmentInCity(cityId: string, departmentId: string) {
  const department = await Department.findOne({ _id: departmentId, cityId }).lean();
  if (!department) throw new ValidationError('The selected department does not belong to this city.');
  return department;
}

async function ensureWardsInCity(cityId: string, wardIds: string[]) {
  if (wardIds.length === 0) return;
  const count = await Ward.countDocuments({ _id: { $in: wardIds }, cityId });
  if (count !== new Set(wardIds).size) throw new ValidationError('One or more wards do not belong to this city.');
}

async function ensureCategoriesInCity(cityId: string, categoryIds: string[]) {
  if (categoryIds.length === 0) return;
  const count = await Category.countDocuments({ _id: { $in: categoryIds }, cityId });
  if (count !== new Set(categoryIds).size) throw new ValidationError('One or more categories do not belong to this city.');
}

function polygon(boundary: { type: 'Polygon'; coordinates: number[][][] }) {
  return { type: 'Polygon' as const, coordinates: boundary.coordinates };
}

export async function listAdminCities(user: AuthUser) {
  assertAdmin(user);
  const filter = isPlatformAdmin(user) ? {} : { _id: user.cityId };
  const cities = await City.find(filter).sort({ name: 1 }).lean();
  return cities.map((city) => ({
    id: String(city._id),
    name: city.name,
    slug: city.slug,
    state: city.state,
    country: city.country,
    timezone: city.timezone,
    defaultLanguage: city.defaultLanguage,
    supportedLanguages: city.supportedLanguages,
    center: city.center,
    boundary: city.boundary,
    settings: city.settings,
    isActive: city.isActive,
    isDemo: city.isDemo,
    createdAt: city.createdAt,
    updatedAt: city.updatedAt,
  }));
}

export async function createAdminCity(user: AuthUser, input: Record<string, any>) {
  if (!isPlatformAdmin(user)) throw new ForbiddenError('Only a platform administrator can create cities.');
  const slug = slugify(input.slug ?? input.name);
  const exists = await City.findOne({ slug }).select('_id').lean();
  if (exists) throw new ConflictError('A city with that slug already exists.', 'CITY_EXISTS');
  const city = await City.create({
    name: input.name,
    slug,
    state: input.state,
    country: input.country,
    timezone: input.timezone,
    defaultLanguage: input.defaultLanguage,
    supportedLanguages: input.supportedLanguages,
    boundary: polygon(input.boundary),
    center: { type: 'Point', coordinates: input.center },
    settings: {
      ...(input.settings ?? {}),
      mapCenter: input.settings?.mapCenter ?? input.center,
    },
    isActive: input.isActive,
    isDemo: input.isDemo,
  });
  await recordUserAudit(user, {
    action: 'admin.city.created',
    resourceType: 'City',
    resourceId: String(city._id),
    cityId: String(city._id),
    afterSummary: { name: city.name, slug: city.slug },
  });
  return { id: String(city._id), slug: city.slug, name: city.name };
}

export async function updateAdminCity(user: AuthUser, cityId: string, input: Record<string, any>) {
  assertAdmin(user);
  if (!isPlatformAdmin(user) && cityId !== user.cityId) throw new ForbiddenError();
  const city = await ensureCity(cityId);
  const before = { name: city.name, isActive: city.isActive };
  if (input.name !== undefined) city.name = input.name;
  if (input.state !== undefined) city.state = input.state;
  if (input.country !== undefined) city.country = input.country;
  if (input.timezone !== undefined) city.timezone = input.timezone;
  if (input.defaultLanguage !== undefined) city.defaultLanguage = input.defaultLanguage;
  if (input.supportedLanguages !== undefined) city.supportedLanguages = input.supportedLanguages;
  if (input.boundary !== undefined) city.boundary = polygon(input.boundary) as never;
  if (input.center !== undefined) city.center = { type: 'Point', coordinates: input.center } as never;
  if (input.isActive !== undefined) city.isActive = input.isActive;
  if (input.settings !== undefined) {
    city.settings = { ...(city.settings ?? {}), ...input.settings } as never;
    if (input.settings.mapCenter) city.settings.mapCenter = input.settings.mapCenter as never;
  }
  await city.save();
  await recordUserAudit(user, {
    action: 'admin.city.updated',
    resourceType: 'City',
    resourceId: cityId,
    cityId,
    beforeSummary: before,
    afterSummary: { name: city.name, isActive: city.isActive },
  });
  return { id: cityId, name: city.name };
}

export async function deactivateAdminCity(user: AuthUser, cityId: string) {
  if (!isPlatformAdmin(user)) throw new ForbiddenError('Only a platform administrator can deactivate cities.');
  const city = await ensureCity(cityId);
  city.isActive = false;
  await city.save();
  await recordUserAudit(user, {
    action: 'admin.city.deactivated',
    resourceType: 'City',
    resourceId: cityId,
    cityId,
  });
  return { message: 'City deactivated. Existing records are preserved for audit.' };
}

export async function listAdminWards(user: AuthUser, includeInactive: boolean) {
  assertAdmin(user);
  const wards = await Ward.find({ cityId: user.cityId, ...(includeInactive ? {} : { isActive: true }) })
    .sort({ name: 1 })
    .lean();
  return wards.map((ward) => ({
    ...toWardDto(ward),
    boundary: ward.boundary,
    departmentIds: (ward.departmentIds ?? []).map(String),
    isActive: ward.isActive,
  }));
}

export async function createAdminWard(user: AuthUser, input: Record<string, any>) {
  assertAdmin(user);
  const cityId = cityIdFor(user);
  await ensureCity(cityId);
  const code = String(input.code).trim().toUpperCase();
  const exists = await Ward.findOne({ cityId, code }).select('_id').lean();
  if (exists) throw new ConflictError('A ward with that code already exists in this city.', 'WARD_EXISTS');
  await ensureWardsInCity(cityId, []);
  const ward = await Ward.create({
    cityId,
    name: input.name,
    code,
    zone: input.zone ?? null,
    boundary: polygon(input.boundary),
    departmentIds: input.departmentIds ?? [],
    isActive: input.isActive,
    isDemo: true,
  });
  await recordUserAudit(user, {
    action: 'admin.ward.created',
    resourceType: 'Ward',
    resourceId: String(ward._id),
    cityId,
    afterSummary: { name: ward.name, code: ward.code },
  });
  return { id: String(ward._id), name: ward.name, code: ward.code };
}

export async function updateAdminWard(user: AuthUser, wardId: string, input: Record<string, any>) {
  assertAdmin(user);
  const ward = await Ward.findOne({ _id: wardId, cityId: user.cityId });
  if (!ward) throw new NotFoundError('Ward');
  if (input.name !== undefined) ward.name = input.name;
  if (input.code !== undefined) ward.code = String(input.code).toUpperCase();
  if (input.zone !== undefined) ward.zone = input.zone;
  if (input.boundary !== undefined) ward.boundary = polygon(input.boundary) as never;
  if (input.departmentIds !== undefined) ward.departmentIds = input.departmentIds as never;
  if (input.isActive !== undefined) ward.isActive = input.isActive;
  await ward.save();
  await recordUserAudit(user, {
    action: 'admin.ward.updated',
    resourceType: 'Ward',
    resourceId: wardId,
    cityId: user.cityId,
    afterSummary: { name: ward.name, isActive: ward.isActive },
  });
  return { id: wardId, name: ward.name };
}

export async function deactivateAdminWard(user: AuthUser, wardId: string) {
  assertAdmin(user);
  const ward = await Ward.findOneAndUpdate({ _id: wardId, cityId: user.cityId }, { $set: { isActive: false } }, { new: true });
  if (!ward) throw new NotFoundError('Ward');
  await recordUserAudit(user, {
    action: 'admin.ward.deactivated',
    resourceType: 'Ward',
    resourceId: wardId,
    cityId: user.cityId,
  });
  return { message: 'Ward deactivated.' };
}

export async function listAdminDepartments(user: AuthUser, includeInactive: boolean) {
  assertAdmin(user);
  const departments = await Department.find({ cityId: user.cityId, ...(includeInactive ? {} : { isActive: true }) })
    .sort({ name: 1 })
    .lean();
  const counts = await Category.aggregate([
    { $match: { cityId: new mongoose.Types.ObjectId(user.cityId), departmentId: { $ne: null } } },
    { $group: { _id: '$departmentId', count: { $sum: 1 } } },
  ]);
  const byDepartment = new Map(counts.map((row) => [String(row._id), Number(row.count ?? 0)]));
  return departments.map((department) => ({
    id: String(department._id),
    name: department.name,
    code: department.code,
    categoryIds: (department.categoryIds ?? []).map(String),
    wardIds: (department.wardIds ?? []).map(String),
    contactEmail: department.contactConfig?.email ?? null,
    isActive: department.isActive,
    categoryCount: byDepartment.get(String(department._id)) ?? 0,
  }));
}

export async function createAdminDepartment(user: AuthUser, input: Record<string, any>) {
  assertAdmin(user);
  const cityId = cityIdFor(user);
  const code = String(input.code).trim().toUpperCase();
  const exists = await Department.findOne({ cityId, code }).select('_id').lean();
  if (exists) throw new ConflictError('A department with that code already exists.', 'DEPARTMENT_EXISTS');
  await ensureCategoriesInCity(cityId, input.categoryIds ?? []);
  await ensureWardsInCity(cityId, input.wardIds ?? []);
  const department = await Department.create({
    cityId,
    name: input.name,
    code,
    categoryIds: input.categoryIds ?? [],
    wardIds: input.wardIds ?? [],
    contactConfig: input.contactConfig ?? {},
    isActive: input.isActive,
    isDemo: true,
  });
  if ((input.categoryIds ?? []).length > 0) {
    await Category.updateMany(
      { _id: { $in: input.categoryIds }, cityId },
      { $set: { departmentId: department._id } },
    );
  }
  await recordUserAudit(user, {
    action: 'admin.department.created',
    resourceType: 'Department',
    resourceId: String(department._id),
    cityId,
    afterSummary: { name: department.name, code: department.code },
  });
  return { id: String(department._id), name: department.name, code: department.code };
}

export async function updateAdminDepartment(user: AuthUser, departmentId: string, input: Record<string, any>) {
  assertAdmin(user);
  const department = await Department.findOne({ _id: departmentId, cityId: user.cityId });
  if (!department) throw new NotFoundError('Department');
  if (input.categoryIds) await ensureCategoriesInCity(user.cityId, input.categoryIds);
  if (input.wardIds) await ensureWardsInCity(user.cityId, input.wardIds);
  if (input.name !== undefined) department.name = input.name;
  if (input.code !== undefined) department.code = String(input.code).toUpperCase();
  if (input.categoryIds !== undefined) department.categoryIds = input.categoryIds as never;
  if (input.wardIds !== undefined) department.wardIds = input.wardIds as never;
  if (input.contactConfig !== undefined) department.contactConfig = input.contactConfig as never;
  if (input.isActive !== undefined) department.isActive = input.isActive;
  await department.save();
  if (input.categoryIds) {
    await Category.updateMany(
      { _id: { $in: input.categoryIds }, cityId: user.cityId },
      { $set: { departmentId: department._id } },
    );
  }
  await recordUserAudit(user, {
    action: 'admin.department.updated',
    resourceType: 'Department',
    resourceId: departmentId,
    cityId: user.cityId,
    afterSummary: { name: department.name, isActive: department.isActive },
  });
  return { id: departmentId, name: department.name };
}

export async function deactivateAdminDepartment(user: AuthUser, departmentId: string) {
  assertAdmin(user);
  const department = await Department.findOneAndUpdate(
    { _id: departmentId, cityId: user.cityId },
    { $set: { isActive: false } },
    { new: true },
  );
  if (!department) throw new NotFoundError('Department');
  await recordUserAudit(user, {
    action: 'admin.department.deactivated',
    resourceType: 'Department',
    resourceId: departmentId,
    cityId: user.cityId,
  });
  return { message: 'Department deactivated. Existing cases remain assigned for audit.' };
}

export async function listAdminCategories(user: AuthUser, includeInactive: boolean) {
  assertAdmin(user);
  const categories = await Category.find({ cityId: user.cityId, ...(includeInactive ? {} : { isActive: true }) })
    .sort({ sortOrder: 1, name: 1 })
    .lean();
  return categories.map((category) => ({
    ...toCategoryDto(category),
    nameHi: category.nameHi ?? null,
    parentId: category.parentId ? String(category.parentId) : null,
  }));
}

export async function createAdminCategory(user: AuthUser, input: Record<string, any>) {
  assertAdmin(user);
  const cityId = cityIdFor(user);
  const slug = slugify(input.slug ?? input.name);
  const exists = await Category.findOne({ cityId, slug }).select('_id').lean();
  if (exists) throw new ConflictError('A category with that slug already exists.', 'CATEGORY_EXISTS');
  if (input.departmentId) await ensureDepartmentInCity(cityId, input.departmentId);
  if (input.parentId) {
    const parent = await Category.findOne({ _id: input.parentId, cityId }).select('_id').lean();
    if (!parent) throw new ValidationError('The parent category is not available.');
  }
  const category = await Category.create({
    cityId,
    name: input.name,
    nameGu: input.nameGu ?? null,
    nameHi: input.nameHi ?? null,
    slug,
    description: input.description ?? null,
    icon: input.icon,
    color: input.color,
    parentId: input.parentId ?? null,
    departmentId: input.departmentId ?? null,
    requiredMedia: input.requiredMedia,
    defaultSlaPolicyId: input.defaultSlaPolicyId ?? null,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
    isDemo: true,
  });
  await recordUserAudit(user, {
    action: 'admin.category.created',
    resourceType: 'Category',
    resourceId: String(category._id),
    cityId,
    afterSummary: { name: category.name, slug: category.slug },
  });
  return toCategoryDto(category);
}

export async function updateAdminCategory(user: AuthUser, categoryId: string, input: Record<string, any>) {
  assertAdmin(user);
  const category = await Category.findOne({ _id: categoryId, cityId: user.cityId });
  if (!category) throw new NotFoundError('Category');
  if (input.departmentId) await ensureDepartmentInCity(user.cityId, input.departmentId);
  if (input.slug !== undefined) category.slug = slugify(input.slug);
  if (input.name !== undefined) category.name = input.name;
  if (input.nameGu !== undefined) category.nameGu = input.nameGu;
  if (input.nameHi !== undefined) category.nameHi = input.nameHi;
  if (input.description !== undefined) category.description = input.description;
  if (input.icon !== undefined) category.icon = input.icon;
  if (input.color !== undefined) category.color = input.color;
  if (input.parentId !== undefined) category.parentId = input.parentId as never;
  if (input.departmentId !== undefined) category.departmentId = input.departmentId as never;
  if (input.requiredMedia !== undefined) category.requiredMedia = input.requiredMedia;
  if (input.defaultSlaPolicyId !== undefined) category.defaultSlaPolicyId = input.defaultSlaPolicyId as never;
  if (input.sortOrder !== undefined) category.sortOrder = input.sortOrder;
  if (input.isActive !== undefined) category.isActive = input.isActive;
  await category.save();
  await recordUserAudit(user, {
    action: 'admin.category.updated',
    resourceType: 'Category',
    resourceId: categoryId,
    cityId: user.cityId,
    afterSummary: { name: category.name, isActive: category.isActive },
  });
  return toCategoryDto(category);
}

export async function deactivateAdminCategory(user: AuthUser, categoryId: string) {
  assertAdmin(user);
  const category = await Category.findOneAndUpdate(
    { _id: categoryId, cityId: user.cityId },
    { $set: { isActive: false } },
    { new: true },
  );
  if (!category) throw new NotFoundError('Category');
  await recordUserAudit(user, {
    action: 'admin.category.deactivated',
    resourceType: 'Category',
    resourceId: categoryId,
    cityId: user.cityId,
  });
  return { message: 'Category deactivated. Existing reports are unchanged.' };
}

export async function listAdminTeams(user: AuthUser, includeInactive: boolean) {
  assertAdmin(user);
  const teams = await Team.find({ cityId: user.cityId, ...(includeInactive ? {} : { isActive: true }) })
    .sort({ name: 1 })
    .lean();
  return teams.map((team) => ({
    id: String(team._id),
    name: team.name,
    departmentId: String(team.departmentId),
    wardIds: (team.wardIds ?? []).map(String),
    memberIds: (team.memberIds ?? []).map(String),
    memberCount: (team.memberIds ?? []).length,
    isActive: team.isActive,
  }));
}

export async function createAdminTeam(user: AuthUser, input: Record<string, any>) {
  assertAdmin(user);
  const cityId = cityIdFor(user);
  await ensureDepartmentInCity(cityId, input.departmentId);
  await ensureWardsInCity(cityId, input.wardIds ?? []);
  const members = input.memberIds ?? [];
  if (members.length > 0) {
    const count = await User.countDocuments({ _id: { $in: members }, cityId, isActive: true });
    if (count !== new Set(members).size) throw new ValidationError('One or more team members are not active staff in this city.');
  }
  const team = await Team.create({
    cityId,
    name: input.name,
    departmentId: input.departmentId,
    wardIds: input.wardIds ?? [],
    memberIds: members,
    isActive: input.isActive,
    isDemo: true,
  });
  await recordUserAudit(user, {
    action: 'admin.team.created',
    resourceType: 'Team',
    resourceId: String(team._id),
    cityId,
    afterSummary: { name: team.name, departmentId: String(team.departmentId) },
  });
  return { id: String(team._id), name: team.name };
}

export async function updateAdminTeam(user: AuthUser, teamId: string, input: Record<string, any>) {
  assertAdmin(user);
  const team = await Team.findOne({ _id: teamId, cityId: user.cityId });
  if (!team) throw new NotFoundError('Team');
  if (input.departmentId) await ensureDepartmentInCity(user.cityId, input.departmentId);
  if (input.wardIds) await ensureWardsInCity(user.cityId, input.wardIds);
  if (input.memberIds) {
    const count = await User.countDocuments({ _id: { $in: input.memberIds }, cityId: user.cityId, isActive: true });
    if (count !== new Set(input.memberIds).size) throw new ValidationError('One or more team members are not active staff in this city.');
    team.memberIds = input.memberIds as never;
  }
  if (input.name !== undefined) team.name = input.name;
  if (input.departmentId !== undefined) team.departmentId = input.departmentId as never;
  if (input.wardIds !== undefined) team.wardIds = input.wardIds as never;
  if (input.isActive !== undefined) team.isActive = input.isActive;
  await team.save();
  await recordUserAudit(user, {
    action: 'admin.team.updated',
    resourceType: 'Team',
    resourceId: teamId,
    cityId: user.cityId,
    afterSummary: { name: team.name, isActive: team.isActive },
  });
  return { id: teamId, name: team.name };
}

export async function deactivateAdminTeam(user: AuthUser, teamId: string) {
  assertAdmin(user);
  const team = await Team.findOneAndUpdate({ _id: teamId, cityId: user.cityId }, { $set: { isActive: false } }, { new: true });
  if (!team) throw new NotFoundError('Team');
  await recordUserAudit(user, {
    action: 'admin.team.deactivated',
    resourceType: 'Team',
    resourceId: teamId,
    cityId: user.cityId,
  });
  return { message: 'Team deactivated.' };
}

export async function listAdminSlaPolicies(user: AuthUser, includeInactive: boolean) {
  assertAdmin(user);
  const policies = await SlaPolicy.find({ cityId: user.cityId, ...(includeInactive ? {} : { isActive: true }) })
    .sort({ priority: 1, name: 1 })
    .lean();
  return policies.map((policy) => ({
    id: String(policy._id),
    name: policy.name,
    categoryId: policy.categoryId ? String(policy.categoryId) : null,
    priority: policy.priority,
    acknowledgementMinutes: policy.acknowledgementMinutes,
    resolutionMinutes: policy.resolutionMinutes,
    workingCalendar: policy.workingCalendar,
    pauseRules: policy.pauseRules,
    escalationRules: policy.escalationRules,
    version: policy.version,
    effectiveFrom: policy.effectiveFrom,
    effectiveTo: policy.effectiveTo,
    isActive: policy.isActive,
    demoLabel: policy.demoLabel,
  }));
}

export async function createAdminSlaPolicy(user: AuthUser, input: Record<string, any>) {
  assertAdmin(user);
  const cityId = cityIdFor(user);
  if (input.categoryId) await ensureCategoriesInCity(cityId, [input.categoryId]);
  const policy = await SlaPolicy.create({
    cityId,
    name: input.name,
    categoryId: input.categoryId ?? null,
    priority: input.priority,
    acknowledgementMinutes: input.acknowledgementMinutes,
    resolutionMinutes: input.resolutionMinutes,
    workingCalendar: input.workingCalendar ?? {},
    pauseRules: input.pauseRules ?? [],
    escalationRules: input.escalationRules ?? [],
    version: 1,
    effectiveFrom: input.effectiveFrom ?? new Date(),
    effectiveTo: input.effectiveTo ?? null,
    isActive: input.isActive,
    isDemo: true,
    demoLabel: 'CivicPulse demonstration target - not an official municipal SLA.',
  });
  await recordUserAudit(user, {
    action: 'admin.sla_policy.created',
    resourceType: 'SlaPolicy',
    resourceId: String(policy._id),
    cityId,
    afterSummary: { name: policy.name, acknowledgementMinutes: policy.acknowledgementMinutes, resolutionMinutes: policy.resolutionMinutes },
  });
  return { id: String(policy._id), name: policy.name, version: policy.version };
}

export async function updateAdminSlaPolicy(user: AuthUser, policyId: string, input: Record<string, any>) {
  assertAdmin(user);
  const policy = await SlaPolicy.findOne({ _id: policyId, cityId: user.cityId });
  if (!policy) throw new NotFoundError('SLA policy');
  if (input.categoryId) await ensureCategoriesInCity(user.cityId, [input.categoryId]);
  if (input.name !== undefined) policy.name = input.name;
  if (input.categoryId !== undefined) policy.categoryId = input.categoryId as never;
  if (input.priority !== undefined) policy.priority = input.priority;
  if (input.acknowledgementMinutes !== undefined) policy.acknowledgementMinutes = input.acknowledgementMinutes;
  if (input.resolutionMinutes !== undefined) policy.resolutionMinutes = input.resolutionMinutes;
  if (input.workingCalendar !== undefined) policy.workingCalendar = input.workingCalendar as never;
  if (input.pauseRules !== undefined) policy.pauseRules = input.pauseRules as never;
  if (input.escalationRules !== undefined) policy.escalationRules = input.escalationRules as never;
  if (input.effectiveFrom !== undefined) policy.effectiveFrom = input.effectiveFrom;
  if (input.effectiveTo !== undefined) policy.effectiveTo = input.effectiveTo;
  if (input.isActive !== undefined) policy.isActive = input.isActive;
  policy.version = Number(policy.version ?? 1) + 1;
  await policy.save();
  await recordUserAudit(user, {
    action: 'admin.sla_policy.updated',
    resourceType: 'SlaPolicy',
    resourceId: policyId,
    cityId: user.cityId,
    afterSummary: { name: policy.name, version: policy.version, isActive: policy.isActive },
  });
  return { id: policyId, name: policy.name, version: policy.version };
}

export async function deactivateAdminSlaPolicy(user: AuthUser, policyId: string) {
  assertAdmin(user);
  const policy = await SlaPolicy.findOneAndUpdate(
    { _id: policyId, cityId: user.cityId },
    { $set: { isActive: false }, $inc: { version: 1 } },
    { new: true },
  );
  if (!policy) throw new NotFoundError('SLA policy');
  await recordUserAudit(user, {
    action: 'admin.sla_policy.deactivated',
    resourceType: 'SlaPolicy',
    resourceId: policyId,
    cityId: user.cityId,
  });
  return { message: 'SLA policy deactivated. Existing cases keep their snapshotted targets.' };
}

export async function listAdminStaff(
  user: AuthUser,
  query: { page: number; pageSize: number; q?: string; role?: string; includeInactive: boolean },
) {
  assertAdmin(user);
  const filter: Record<string, any> = {
    cityId: user.cityId,
    roles: { $in: ['field_worker', 'department_operator', 'supervisor', 'city_admin', 'platform_admin'] },
  };
  if (!query.includeInactive) filter['isActive'] = true;
  if (query.role) filter['roles'] = query.role;
  if (query.q) filter['displayName'] = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const [docs, total] = await Promise.all([
    User.find(filter)
      .sort({ displayName: 1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .lean(),
    User.countDocuments(filter),
  ]);
  return {
    items: docs.map((member) => ({
      id: String(member._id),
      displayName: member.displayName,
      email: member.email ?? null,
      roles: member.roles,
      departmentIds: (member.departmentIds ?? []).map(String),
      wardIds: (member.wardIds ?? []).map(String),
      preferredLanguage: member.preferredLanguage,
      isActive: member.isActive,
      lastLoginAt: member.lastLoginAt ?? null,
      createdAt: member.createdAt,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function inviteAdminStaff(user: AuthUser, input: Record<string, any>) {
  assertAdmin(user);
  const cityId = cityIdFor(user);
  const city = await ensureCity(cityId);
  if (input.departmentIds?.length) {
    const count = await Department.countDocuments({ _id: { $in: input.departmentIds }, cityId });
    if (count !== new Set(input.departmentIds).size) throw new ValidationError('One or more departments are invalid.');
  }
  if (input.wardIds?.length) await ensureWardsInCity(cityId, input.wardIds);
  if (input.role === 'city_admin' && !isPlatformAdmin(user) && user.roles.includes('city_admin')) {
    // City admins may invite peers, but the action is audited and limited to their city.
  }
  const existing = await User.findOne({ email: input.email }).select('_id').lean();
  if (existing) throw new ConflictError('An account with this email already exists.', 'EMAIL_IN_USE');

  const passwordHash = await argon2.hash(randomToken(32), ARGON_OPTIONS);
  const inviteToken = randomToken(40);
  const inviteUrl = `${env.webOrigins[0] ?? 'http://localhost:4200'}/auth/reset-password?token=${encodeURIComponent(inviteToken)}`;
  const member = await User.create({
    displayName: input.displayName,
    email: input.email,
    passwordHash,
    roles: [input.role],
    cityId,
    departmentIds: input.departmentIds ?? [],
    wardIds: input.wardIds ?? [],
    preferredLanguage: input.preferredLanguage,
    isActive: true,
    isVerified: false,
    passwordResetTokenHash: hashToken(`reset:${inviteToken}`),
    passwordResetExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });
  await sendMail({
    ...staffInviteEmail({ displayName: member.displayName, inviteUrl, cityName: city.name }),
    to: input.email,
  });
  await recordUserAudit(user, {
    action: 'admin.staff.invited',
    resourceType: 'User',
    resourceId: String(member._id),
    cityId,
    afterSummary: { role: input.role, email: input.email },
  });
  return {
    id: String(member._id),
    message: 'Invitation created. The staff member must set a password using the emailed link.',
    ...(!env.isProduction && env.DEMO_MODE ? { devInviteUrl: inviteUrl } : {}),
  };
}

export async function updateAdminStaff(user: AuthUser, staffId: string, input: Record<string, any>) {
  assertAdmin(user);
  if (staffId === user.id && input.isActive === false) {
    throw new ValidationError('You cannot deactivate your own account.');
  }
  const target = await User.findById(staffId);
  if (!target) throw new NotFoundError('Staff member');
  if (String(target.cityId) !== user.cityId && !isPlatformAdmin(user)) throw new ForbiddenError();
  if (input.departmentIds) {
    const count = await Department.countDocuments({ _id: { $in: input.departmentIds }, cityId: target.cityId });
    if (count !== new Set(input.departmentIds).size) throw new ValidationError('One or more departments are invalid.');
  }
  if (input.wardIds) await ensureWardsInCity(String(target.cityId), input.wardIds);
  if (input.roles?.includes('platform_admin') && !isPlatformAdmin(user)) {
    throw new ForbiddenError('Only a platform administrator can grant platform administrator access.');
  }
  if (input.displayName !== undefined) target.displayName = input.displayName;
  if (input.roles !== undefined) target.roles = input.roles;
  if (input.departmentIds !== undefined) target.departmentIds = input.departmentIds;
  if (input.wardIds !== undefined) target.wardIds = input.wardIds;
  if (input.preferredLanguage !== undefined) target.preferredLanguage = input.preferredLanguage;
  if (input.isActive !== undefined) target.isActive = input.isActive;
  await target.save();
  if (input.isActive === false) await revokeAllRefreshTokens(staffId);
  await recordUserAudit(user, {
    action: 'admin.staff.updated',
    resourceType: 'User',
    resourceId: staffId,
    cityId: String(target.cityId),
    afterSummary: { roles: target.roles, isActive: target.isActive },
  });
  return { id: staffId, isActive: target.isActive, roles: target.roles };
}

export async function deactivateAdminStaff(user: AuthUser, staffId: string) {
  return updateAdminStaff(user, staffId, { isActive: false });
}

export async function listFeatureFlags(user: AuthUser) {
  assertAdmin(user);
  const flags = await FeatureFlag.find({
    $or: [{ cityId: user.cityId }, { cityId: null }],
  })
    .sort({ key: 1 })
    .lean();
  return flags.map((flag) => ({
    id: String(flag._id),
    key: flag.key,
    name: flag.name,
    description: flag.description ?? null,
    enabled: flag.enabled,
    isPublic: flag.isPublic,
    cityId: flag.cityId ? String(flag.cityId) : null,
  }));
}

export async function upsertFeatureFlag(user: AuthUser, input: Record<string, any>) {
  assertAdmin(user);
  const flag = await FeatureFlag.findOneAndUpdate(
    { cityId: user.cityId, key: input.key },
    {
      $set: {
        cityId: user.cityId,
        key: input.key,
        name: input.name,
        description: input.description ?? null,
        enabled: input.enabled,
        isPublic: input.isPublic,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
  await recordUserAudit(user, {
    action: 'admin.feature_flag.upserted',
    resourceType: 'FeatureFlag',
    resourceId: String(flag._id),
    cityId: user.cityId,
    afterSummary: { key: flag.key, enabled: flag.enabled, isPublic: flag.isPublic },
  });
  return { id: String(flag._id), key: flag.key, enabled: flag.enabled };
}

export async function listIntegrations(user: AuthUser) {
  assertAdmin(user);
  const integrations = await Integration.find({ cityId: user.cityId }).sort({ name: 1 }).lean();
  return integrations.map((integration) => ({
    id: String(integration._id),
    name: integration.name,
    type: integration.type,
    status: integration.status,
    config: integration.config,
    caseIdMapping: integration.caseIdMapping,
    approvedByAuthority: integration.approvedByAuthority,
    isActive: integration.isActive,
    lastSyncAt: integration.lastSyncAt,
    lastError: integration.lastError,
    health: integration.health,
    note: 'No municipal integration is connected in this deployment. Connecting one requires written authority approval, credentials stored in a secret manager, and a signed data-sharing agreement.',
  }));
}

export async function createIntegration(user: AuthUser, input: Record<string, any>) {
  assertAdmin(user);
  if (input.isActive && !input.approvedByAuthority) {
    throw new ValidationError('An integration cannot be activated until authority approval is recorded.');
  }
  const integration = await Integration.create({
    cityId: user.cityId,
    name: input.name,
    type: input.type,
    status: 'not_connected',
    config: input.config ?? {},
    approvedByAuthority: input.approvedByAuthority,
    isActive: input.isActive,
    isDemo: true,
  });
  await recordUserAudit(user, {
    action: 'admin.integration.created',
    resourceType: 'Integration',
    resourceId: String(integration._id),
    cityId: user.cityId,
    afterSummary: { type: integration.type, name: integration.name },
  });
  return { id: String(integration._id), status: integration.status };
}

export async function updateIntegration(user: AuthUser, integrationId: string, input: Record<string, any>) {
  assertAdmin(user);
  const integration = await Integration.findOne({ _id: integrationId, cityId: user.cityId });
  if (!integration) throw new NotFoundError('Integration');
  const nextApproved = input.approvedByAuthority ?? integration.approvedByAuthority;
  const nextActive = input.isActive ?? integration.isActive;
  if (nextActive && !nextApproved) throw new ValidationError('An integration cannot be activated until authority approval is recorded.');
  if (input.name !== undefined) integration.name = input.name;
  if (input.type !== undefined) integration.type = input.type;
  if (input.config !== undefined) integration.config = input.config;
  if (input.approvedByAuthority !== undefined) integration.approvedByAuthority = input.approvedByAuthority;
  if (input.isActive !== undefined) integration.isActive = input.isActive;
  await integration.save();
  await recordUserAudit(user, {
    action: 'admin.integration.updated',
    resourceType: 'Integration',
    resourceId: integrationId,
    cityId: user.cityId,
    afterSummary: { isActive: integration.isActive, approvedByAuthority: integration.approvedByAuthority },
  });
  return { id: integrationId, status: integration.status, isActive: integration.isActive };
}

export async function listAuditLogs(
  user: AuthUser,
  query: {
    page: number;
    pageSize: number;
    action?: string;
    resourceType?: string;
    resourceId?: string;
    actorId?: string;
    from?: Date;
    to?: Date;
  },
) {
  if (!user.permissions.includes('audit:read') && !user.permissions.includes('audit:read:department')) {
    throw new ForbiddenError('Audit access is limited to authorised staff.');
  }
  const filter: Record<string, any> = { cityId: user.cityId };
  if (query.action) filter['action'] = new RegExp(query.action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  if (query.resourceType) filter['resourceType'] = query.resourceType;
  if (query.resourceId) filter['resourceId'] = query.resourceId;
  if (query.actorId) filter['actorId'] = query.actorId;
  if (query.from || query.to) {
    filter['createdAt'] = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }
  const [docs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate({ path: 'actorId', select: 'displayName roles' })
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  return {
    items: docs.map((doc) => {
      const record = doc as unknown as Record<string, any>;
      return {
        id: String(doc._id),
        action: doc.action,
        resourceType: doc.resourceType,
        resourceId: doc.resourceId,
        actorRole: doc.actorRole,
        actor: record['actorId']?.displayName ? String(record['actorId'].displayName) : null,
        beforeSummary: doc.beforeSummary,
        afterSummary: doc.afterSummary,
        requestId: doc.requestId,
        createdAt: doc.createdAt,
      };
    }),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function adminOverview(user: AuthUser) {
  assertAdmin(user);
  const cityId = new mongoose.Types.ObjectId(user.cityId);
  const [staff, openIssues, overdue, unassigned, awaitingVerification, moderationOpen, integrationsNeedingReview] =
    await Promise.all([
      User.countDocuments({ cityId, isActive: true, roles: { $in: ['field_worker', 'department_operator', 'supervisor', 'city_admin'] } }),
      Issue.countDocuments({ cityId, status: { $in: ACTIVE_OPERATIONAL_STATUSES } }),
      Issue.countDocuments({ cityId, status: { $in: ACTIVE_OPERATIONAL_STATUSES }, 'sla.resolutionBreachedAt': { $ne: null } }),
      Issue.countDocuments({ cityId, status: { $in: ACTIVE_OPERATIONAL_STATUSES }, assignedTo: null }),
      Issue.countDocuments({ cityId, status: 'resolved_pending_verification' }),
      ModerationCase.countDocuments({ cityId, status: { $in: ['open', 'in_review'] } }),
      Integration.countDocuments({ cityId, $or: [{ status: 'needs_review' }, { status: 'failed' }] }),
    ]);
  return {
    cityId: user.cityId,
    staff,
    openIssues,
    overdue,
    unassigned,
    awaitingVerification,
    moderationOpen,
    integrationsNeedingReview,
    generatedAt: new Date().toISOString(),
    definitions: {
      overdue: 'Active cases past the configured CivicPulse demonstration target.',
      unassigned: 'Active cases without an individual assignee.',
      integrationsNeedingReview: 'Integration records flagged for review. No municipal integration is connected in this deployment.',
    },
  };
}

export async function adminModeration(
  user: AuthUser,
  query: { status?: string; page: number; pageSize: number },
) {
  return listModerationCases(user, query);
}

export async function adminModerationSummary(user: AuthUser) {
  return moderationSummary(user);
}

export async function adminModerationAction(
  user: AuthUser,
  caseId: string,
  input: { action: Parameters<typeof actOnModerationCase>[2]['action']; note: string },
) {
  return actOnModerationCase(user, caseId, input);
}
