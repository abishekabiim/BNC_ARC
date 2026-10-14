/**
 * Tiny CLI used by the Claude Code worker loop to validate DSL before
 * pushing it to the browser:  npx tsx src/validate-cli.ts <dsl-file>
 * Prints a one-line OK summary or the DSL error and exits non-zero.
 */
import fs from "node:fs";
import { runScript } from "../../frontend/src/cad/executor";

const file = process.argv[2];
if (!file) {
  console.error("usage: tsx validate-cli.ts <dsl-file>");
  process.exit(2);
}
try {
  const { multiBody, paramDefs } = runScript(fs.readFileSync(file, "utf8"));
  const bodies = multiBody?.bodies.map((b) => b.name) ?? [];
  console.log(
    `OK bodies=[${bodies.join(", ")}] params=[${paramDefs.map((p) => p.label).join(", ")}]`,
  );
} catch (err) {
  console.error(`DSL ERROR: ${(err as Error).message}`);
  process.exit(1);
}
