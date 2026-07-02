// Build the Tests/Coverage commit trailer from the vitest JSON artifacts
// that `pnpm -r test:coverage` leaves behind in each package:
//   packages/<pkg>/test-results.json           (vitest json reporter)
//   packages/<pkg>/coverage/coverage-summary.json (v8 json-summary reporter)
//
// Prints two lines on stdout, e.g.
//   Tests: 47 passed, 0 failed (unit 40, integration 7)
//   Coverage: shared 95.2%, backend 86.1% stmts
//
// Exits non-zero if any test failed or if no tests ran at all, so the
// commit script can refuse to commit.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PACKAGES_DIR = 'packages';
const PACKAGE_ORDER = ['shared', 'backend', 'frontend'];
const INTEGRATION_SUFFIXES = ['.int.test.ts', '.int.test.tsx'];

const isIntegrationFile = (filePath) =>
  INTEGRATION_SUFFIXES.some((suffix) => filePath.endsWith(suffix));

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

const discovered = readdirSync(PACKAGES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const packages = [
  ...PACKAGE_ORDER.filter((name) => discovered.includes(name)),
  ...discovered.filter((name) => !PACKAGE_ORDER.includes(name)),
];

let passed = 0;
let failed = 0;
let unit = 0;
let integration = 0;
const coverageParts = [];

for (const pkg of packages) {
  const resultsPath = join(PACKAGES_DIR, pkg, 'test-results.json');
  if (!existsSync(resultsPath)) {
    continue;
  }
  const results = readJson(resultsPath);
  passed += results.numPassedTests;
  failed += results.numFailedTests;

  let pkgTestCount = 0;
  for (const file of results.testResults ?? []) {
    for (const test of file.assertionResults ?? []) {
      pkgTestCount += 1;
      if (test.status === 'passed') {
        if (isIntegrationFile(file.name)) {
          integration += 1;
        } else {
          unit += 1;
        }
      }
    }
  }

  const summaryPath = join(PACKAGES_DIR, pkg, 'coverage', 'coverage-summary.json');
  if (pkgTestCount > 0 && existsSync(summaryPath)) {
    const pct = readJson(summaryPath).total?.statements?.pct;
    if (typeof pct === 'number') {
      coverageParts.push(`${pkg} ${pct.toFixed(1)}%`);
    }
  }
}

if (failed > 0) {
  console.error(`Refusing to build trailer: ${failed} test(s) failed.`);
  process.exit(1);
}
if (passed === 0) {
  console.error(
    'Refusing to build trailer: no tests ran. Every commit beyond the initial scaffolding needs real test numbers.',
  );
  process.exit(1);
}

console.log(`Tests: ${passed} passed, ${failed} failed (unit ${unit}, integration ${integration})`);
if (coverageParts.length > 0) {
  console.log(`Coverage: ${coverageParts.join(', ')} stmts`);
}
