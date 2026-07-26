import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const DEFAULT_EXE_PATH = String.raw`D:\softWare\mobilework\MobileWork.exe`;
const DEFAULT_CDP_PORT = 9227;
const MOBILEWORK_CDP_PORTS = [9223, 9224, 9225, 9226, 9227];
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL_CONFIG_PATH = path.join(PROJECT_ROOT, "mobilework.config.local.json");

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function readLocalConfig() {
  try {
    const content = await readFile(LOCAL_CONFIG_PATH, "utf8");
    return JSON.parse(content);
  } catch (error) {
    if (error && typeof error === "object" && error.code === "ENOENT") return {};
    throw new Error(
      `Failed to read ${LOCAL_CONFIG_PATH}: ` +
      `${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function waitForCdp(endpoint, process, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError;

  while (Date.now() < deadline) {
    if (process.exitCode !== null) {
      throw new Error(
        `MobileWork exited before Playwright could connect (exit code ${process.exitCode}). ` +
        "Please close any already-running MobileWork instance and retry.",
      );
    }

    try {
      const response = await fetch(`${endpoint}/json/version`);
      if (response.ok) return;
      lastError = new Error(`CDP health check returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }

    await delay(500);
  }

  throw new Error(
    `Timed out waiting for MobileWork at ${endpoint}. ` +
    `Last error: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

async function findRunningMobileWork(preferredPort) {
  const ports = [preferredPort, ...MOBILEWORK_CDP_PORTS]
    .filter((port, index, values) => values.indexOf(port) === index);

  for (const port of ports) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (!response.ok) continue;

      const version = await response.json();
      if (String(version["User-Agent"] ?? "").includes("MobileWork/")) {
        return `http://127.0.0.1:${port}`;
      }
    } catch {
      // The port is not serving a CDP endpoint.
    }
  }

  return null;
}

async function findMainWindow(browser, timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        const title = await page.title().catch(() => "");
        if (/MobileWork/i.test(title)) return page;

        const hasAppRoot = await page.locator("#root").count().catch(() => 0);
        if (hasAppRoot > 0) return page;
      }
    }
    await delay(500);
  }

  throw new Error("Connected to MobileWork, but its main window was not found.");
}

export async function launchMobileWork() {
  const config = await readLocalConfig();
  const executablePath = path.resolve(
    process.env.MOBILEWORK_EXE ?? config.executablePath ?? DEFAULT_EXE_PATH,
  );
  const cdpPort = Number(
    process.env.MOBILEWORK_CDP_PORT ?? config.cdpPort ?? DEFAULT_CDP_PORT,
  );

  if (!Number.isInteger(cdpPort) || cdpPort < 1 || cdpPort > 65_535) {
    throw new Error(`Invalid MobileWork CDP port: ${cdpPort}`);
  }

  await access(executablePath);

  const runningEndpoint = await findRunningMobileWork(cdpPort);
  if (runningEndpoint) {
    const browser = await chromium.connectOverCDP(runningEndpoint);
    const page = await findMainWindow(browser, 30_000);
    await page.bringToFront();

    return {
      browser,
      page,
      async close() {
        await browser.close().catch(() => {});
      },
    };
  }

  const endpoint = `http://127.0.0.1:${cdpPort}`;
  const appProcess = spawn(executablePath, [], {
    env: {
      ...process.env,
      OPENWORK_ELECTRON_REMOTE_DEBUG_PORT: String(cdpPort),
    },
    stdio: "ignore",
    windowsHide: false,
  });

  try {
    await waitForCdp(endpoint, appProcess, 45_000);
    const browser = await chromium.connectOverCDP(endpoint);
    const page = await findMainWindow(browser, 30_000);
    await page.bringToFront();

    return {
      browser,
      page,
      async close() {
        await browser.close().catch(() => {});
        if (appProcess.exitCode === null) appProcess.kill();
      },
    };
  } catch (error) {
    if (appProcess.exitCode === null) appProcess.kill();
    throw error;
  }
}
