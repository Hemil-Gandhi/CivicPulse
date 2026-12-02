import { Issue, Category } from '../models';
import { classifyIssueText } from '../services/ai.service';
import { logger } from '../config/logger';
import { runRetentionCleanup, runSlaCheck, runVerificationWindowCheck } from './sla.job';

export async function handleAiClassify(data: { issueId: string }): Promise<void> {
  const issue = await Issue.findById(data.issueId);
  if (!issue || issue.aiSuggestion) return;
  const categories = await Category.find({ cityId: issue.cityId, isActive: true }).select('slug').lean();
  const result = await classifyIssueText({
    title: issue.title,
    description: issue.description,
    categories: categories.map((category) => ({ slug: category.slug })),
  });
  if (!result) return;
  const matched = categories.find((category) => category.slug === result.suggestedCategorySlug);
  issue.aiSuggestion = {
    suggestedCategoryId: matched?._id ?? null,
    suggestedCategorySlug: result.suggestedCategorySlug,
    confidence: result.confidence,
    suggestedTitle: result.suggestedTitle,
    possibleSafetyImpact: result.possibleSafetyImpact,
    needsHumanReview: result.needsHumanReview,
    explanation: result.explanation,
    modelVersion: result.modelVersion,
    generatedAt: result.generatedAt,
    humanDecision: {
      categoryId: null,
      decidedBy: null,
      decidedAt: null,
    },
  } as never;
  await issue.save();
  logger.info({ issueId: data.issueId, model: result.modelVersion }, 'AI suggestion stored for human review');
}

export async function runJob(name: string, data: Record<string, unknown>): Promise<void> {
  switch (name) {
    case 'issue.classify':
      await handleAiClassify(data as { issueId: string });
      break;
    case 'sla.check':
      await runSlaCheck();
      break;
    case 'verification.window':
      await runVerificationWindowCheck();
      break;
    case 'data.retention':
      await runRetentionCleanup();
      break;
    default:
      logger.warn({ name }, 'Unknown background job');
  }
}
