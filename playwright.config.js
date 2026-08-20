import { defineConfig } from "@playwright/test";

function timestamp(date) {
  const iso = date.toISOString();
  const day = iso.slice(0, 10).replaceAll("-", "");
  const time = iso.slice(11, 19).replaceAll(":", "");
  const milliseconds = iso.slice(20, 23);
  return `${day}-${time}-${milliseconds}`;
}

function inferRunName(args) {
  const command = args.join(" ").replaceAll("\\", "/");
  if (command.includes("tests/smoke/message.spec.js")) return "message";
  if (command.includes("tests/smoke")) return "smoke";
  if (command.includes("tests/workspace-conversation")) {
    return "workspace-conversation";
  }
  if (command.includes("tests/task-sidebar")) return "task-sidebar";
  if (command.includes("tests/task-input")) return "task-input";
  if (command.includes("tests/auth/login.spec.js")) return "login";
  if (command.includes("tests/auth/register.spec.js")) return "register";
  if (command.includes("tests/auth")) return "auth";
  return "all";
}

const runId = process.env.PLAYWRIGHT_RUN_ID ??
  `${timestamp(new Date())}-${inferRunName(process.argv.slice(2))}`;
process.env.PLAYWRIGHT_RUN_ID = runId;
const listOnly = process.argv.includes("--list");

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 3 * 60 * 1000,
  expect: {
    timeout: 2 * 60 * 1000,
  },
  reporter: listOnly
    ? [["list"]]
    : [
        ["list"],
        ["html", {
          open: "never",
          outputFolder: `playwright-report/${runId}`,
        }],
      ],
  outputDir: `test-results/${runId}`,
  use: {
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
