import fs from "fs";
import os from "os";
import path from "path";
import { execSync } from "child_process";
import { GeneratedTask, ValidationEvidence } from "./schema";

function isDockerAvailable(): boolean {
  try {
    execSync("docker info", { stdio: "ignore", timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

function runCommand(workDir: string, cmd: string, useDocker: boolean): { passed: boolean; output: string } {
  const execCmd = useDocker
    ? `docker run --rm --network none -v "${workDir}:/app" -w /app node:20-alpine sh -c "${cmd}"`
    : cmd;

  try {
    const stdout = execSync(execCmd, {
      cwd: workDir,
      stdio: "pipe",
      timeout: 45000,
    }).toString();
    return { passed: true, output: stdout.slice(-1500) };
  } catch (err: any) {
    const out = (err.stdout?.toString() || "") + "\n" + (err.stderr?.toString() || "");
    return { passed: false, output: out.slice(-1500) };
  }
}

function getGitDiff(workDir: string): string {
  try {
    execSync("git add -N .", { cwd: workDir, stdio: "ignore" });
    return execSync("git diff", { cwd: workDir, stdio: "pipe" }).toString();
  } catch {
    return "";
  }
}

function writeFiles(baseDir: string, files: { path: string; content: string }[]) {
  for (const file of files) {
    const fullPath = path.join(baseDir, file.path);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.content, "utf-8");
  }
}

export function verifyTaskInSandbox(
  sourceRepoPath: string,
  task: GeneratedTask,
  attemptsUsed: number,
  testCommand = "npm test"
): ValidationEvidence {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `task-eval-${task.task_id}-`));
  const useDocker = isDockerAvailable();

  try {
    // 1. Copy clean repo state
    fs.cpSync(sourceRepoPath, tempDir, { recursive: true });

    // 2. Apply ONLY the generated test suite & capture test_git_diff
    writeFiles(tempDir, task.test_files);
    const testGitDiff = getGitDiff(tempDir);

    // 3. Run tests on base repo -> MUST FAIL
    const baseRun = runCommand(tempDir, testCommand, useDocker);
    const baseTestsFailed = !baseRun.passed;

    // 4. Apply reference solution implementation
    writeFiles(tempDir, task.reference_solution_files);

    // 5. Run ALL tests (new + existing regression tests) -> MUST PASS
    const patchedRun = runCommand(tempDir, testCommand, useDocker);
    const patchedTestsPassed = patchedRun.passed;

    // 6. Capture full git diff (tests + reference solution)
    const referenceGitDiff = getGitDiff(tempDir);

    return {
      task_id: task.task_id,
      is_valid: baseTestsFailed && patchedTestsPassed,
      base_tests_failed: baseTestsFailed,
      patched_tests_passed: patchedTestsPassed,
      regression_tests_passed: patchedTestsPassed,
      attempts_used: attemptsUsed,
      execution_mode: useDocker ? "docker" : "local",
      test_git_diff: testGitDiff,
      reference_git_diff: referenceGitDiff,
      base_run_output: baseRun.output,
      patched_run_output: patchedRun.output,
      timestamp: new Date().toISOString(),
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
