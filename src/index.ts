import "dotenv/config";
import fs from "fs";
import path from "path";
import { ingestRepository } from "./ingestor";
import { generateInitialTasks, repairTask } from "./generator";
import { verifyTaskInSandbox } from "./sandbox";
import { ValidatedTaskPackage } from "./schema";

const MAX_REPAIR_ATTEMPTS = 3;

async function main() {
  const targetRepo = process.argv[2];
  const testCommand = process.argv[3] || "npm test";

  if (!targetRepo) {
    console.error("Usage: npx tsx src/index.ts <path-to-target-repo> [test-command]");
    process.exit(1);
  }

  const resolvedRepo = path.resolve(targetRepo);
  console.log(`[1/4] Ingesting repository: ${resolvedRepo}`);
  const context = ingestRepository(resolvedRepo);

  console.log(`[2/4] Generating candidate tasks via Gemini 3.5 Flash-Lite...`);
  const candidates = await generateInitialTasks(context, 3);
  console.log(`      Generated ${candidates.length} candidate tasks.`);

  console.log(`[3/4] Running Fail-to-Pass & Regression verification (with self-healing)...`);
  const validatedPackages: ValidatedTaskPackage[] = [];

  for (let currentTask of candidates) {
    let validated = false;

    for (let attempt = 1; attempt <= MAX_REPAIR_ATTEMPTS; attempt++) {
      process.stdout.write(`      [${currentTask.task_id}] Attempt ${attempt}/${MAX_REPAIR_ATTEMPTS}... `);
      const evidence = verifyTaskInSandbox(resolvedRepo, currentTask, attempt, testCommand);

      if (evidence.is_valid) {
        console.log(`PASSED (${evidence.execution_mode} | Fail->Pass + Regression verified)`);
        validatedPackages.push({ task: currentTask, evidence });
        validated = true;
        break;
      }

      console.log(
        `FAILED (BaseFailed=${evidence.base_tests_failed}, PatchedPassed=${evidence.patched_tests_passed})`
      );

      if (attempt < MAX_REPAIR_ATTEMPTS) {
        console.log(`      -> Self-healing [${currentTask.task_id}] using failure logs...`);
        currentTask = await repairTask(context, currentTask, evidence);
      }
    }

    if (!validated) {
      console.log(`      [${currentTask.task_id}] REJECTED after ${MAX_REPAIR_ATTEMPTS} attempts.`);
    }
  }

  const outputDir = path.resolve("output");
  fs.mkdirSync(outputDir, { recursive: true });
  const outFile = path.join(outputDir, `validated-tasks-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify(validatedPackages, null, 2));

  console.log(`[4/4] Done! Saved ${validatedPackages.length}/${candidates.length} verified tasks to ${outFile}`);
}

main().catch((err) => {
  console.error("Pipeline error:", err);
  process.exit(1);
});
