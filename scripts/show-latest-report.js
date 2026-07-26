import { access, readdir } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const reportsRoot = path.join(projectRoot, "playwright-report");

async function hasIndex(directory) {
  try {
    await access(path.join(directory, "index.html"));
    return true;
  } catch {
    return false;
  }
}

async function findLatestReport() {
  let entries;
  try {
    entries = await readdir(reportsRoot, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === "object" && error.code === "ENOENT") {
      throw new Error("还没有 Playwright HTML 报告，请先运行测试。");
    }
    throw error;
  }

  const directories = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse();

  for (const name of directories) {
    const candidate = path.join(reportsRoot, name);
    if (await hasIndex(candidate)) return candidate;
  }

  if (await hasIndex(reportsRoot)) return reportsRoot;
  throw new Error("没有找到有效的 Playwright HTML 报告，请先运行测试。");
}

const latestReport = await findLatestReport();

if (process.argv.includes("--path-only")) {
  console.log(latestReport);
  process.exit(0);
}

console.log(`打开最新报告：${latestReport}`);

const playwrightCli = path.join(
  projectRoot,
  "node_modules",
  "@playwright",
  "test",
  "cli.js",
);
const child = spawn(
  process.execPath,
  [playwrightCli, "show-report", latestReport],
  {
    cwd: projectRoot,
    stdio: "inherit",
  },
);

child.once("exit", (code) => {
  process.exitCode = code ?? 1;
});
child.once("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
