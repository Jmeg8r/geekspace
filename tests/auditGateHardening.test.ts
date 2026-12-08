import { describe, expect, it } from "vitest";
import { AUDIT_RULES, evaluateAudit, type AuditRule } from "../scripts/lib/auditGate.mjs";

// WHAT: the gate fails closed on audit output it doesn't recognise, and a rule's reviewed
// table can't widen silently. From the adversarial review of 2026-12-02 (findings 1, 4, 5, 6).

const GHSA = "GHSA-2222-3333-4444";
const RULE: AuditRule = {
  module: "tar",
  versions: ["7.5.24"],
  dependents: ["app-builder-lib", "node-gyp"],
  advisories: { [GHSA]: "<8.0.0" },
  note: "test rule",
};

function tarAdvisory(severity: string | undefined) {
  return { source: 1, name: "tar", dependency: "tar", title: "t", url: `https://github.com/advisories/${GHSA}`, severity, range: "<8.0.0" };
}

function report(entry: { severity: string; via: unknown }, counts = { high: 1, critical: 0 }) {
  return { vulnerabilities: { tar: { name: "tar", ...entry } }, metadata: { vulnerabilities: counts, dependencies: { total: 800 } } };
}

function lock(rootDeclaresTar = false, secondCopyDev = true) {
  const root = rootDeclaresTar ? { devDependencies: { tar: "^7.5.24" } } : { dependencies: {} };
  return {
    lockfileVersion: 3,
    packages: {
      "": root,
      "node_modules/tar": { version: "7.5.24", dev: true },
      "node_modules/node-gyp/node_modules/tar": { version: "7.5.24", dev: secondCopyDev },
      "node_modules/app-builder-lib": { version: "26.15.2", dev: true, dependencies: { tar: "^7.5.7" } },
      "node_modules/node-gyp": { version: "12.4.0", dev: true, dependencies: { tar: "^7.5.4" } },
    },
  };
}

describe("evaluateAudit fails closed on unrecognised output", () => {
  it("blocks an advisory with no severity", () => {
    const result = evaluateAudit(report({ severity: "high", via: [tarAdvisory(undefined)] }), lock(), [RULE]);
    expect(result.blocking).toHaveLength(1);
    expect(result.blocking[0].reason).toMatch(/severity/i);
  });

  it("blocks a severity spelled outside npm's set, such as Critical", () => {
    const result = evaluateAudit(report({ severity: "high", via: [tarAdvisory("Critical")] }), lock(), [RULE]);
    expect(result.accepted).toEqual([]);
    expect(result.blocking).toHaveLength(1);
  });

  it("blocks a high entry that lists nothing it is vulnerable through", () => {
    const result = evaluateAudit(report({ severity: "high", via: [] }), lock(), [RULE]);
    expect(result.blocking).toHaveLength(1);
  });

  it("blocks when the gated entries don't match the report's own high and critical counts", () => {
    const result = evaluateAudit(report({ severity: "high", via: [tarAdvisory("high")] }, { high: 1, critical: 1 }), lock(), [RULE]);
    expect(result.accepted).toHaveLength(1);
    expect(result.blocking.map((f) => f.reason).join(" ")).toMatch(/count/i);
  });

  it("throws when the report has no severity counts", () => {
    const audit = { vulnerabilities: {}, metadata: { dependencies: { total: 800 } } };
    expect(() => evaluateAudit(audit, lock(), [RULE])).toThrow(/count/i);
  });

  it("throws a clear error when an entry's via is not a list", () => {
    expect(() => evaluateAudit(report({ severity: "high", via: "tar" }), lock(), [RULE])).toThrow(/via/);
  });
});

describe("evaluateAudit checks the whole reviewed graph", () => {
  it("blocks when the project itself declares the module, even as a devDependency", () => {
    const result = evaluateAudit(report({ severity: "high", via: [tarAdvisory("high")] }), lock(true), [RULE]);
    expect(result.blocking.map((f) => f.advisory)).toEqual([GHSA]);
  });

  it("blocks when any one of several copies is reachable outside dev dependencies", () => {
    const result = evaluateAudit(report({ severity: "high", via: [tarAdvisory("high")] }), lock(false, false), [RULE]);
    expect(result.blocking.map((f) => f.advisory)).toEqual([GHSA]);
  });
});

describe("AUDIT_RULES reviewed table", () => {
  it("is exactly the 21 tar advisories and ranges reviewed on 2026-12-02 and 2026-12-08", () => {
    expect(AUDIT_RULES[0].advisories).toEqual({
      "GHSA-25mm-r35j-6hgm": ">=7.5.22 <8.0.0",
      "GHSA-343g-5v7x-x325": "<8.0.0",
      "GHSA-3wwj-8j6r-q339": ">=7.5.5 <8.0.0",
      "GHSA-4pf9-5fpx-xmr6": ">=7.5.5 <8.0.0",
      "GHSA-5qxq-cgm8-6j7r": "<8.0.0",
      "GHSA-6wwr-g865-f46r": ">=7.5.22 <8.0.0",
      "GHSA-72fp-85cc-g945": ">=7.5.22 <8.0.0",
      "GHSA-7c32-79xj-j3jp": "<8.0.2",
      "GHSA-9239-v992-p74f": "<8.0.0",
      "GHSA-98v3-7xjr-fg83": ">=7.5.22 <8.0.0",
      "GHSA-9hmx-4f52-v64x": "<8.0.0",
      "GHSA-ffhw-4r4q-5cwv": "<8.0.0",
      "GHSA-gvrf-jx37-rjv5": "<8.0.0",
      "GHSA-hqgx-p3r3-2cfg": "<8.0.0",
      "GHSA-jmj2-9c5q-vw73": ">=7.5.5 <8.0.0",
      "GHSA-mhqm-9wj8-w7r4": "<8.0.0",
      "GHSA-mpg7-vg3p-wc3m": "<8.0.0",
      "GHSA-qv2w-fc3h-pm27": "<8.0.0",
      "GHSA-rgjp-p5j7-w36x": ">=7.5.0 <8.0.0",
      "GHSA-wpwg-r92p-fjjh": "<8.0.0",
      "GHSA-xm6h-2993-3ch9": "<8.0.0",
    });
  });
});

