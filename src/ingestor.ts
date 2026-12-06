import fs from "fs";
import path from "path";

const IGNORED_DIRS = new Set(["node_modules", ".git", "dist", "build", "coverage"]);
const ALLOWED_EXTS = new Set([".ts", ".js", ".json"]);

export function ingestRepository(repoPath: string, maxChars = 35000): string {
  const fileSummaries: string[] = [];
  let totalChars = 0;

  function walk(currentDir: string) {
    if (totalChars >= maxChars) return;
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const fullPath = path.join(currentDir, entry.name);
      const relPath = path.relative(repoPath, fullPath);

      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (ALLOWED_EXTS.has(path.extname(entry.name)) && entry.name !== "package-lock.json") {
        const content = fs.readFileSync(fullPath, "utf-8");
        const block = `\n--- FILE: ${relPath} ---\n${content}\n`;
        if (totalChars + block.length <= maxChars) {
          fileSummaries.push(block);
          totalChars += block.length;
        }
      }
    }
  }

  walk(repoPath);
  return fileSummaries.join("");
}
