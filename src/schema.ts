import { z } from "zod";

export const GeneratedTaskSchema = z.object({
  task_id: z.string().describe("Unique kebab-case slug, e.g., feat-discount-code"),
  category: z.enum(["new_feature", "feature_change", "bug_fix"]),
  problem_statement: z.string().describe("Clear requirements without leaking implementation details."),
  target_files: z.array(z.string()),
  reference_solution_files: z.array(
    z.object({
      path: z.string(),
      content: z.string().describe("Complete updated file content."),
    })
  ),
  test_files: z.array(
    z.object({
      path: z.string(),
      content: z.string().describe("Complete automated test file content."),
    })
  ),
});

export type GeneratedTask = z.infer<typeof GeneratedTaskSchema>;

export interface ValidationEvidence {
  task_id: string;
  is_valid: boolean;
  base_tests_failed: boolean;
  patched_tests_passed: boolean;
  regression_tests_passed: boolean;
  attempts_used: number;
  execution_mode: "docker" | "local";
  test_git_diff: string;
  reference_git_diff: string;
  base_run_output: string;
  patched_run_output: string;
  timestamp: string;
}

export interface ValidatedTaskPackage {
  task: GeneratedTask;
  evidence: ValidationEvidence;
}
