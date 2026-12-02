// WHAT: stub for the dependency audit gate (red commit; implementation follows).
export const GATED_SEVERITIES = ["high", "critical"];
export const AUDIT_RULES = [];

export function evaluateAudit() {
  return { blocking: [], accepted: [] };
}
