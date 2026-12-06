import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import { GeneratedTask, GeneratedTaskSchema, ValidationEvidence } from "./schema";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const TaskBatchSchema = z.object({
  tasks: z.array(GeneratedTaskSchema),
});

const taskItemGeminiSchema = {
  type: Type.OBJECT,
  properties: {
    task_id: { type: Type.STRING },
    category: { type: Type.STRING, enum: ["new_feature", "feature_change", "bug_fix"] },
    problem_statement: { type: Type.STRING },
    target_files: { type: Type.ARRAY, items: { type: Type.STRING } },
    reference_solution_files: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          path: { type: Type.STRING },
          content: { type: Type.STRING },
        },
        required: ["path", "content"],
      },
    },
    test_files: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          path: { type: Type.STRING },
          content: { type: Type.STRING },
        },
        required: ["path", "content"],
      },
    },
  },
  required: [
    "task_id",
    "category",
    "problem_statement",
    "target_files",
    "reference_solution_files",
    "test_files",
  ],
};

export async function generateInitialTasks(repoContext: string, count = 3): Promise<GeneratedTask[]> {
  const prompt = `
You are an expert Staff Software Engineer creating benchmark coding tasks from a repository.
Analyze the codebase and generate ${count} distinct, realistic software engineering tasks:
1. One "new_feature"
2. One "feature_change"
3. One "bug_fix"

RULES:
- Match the repository's existing test framework (e.g., Vitest, Jest).
- Do NOT overwrite or delete existing tests; create new test files or extend existing ones cleanly so existing regression tests still run.
- Ensure test_files FAIL against the current codebase and PASS once reference_solution_files are applied.
- Provide COMPLETE file contents for every modified or created file.

REPOSITORY CONTEXT:
${repoContext}
`;

  const response = await ai.models.generateContent({
    model: "gemini-3.5-flash-lite",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tasks: {
            type: Type.ARRAY,
            items: taskItemGeminiSchema,
          },
        },
        required: ["tasks"],
      },
      temperature: 0.4,
    },
  });

  if (!response.text) throw new Error("Empty response from Gemini.");
  return TaskBatchSchema.parse(JSON.parse(response.text)).tasks;
}

export async function repairTask(
  repoContext: string,
  failedTask: GeneratedTask,
  evidence: ValidationEvidence
): Promise<GeneratedTask> {
  const failureReason = !evidence.base_tests_failed
    ? "The generated test_files PASSED on the unpatched base repo. Tests must FAIL before the reference solution is applied."
    : `The tests FAILED after applying reference_solution_files. Test output:\n${evidence.patched_run_output}`;

  const prompt = `
Your previous benchmark coding task failed automated Fail-to-Pass sandbox verification.
Fix the task's test_files and/or reference_solution_files so that:
1. test_files FAIL on the unpatched repository.
2. ALL tests (new and existing) PASS after reference_solution_files are applied.

FAILURE DIAGNOSIS:
${failureReason}

PREVIOUS TASK JSON:
${JSON.stringify(failedTask, null, 2)}

REPOSITORY CONTEXT:
${repoContext}
`;

  const response = await ai.models.generateContent({
    model: "gemini-3.5-flash-lite",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: taskItemGeminiSchema,
      temperature: 0.2,
    },
  });

  if (!response.text) throw new Error("Empty response from Gemini.");
  return GeneratedTaskSchema.parse(JSON.parse(rawText(response.text)));
}

function rawText(text: string): string {
  return text.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim();
}
