import { AppError } from '@/lib/_errors';
import { ruleMessageKey, type RuleIssue } from './rules';

/** Reject a save with the first rule issue, translated on the form. */
export function throwRuleIssue(issue: RuleIssue, field: string): never {
  throw new AppError(
    'VALIDATION',
    `board rule ${issue.code}: ${JSON.stringify(issue.args)}`,
    field,
    undefined,
    `ValidationMessages.${ruleMessageKey(issue.code)}`,
    issue.args,
  );
}
