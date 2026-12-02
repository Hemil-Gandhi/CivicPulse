import { env } from '../config/env';
import { logger } from '../config/logger';

export interface AiClassificationResult {
  suggestedCategorySlug: string | null;
  suggestedCategoryId: string | null;
  confidence: number | null;
  suggestedTitle: string | null;
  possibleSafetyImpact: string | null;
  needsHumanReview: boolean;
  explanation: string | null;
  modelVersion: string | null;
  generatedAt: Date;
}

/**
 * Optional AI assistance adapter. It sends only the report text and category
 * slugs - never reporter identity, exact coordinates, phone numbers or private
 * media. The AI service is assistive; all outputs require human review.
 */
export async function classifyIssueText(input: {
  title: string;
  description: string;
  categories: Array<{ slug: string }>;
}): Promise<AiClassificationResult | null> {
  if (!env.AI_ENABLED) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(`${env.AI_SERVICE_URL.replace(/\/$/, '')}/v1/classify`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(env.AI_SERVICE_TOKEN ? { authorization: `Bearer ${env.AI_SERVICE_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        text: `${input.title}\n${input.description}`.slice(0, 4000),
        categories: input.categories.map((category) => category.slug),
        locale: 'en',
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      logger.warn({ status: response.status }, 'AI classification service returned an error');
      return null;
    }
    const payload = (await response.json()) as Record<string, unknown>;
    return {
      suggestedCategorySlug: typeof payload['suggestedCategory'] === 'string' ? payload['suggestedCategory'] : null,
      suggestedCategoryId: null,
      confidence: typeof payload['confidence'] === 'number' ? payload['confidence'] : null,
      suggestedTitle: typeof payload['suggestedTitle'] === 'string' ? payload['suggestedTitle'] : null,
      possibleSafetyImpact: typeof payload['possibleSafetyImpact'] === 'string' ? payload['possibleSafetyImpact'] : null,
      needsHumanReview: payload['needsHumanReview'] !== false,
      explanation: typeof payload['explanation'] === 'string' ? payload['explanation'] : null,
      modelVersion: typeof payload['modelVersion'] === 'string' ? payload['modelVersion'] : 'unknown',
      generatedAt: new Date(),
    };
  } catch (error) {
    logger.warn({ err: error }, 'AI classification unavailable; continuing without suggestions');
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
