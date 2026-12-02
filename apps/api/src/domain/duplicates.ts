import type { Coordinates } from '../common/utils/geo';
import { distanceMeters } from '../common/utils/geo';

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'at', 'in', 'on', 'near', 'to', 'of', 'and', 'or',
  'this', 'that', 'there', 'here', 'it', 'its', 'for', 'with', 'from', 'by', 'as', 'has', 'have', 'had', 'very',
  'road', 'street', 'public', 'issue', 'problem', 'please', 'kindly', 'kind', 'fix', 'broken', 'damaged',
]);

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\u0900-\u097F\u0A80-\u0AFF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));
}

export function textSimilarity(a: string, b: string): number {
  const tokensA = new Set(tokenize(a));
  const tokensB = new Set(tokenize(b));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : intersection / union;
}

export interface DuplicateCandidateInput {
  distanceMeters: number;
  sameCategory: boolean;
  textSimilarity: number;
  hoursApart: number;
}

export interface DuplicateScore {
  score: number;
  reasons: string[];
  suggest: boolean;
}

/**
 * Explainable duplicate scoring. Proximity alone is never enough; the score
 * combines textual similarity, distance and category agreement. A human must
 * confirm the decision before any merge happens.
 */
export function duplicateScore(input: DuplicateCandidateInput, threshold = 0.45): DuplicateScore {
  const reasons: string[] = [];
  const distanceScore = input.distanceMeters <= 30 ? 1 : input.distanceMeters <= 100 ? 0.75 : input.distanceMeters <= 200 ? 0.4 : 0.1;
  if (input.distanceMeters <= 200) reasons.push(`Within ${Math.round(input.distanceMeters)} m`);
  if (input.sameCategory) reasons.push('Same category');
  if (input.textSimilarity >= 0.3) reasons.push('Similar description');

  const timeScore = input.hoursApart <= 48 ? 1 : input.hoursApart <= 24 * 7 ? 0.6 : 0.2;
  const categoryScore = input.sameCategory ? 1 : 0;
  let score = input.textSimilarity * 0.5 + distanceScore * 0.3 + categoryScore * 0.15 + timeScore * 0.05;
  if (!input.sameCategory) score *= 0.6;
  if (input.distanceMeters > 250) score *= 0.5;
  score = Math.round(Math.min(1, Math.max(0, score)) * 100) / 100;

  return { score, reasons, suggest: score >= threshold };
}

export function duplicateSearchRadiusMeters(categoryRequiredMedia = false): number {
  return categoryRequiredMedia ? 250 : 200;
}

export function nearestCandidateDistance(point: Coordinates, candidate: Coordinates): number {
  return distanceMeters(point, candidate);
}