// From doubt cycle 2 (2026-12-02): npm files an aliased package under its real name, and a
// high entry must trace to a high or critical advisory somewhere along its cause chain.
describe("evaluateAudit follows aliases and cause chains", () => {
  const moderate = { source: 2, name: "x", dependency: "x", title: "m", url: "https://github.com/advisories/GHSA-3333-4444-5555", severity: "moderate", range: "*" };

  it("blocks when an npm alias installs another copy of the module", () => {
    const aliased = lock();
    const packages = {
      ...aliased.packages,
      "": { dependencies: { tarx: "npm:tar@6.2.1" } },
      "node_modules/tarx": { name: "tar", version: "6.2.1" },
    };
    const result = evaluateAudit(report({ severity: "high", via: [tarAdvisory("high")] }), { lockfileVersion: 3, packages }, [RULE]);
    expect(result.accepted).toEqual([]);
    expect(result.blocking.map((f) => f.advisory)).toEqual([GHSA]);
  });

  it("blocks a high entry whose only advisory is moderate", () => {
    const audit = { vulnerabilities: { x: { name: "x", severity: "high", via: [moderate] } }, metadata: { vulnerabilities: { high: 1, critical: 0 }, dependencies: { total: 800 } } };
    expect(evaluateAudit(audit, lock(), [RULE]).blocking).toHaveLength(1);
  });

  it("blocks two high entries that only point at each other", () => {
    const audit = {
      vulnerabilities: { a: { name: "a", severity: "high", via: ["b"] }, b: { name: "b", severity: "high", via: ["a"] } },
      metadata: { vulnerabilities: { high: 2, critical: 0 }, dependencies: { total: 800 } },
    };
    expect(evaluateAudit(audit, lock(), [RULE]).blocking.map((f) => f.module).sort()).toEqual(["a", "b"]);
  });

  it("blocks a high entry that points only at a moderate entry", () => {
    const audit = {
      vulnerabilities: { a: { name: "a", severity: "high", via: ["x"] }, x: { name: "x", severity: "moderate", via: [moderate] } },
      metadata: { vulnerabilities: { high: 1, critical: 0 }, dependencies: { total: 800 } },
    };
    expect(evaluateAudit(audit, lock(), [RULE]).blocking.map((f) => f.module)).toEqual(["a"]);
  });

  it("still passes a high entry that points at an accepted high advisory", () => {
    const audit = {
      vulnerabilities: {
        tar: { name: "tar", severity: "high", via: [tarAdvisory("high")] },
        "app-builder-lib": { name: "app-builder-lib", severity: "high", via: ["tar"] },
      },
      metadata: { vulnerabilities: { high: 2, critical: 0 }, dependencies: { total: 800 } },
    };
    const result = evaluateAudit(audit, lock(), [RULE]);
    expect(result.blocking).toEqual([]);
    expect(result.accepted.map((f) => f.advisory)).toEqual([GHSA]);
  });
});

// From doubt cycle 3 (2026-12-02): a dependent is any package whose declared dependency
// resolves to a copy of the module, whatever spec string it used.
describe("evaluateAudit finds dependents by resolution, not by spec text", () => {
  for (const spec of ["npm:tar", "NPM:tar@^7", "https://registry.npmjs.org/tar/-/tar-7.5.24.tgz", "github:isaacs/node-tar#v7.5.24"]) {
    it(`blocks an unreviewed package that installs tar through "${spec}"`, () => {
      const base = lock();
      const packages = {
        ...base.packages,
        "node_modules/evil": { version: "1.0.0", dev: true, dependencies: { t: spec } },
        "node_modules/evil/node_modules/t": { name: "tar", version: "7.5.24", dev: true },
      };
      const result = evaluateAudit(report({ severity: "high", via: [tarAdvisory("high")] }), { lockfileVersion: 3, packages }, [RULE]);
      expect(result.accepted).toEqual([]);
      expect(result.blocking[0].reason).toMatch(/evil/);
    });
  }

  it("counts a package whose hoisted dependency resolves to the module under another name", () => {
    const base = lock();
    const packages = {
      ...base.packages,
      "node_modules/evil": { version: "1.0.0", dev: true, dependencies: { t: "npm:tar@7.5.24" } },
      "node_modules/t": { name: "tar", version: "7.5.24", dev: true },
    };
    const result = evaluateAudit(report({ severity: "high", via: [tarAdvisory("high")] }), { lockfileVersion: 3, packages }, [RULE]);
    expect(result.blocking[0].reason).toMatch(/evil/);
  });
});
