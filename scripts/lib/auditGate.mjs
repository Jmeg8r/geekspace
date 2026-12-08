// WHAT: decides the Dependency Audit from `npm audit --json` and the lockfile: every
// high or critical advisory blocks, except one a reviewed rule accepts.
// WHY: some advisories have no fix the dependency graph can take (tar's are fixed only in
// tar 8, a full API rewrite the build tools have not adopted). A rule accepts one advisory
// on one advisory range, only while every installed copy of the module is a reviewed
// version, every copy is dev-only, and only reviewed packages depend on it. When any of
// that changes, the advisory blocks again and gets a fresh review.
// See docs/changes/2026-12-02-dependency-audit-advisories/ and 2026-12-08-tar-advisories-ci-green/.

export const GATED_SEVERITIES = ["high", "critical"];
// Every severity npm audit reports. Anything else is output the gate does not understand.
const KNOWN_SEVERITIES = ["info", "low", "moderate", ...GATED_SEVERITIES];
// Critical advisories are never accepted by a rule: they need a fix or an explicit gate change.
const UNEXCEPTABLE_SEVERITY = "critical";
const ADVISORY_ID = /GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/;

export const AUDIT_RULES = [
  {
    module: "tar",
    versions: ["7.5.24"],
    dependents: ["app-builder-lib", "node-gyp"],
    // The npm audit range of each advisory, as GitHub lists it; every first patched version is 8.x.
    advisories: {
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
    },
    note:
      "tar 7.5.24 is dev-only: electron-builder's app-builder-lib unpacks its helper-tool downloads and node-gyp " +
      "(via @electron/rebuild) unpacks Node headers, on the build machine only; tar is not in the packaged app. " +
      "Every fix is in tar 8. On 2026-12-08 no stable release took it: app-builder-lib 26.18.1 and node-gyp 13.1.0 " +
      "declare tar ^7.5.7 (app-builder-lib 27 alphas take tar 8). Delete this rule when stable releases of both do.",
  },
];

/** The package name for a package-lock path such as node_modules/a/node_modules/@s/b. */
function packageName(lockPath) {
  const marker = "node_modules/";
  const at = lockPath.lastIndexOf(marker);
  return at === -1 ? null : lockPath.slice(at + marker.length);
}

/** The real package name of a lockfile entry: npm records `name` when an alias installs it under another folder. */
function realName(lockPath, entry) {
  return entry.name ?? packageName(lockPath);
}

/** The lockfile path of the package that contains `lockPath` ("" for the project root). */
function parentPath(lockPath) {
  const at = lockPath.lastIndexOf("node_modules/");
  return at <= 0 ? "" : lockPath.slice(0, at - 1);
}

/** Where Node resolves dependency `key` from the package at `lockPath`: the nearest node_modules up the tree. */
function resolveInLock(packages, lockPath, key) {
  let base = lockPath;
  for (;;) {
    const candidate = `${base ? `${base}/` : ""}node_modules/${key}`;
    if (Object.hasOwn(packages, candidate)) return packages[candidate];
    if (base === "") return undefined;
    base = parentPath(base);
  }
}

/**
 * True when the package declares the module: by name, or by any dependency that resolves
 * to a copy of it (npm aliases in any spelling, tarball URLs, git specs).
 */
function declaresModule(packages, lockPath, declared, module) {
  return Object.keys(declared).some((key) => {
    if (key === module) return true;
    const target = resolveInLock(packages, lockPath, key);
    return target !== undefined && realName(`node_modules/${key}`, target) === module;
  });
}

function lockPackages(lock) {
  const packages = lock && typeof lock === "object" ? lock.packages : undefined;
  if (!packages || typeof packages !== "object") throw new Error("lockfile has no packages map (lockfileVersion 2 or 3 needed)");
  return packages;
}

/** Why the lockfile no longer matches the rule's reviewed graph, or null when it still does. */
function graphMismatch(packages, rule) {
  const copies = [];
  const dependents = new Set();
  for (const [lockPath, entry] of Object.entries(packages)) {
    if (realName(lockPath, entry) === rule.module) copies.push({ lockPath, entry });
    // devDependencies too: npm records them only on the root, which is the project itself.
    const declared = { ...entry.dependencies, ...entry.devDependencies, ...entry.optionalDependencies, ...entry.peerDependencies };
    if (declaresModule(packages, lockPath, declared, rule.module)) dependents.add(lockPath === "" ? "(this project)" : realName(lockPath, entry));
  }
  if (copies.length === 0) return `no installed copy of ${rule.module} in the lockfile`;
  for (const { lockPath, entry } of copies) {
    if (!rule.versions.includes(entry.version)) return `${lockPath} is ${entry.version}, not a reviewed version (${rule.versions.join(", ")})`;
    if (entry.dev !== true) return `${lockPath} is reachable outside dev dependencies`;
  }
  const unreviewed = [...dependents].filter((name) => !rule.dependents.includes(name)).sort();
  if (unreviewed.length > 0) return `unreviewed dependents of ${rule.module}: ${unreviewed.join(", ")}`;
  return null;
}

