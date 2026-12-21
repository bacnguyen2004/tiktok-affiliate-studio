import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const scriptsDir = path.resolve(fileURLToPath(new URL(".", import.meta.url)));
const tests = readdirSync(scriptsDir)
  .filter((f) => f.startsWith("test-") && f.endsWith(".mjs"))
  .sort();

let passed = 0;
let failed = 0;

for (const file of tests) {
  const full = path.join(scriptsDir, file);
  try {
    const out = execFileSync(process.execPath, [full], { encoding: "utf8", stdio: "pipe" }).trim();
    const lastLine = out.split(/\r?\n/).pop() || "ok";
    console.log(`PASS  ${file} — ${lastLine}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL  ${file}`);
    if (err.stdout) console.error(String(err.stdout).trim());
    if (err.stderr) console.error(String(err.stderr).trim());
    failed += 1;
  }
}

console.log(`\nSummary: ${passed}/${tests.length} test suites passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
