// WHAT: types for the dependency audit gate, so tests/ can import it.
export type AuditRule = {
  module: string;
  versions: string[];
  dependents: string[];
  advisories: Record<string, string>;
  note: string;
};
export type Finding = { advisory: string; module: string; range: string; severity: string; reason?: string };
export type AuditResult = { blocking: Finding[]; accepted: Finding[] };
export const GATED_SEVERITIES: string[];
export const AUDIT_RULES: AuditRule[];
export function evaluateAudit(audit: unknown, lock: unknown, rules: AuditRule[]): AuditResult;