/** Why no rule accepts the finding, or null when one does. */
function rejection(finding, packages, rules) {
  if (finding.severity === UNEXCEPTABLE_SEVERITY) return "critical advisories are never accepted";
  const rule = rules.find((r) => r.module === finding.module && Object.hasOwn(r.advisories, finding.advisory));
  if (!rule) return "no reviewed rule names this advisory";
  if (rule.advisories[finding.advisory] !== finding.range) {
    return `advisory range is now "${finding.range}", reviewed "${rule.advisories[finding.advisory]}"`;
  }
  return graphMismatch(packages, rule);
}

/** The report's own count of high and critical entries; throws when it is missing. */
function reportedGatedCount(audit) {
  const counts = audit.metadata?.vulnerabilities;
  const values = GATED_SEVERITIES.map((sev) => counts?.[sev]);
  if (!values.every((n) => Number.isInteger(n) && n >= 0)) throw new Error("npm audit output has no high/critical counts in metadata.vulnerabilities");
  return values.reduce((a, b) => a + b, 0);
}

/** True when a high or critical advisory sits somewhere along the entry's cause chain. */
function hasGatedCause(vulnerabilities, module, seen = new Set()) {
  if (seen.has(module)) return false;
  seen.add(module);
  const vuln = vulnerabilities[module];
  if (!vuln || !Array.isArray(vuln.via)) return false;
  return vuln.via.some((via) => {
    if (typeof via !== "string") return GATED_SEVERITIES.includes(via?.severity);
    const next = vulnerabilities[via];
    return Boolean(next) && GATED_SEVERITIES.includes(next.severity) && hasGatedCause(vulnerabilities, via, seen);
  });
}

export function evaluateAudit(audit, lock, rules) {
  const vulnerabilities = audit && typeof audit === "object" ? audit.vulnerabilities : undefined;
  if (!vulnerabilities || typeof vulnerabilities !== "object") throw new Error("npm audit output has no vulnerabilities map");
  const reportedCount = reportedGatedCount(audit);
  const packages = lockPackages(lock);
  const blocking = [];
  const accepted = [];
  let gatedEntries = 0;

  for (const [module, vuln] of Object.entries(vulnerabilities)) {
    if (!Array.isArray(vuln?.via)) throw new Error(`npm audit entry ${module} has no via list`);
    const entryBase = { module, range: vuln.range ?? "", severity: String(vuln.severity) };
    if (!KNOWN_SEVERITIES.includes(vuln.severity)) {
      blocking.push({ ...entryBase, advisory: "(entry)", reason: `unknown severity "${vuln.severity}"` });
      continue;
    }
    if (GATED_SEVERITIES.includes(vuln.severity)) {
      gatedEntries += 1;
      if (vuln.via.length === 0) blocking.push({ ...entryBase, advisory: "(entry)", reason: "flagged with nothing listed as the cause" });
    }
    const blockedBefore = blocking.length;
    for (const via of vuln.via) {
      if (typeof via === "string") {
        // A package flagged through another: that package's own advisories decide it, and
        // hasGatedCause above checks the chain ends in one; an unresolvable reference blocks.
        if (GATED_SEVERITIES.includes(vuln.severity) && !Object.hasOwn(vulnerabilities, via)) {
          blocking.push({ ...entryBase, advisory: `via ${via}`, reason: `flagged through ${via}, which the report does not list` });
        }
        continue;
      }
      const id = String(via?.url ?? "").match(ADVISORY_ID)?.[0] ?? String(via?.url ?? via?.title ?? "unknown advisory");
      const finding = { advisory: id, module, range: via?.range, severity: String(via?.severity) };
      if (!KNOWN_SEVERITIES.includes(via?.severity)) {
        blocking.push({ ...finding, reason: `unknown severity "${via?.severity}"` });
        continue;
      }
      if (!GATED_SEVERITIES.includes(via.severity)) continue;
      const reason = rejection(finding, packages, rules);
      if (reason) blocking.push({ ...finding, reason });
      else accepted.push(finding);
    }
    // Checked last, so an entry already blocked for a more specific reason is reported once.
    const blockedHere = blocking.length > blockedBefore;
    if (GATED_SEVERITIES.includes(vuln.severity) && vuln.via.length > 0 && !blockedHere && !hasGatedCause(vulnerabilities, module)) {
      blocking.push({ ...entryBase, advisory: "(entry)", reason: "no high or critical advisory along its cause chain" });
    }
  }
  if (gatedEntries !== reportedCount) {
    blocking.push({
      advisory: "(report)",
      module: "*",
      range: "",
      severity: "high",
      reason: `the report counts ${reportedCount} high/critical entries but lists ${gatedEntries}`,
    });
  }
  return { blocking, accepted };
}
