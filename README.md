# Coding Task Factory — Innodata AI Hackathon 2026

An automated, self-healing pipeline that ingests any TypeScript/JavaScript repository and produces verified, benchmark-ready software engineering tasks (`new_feature`, `feature_change`, `bug_fix`) complete with problem statements, reference patches, automated test suites, and deterministic **Fail-to-Pass + Regression** execution evidence.

## Architecture & Pipeline
1. **Repository Ingestor (`src/ingestor.ts`):** Scans repository structure, `package.json`, source files, and existing test suites.
2. **Structured Task Synthesizer (`src/generator.ts`):** Uses Gemini (`gemini-3.5-flash-lite`) with strict JSON Schema enforcement and Zod validation to generate distinct engineering tasks tailored to the target repo's test runner.
3. **Isolated Verification Sandbox (`src/sandbox.ts`):**
   - Clones the clean target repository into an ephemeral workspace (supports `--network none` Docker isolation with automatic local fallback).
   - **Fail-to-Pass Gate:** Applies *only* the generated test suite first and proves it **fails** on the unpatched repository (`base_tests_failed: true`).
   - **Patch & Regression Gate:** Applies the reference solution and proves both new tests and existing baseline tests **pass** (`patched_tests_passed: true`, `regression_tests_passed: true`).
   - **Unified Git Diff Artifacts:** Captures clean `test_git_diff` and `reference_git_diff` patches.
4. **Self-Healing Reflection Loop (`src/index.ts`):** Feeds compiler or test failure logs back to the LLM (up to 3 attempts) to repair flawed patches or tests, rejecting any task that fails strict verification.

## Quickstart
```bash
npm install
cp .env.example .env # Add GEMINI_API_KEY
npx tsx src/index.ts ../sample-repo
```

## Validation Evidence
Verified task packages (including problem statements, unified `git diff` patches, and full test logs) are exported to `output/validated-tasks-*.json`.
