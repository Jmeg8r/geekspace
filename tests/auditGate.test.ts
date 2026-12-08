import { describe, expect, it } from "vitest";
import { AUDIT_RULES, evaluateAudit, type AuditRule } from "../scripts/lib/auditGate.mjs";

// WHAT: the Dependency Audit gate blocks every high or critical advisory except ones a
// reviewed rule accepts, and a rule holds only while the dependency graph it reviewed holds.

const GHSA = "GHSA-2222-3333-4444";
const RULE: AuditRule = {
  module: "tar",
  versions: ["7.5.24"],
  dependents: ["app-builder-lib", "node-gyp"],
  advisories: { [GHSA]: "<8.0.0" },
  note: "test rule",
};

function advisory(id: string, range: string, severity = "high") {
  return { source: 1, name: "tar", dependency: "tar", title: "t", url: `https://github.com/advisories/${id}`, severity, range };
}

// The shape of one `npm audit --json` vulnerabilities entry that the gate reads.
type VulnEntry = { name: string; severity: string; via: Array<string | ReturnType<typeof advisory>> };

const SEVERITY_ORDER = ["info", "low", "moderate", "high", "critical"];

// Like npm: an entry's severity is its worst advisory's, and the metadata counts entries.
function audit(vias: Array<ReturnType<typeof advisory>>, extra: { [module: string]: VulnEntry } = {}) {
  const worst = vias
    .map((v) => v.severity)
    .reduce((a, b) => (SEVERITY_ORDER.indexOf(b) > SEVERITY_ORDER.indexOf(a) ? b : a), "info");
  const tar = vias.length > 0 ? { tar: { name: "tar", severity: worst, via: vias } } : {};
  const vulnerabilities = { ...tar, ...extra };
  const count = (sev: string) => Object.values(vulnerabilities).filter((v) => v.severity === sev).length;
  return {
    vulnerabilities,
    metadata: { vulnerabilities: { high: count("high"), critical: count("critical") }, dependencies: { total: 800 } },
  };
}

function lock(overrides: { tarVersion?: string; dev?: boolean; extraDependent?: boolean } = {}) {
  const extra = overrides.extraDependent
    ? { "node_modules/@scope/unpacker": { version: "1.0.0", dev: true, dependencies: { tar: "^7.0.0" } } }
    : {};
  const packages = {
    "": { dependencies: {} },
    "node_modules/tar": { version: overrides.tarVersion ?? "7.5.24", dev: overrides.dev ?? true },
    "node_modules/app-builder-lib": { version: "26.15.2", dev: true, dependencies: { tar: "^7.5.7" } },
    "node_modules/node-gyp": { version: "12.4.0", dev: true, dependencies: { tar: "^7.5.4" } },
    ...extra,
  };
  return { lockfileVersion: 3, packages };
}

describe("evaluateAudit", () => {
  it("passes an audit with no high or critical advisory", () => {
    const result = evaluateAudit(audit([advisory(GHSA, "<8.0.0", "moderate")]), lock(), [RULE]);
    expect(result.blocking).toEqual([]);
  });

  it("accepts a reviewed advisory while the reviewed graph holds", () => {
    const result = evaluateAudit(audit([advisory(GHSA, "<8.0.0")]), lock(), [RULE]);
    expect(result.blocking).toEqual([]);
    expect(result.accepted.map((f) => f.advisory)).toEqual([GHSA]);
  });

  it("blocks an advisory no rule names", () => {
    const result = evaluateAudit(audit([advisory("GHSA-wwww-xxxx-9999", "<8.0.0")]), lock(), [RULE]);
    expect(result.blocking.map((f) => f.advisory)).toEqual(["GHSA-wwww-xxxx-9999"]);
  });

  it("blocks a reviewed advisory whose range changed (a backport would show up here)", () => {
    const result = evaluateAudit(audit([advisory(GHSA, "<7.5.25")]), lock(), [RULE]);
    expect(result.blocking.map((f) => f.advisory)).toEqual([GHSA]);
  });

  it("blocks when an installed copy is not a reviewed version", () => {
    const result = evaluateAudit(audit([advisory(GHSA, "<8.0.0")]), lock({ tarVersion: "7.5.22" }), [RULE]);
    expect(result.blocking.map((f) => f.advisory)).toEqual([GHSA]);
  });

  it("blocks when the module is reachable outside dev dependencies", () => {
    const result = evaluateAudit(audit([advisory(GHSA, "<8.0.0")]), lock({ dev: false }), [RULE]);
    expect(result.blocking.map((f) => f.advisory)).toEqual([GHSA]);
  });

  it("blocks when a package outside the reviewed dependents depends on the module", () => {
    const result = evaluateAudit(audit([advisory(GHSA, "<8.0.0")]), lock({ extraDependent: true }), [RULE]);
    expect(result.blocking.map((f) => f.advisory)).toEqual([GHSA]);
  });

  it("never accepts a critical advisory, even one a rule names", () => {
    const result = evaluateAudit(audit([advisory(GHSA, "<8.0.0", "critical")]), lock(), [RULE]);
    expect(result.blocking.map((f) => f.advisory)).toEqual([GHSA]);
  });

  it("blocks a high advisory on a module no rule covers", () => {
    const ws = { name: "ws", severity: "high", via: [{ ...advisory("GHSA-37g9-w4hg-h9qr", ">=8.0.0 <8.23.0"), name: "ws" }] };
    const result = evaluateAudit(audit([], { ws }), lock(), [RULE]);
    expect(result.blocking.map((f) => f.module)).toEqual(["ws"]);
  });

  it("does not block a package flagged only through an accepted advisory", () => {
    const parent = { name: "app-builder-lib", severity: "high", via: ["tar"] };
    const result = evaluateAudit(audit([advisory(GHSA, "<8.0.0")], { "app-builder-lib": parent }), lock(), [RULE]);
    expect(result.blocking).toEqual([]);
  });

  it("blocks a package flagged through a package the audit does not list", () => {
    const parent = { name: "app-builder-lib", severity: "high", via: ["missing-pkg"] };
    const result = evaluateAudit(audit([], { "app-builder-lib": parent }), lock(), [RULE]);
    expect(result.blocking.map((f) => f.module)).toEqual(["app-builder-lib"]);
  });

  it("throws on output that is not an npm audit report", () => {
    expect(() => evaluateAudit({}, lock(), [RULE])).toThrow(/audit/i);
    expect(() => evaluateAudit(audit([]), {}, [RULE])).toThrow(/lock/i);
  });
});

describe("AUDIT_RULES", () => {
  it("accepts exactly the 21 tar advisories fixed only in tar 8, on tar 7.5.24 under the two build tools", () => {
    expect(AUDIT_RULES).toHaveLength(1);
    const [tar] = AUDIT_RULES;
    expect(tar.module).toBe("tar");
    expect(tar.versions).toEqual(["7.5.24"]);
    expect(tar.dependents).toEqual(["app-builder-lib", "node-gyp"]);
    expect(Object.keys(tar.advisories)).toHaveLength(21);
    for (const [id, range] of Object.entries(tar.advisories)) {
      expect(id).toMatch(/^GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/);
      expect(range).toMatch(/<8\.0\.[0-2]$/);
    }
  });
});
