import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const CREDENTIALS_PATH = path.join(PROJECT_ROOT, "test-credentials.local.json");

/**
 * 读取固定测试账号凭据
 * @returns {{ username: string, password: string } | null}
 */
export function getFixedCredentials() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    return null;
  }
  try {
    const content = fs.readFileSync(CREDENTIALS_PATH, "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * 确保已登录固定测试账号（如果凭据文件存在）
 * 用法：在测试开头调用 await ensureLoggedIn(page)
 *
 * @param {import('@playwright/test').Page} page
 * @param {object} [options]
 * @param {number} [options.timeout=15000] - 登录超时时间（毫秒）
 * @returns {Promise<boolean>} - true: 已是目标账号或登录成功；false: 无凭据文件或登录失败
 */
export async function ensureLoggedIn(page, options = {}) {
  const { timeout = 15000 } = options;
  const creds = getFixedCredentials();

  if (!creds) {
    // 无凭据文件，跳过
    return false;
  }

  const { username, password } = creds;

  // 检查当前登录状态
  const currentUrl = page.url();

  // 已在工作区，检查是否是目标账号
  if (/#\/workspace/.test(currentUrl)) {
    const bodyText = await page.locator("body").innerText().catch(() => "");

    // 如果侧栏显示目标用户名，说明已登录正确账号
    if (bodyText.includes(username)) {
      return true;
    }

    // 当前是其他账号，需要退出
    await logoutIfNeeded(page);
  }

  // 已在登录/注册页，直接登录
  if (/#\/(login|register)$/.test(page.url())) {
    return await loginWithCredentials(page, username, password, { timeout });
  }

  return false;
}

/**
 * 如果已登录，则退出（兼容现有 auth 测试的逻辑）
 * @param {import('@playwright/test').Page} page
 */
async function logoutIfNeeded(page) {
  const currentUrl = page.url();
  if (/#\/(login|register)$/.test(currentUrl)) {
    return; // 已在登录/注册页
  }

  // 尝试打开账号菜单
  const triggers = [
    page.getByRole("button", { name: "账号", exact: true }),
    page.locator('button[title^="账号"]'),
    page.locator('[data-sidebar="sidebar"] button:has(img[alt])').last(),
  ];

  for (const trigger of triggers) {
    if (await trigger.isVisible({ timeout: 2000 }).catch(() => false)) {
      await trigger.click().catch(() => {});
      await page.waitForTimeout(500);
      break;
    }
  }

  // 点击退出登录
  const logoutBtn = page.getByText("退出登录", { exact: true });
  if (await logoutBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await logoutBtn.click({ force: true }).catch(() => {});
    await page.waitForTimeout(500);

    // 确认弹窗
    const confirmBtn = page.getByRole("button", { name: "确认登出", exact: true });
    if (await confirmBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await confirmBtn.click().catch(() => {});
    }

    await page.waitForURL(/#\/login$/, { timeout: 10000 }).catch(() => {});
  }
}

/**
 * 使用给定凭据登录
 * @param {import('@playwright/test').Page} page
 * @param {string} username
 * @param {string} password
 * @param {object} [options]
 * @param {number} [options.timeout=15000]
 * @returns {Promise<boolean>} - 登录是否成功
 */
async function loginWithCredentials(page, username, password, options = {}) {
  const { timeout = 15000 } = options;

  try {
    // 如果在注册页，先跳转到登录页
    if (page.url().endsWith("#/register")) {
      const loginLink = page.getByRole("link", { name: "立即登录", exact: true });
      if (await loginLink.isVisible({ timeout: 2000 }).catch(() => false)) {
        await loginLink.click();
        await page.waitForURL(/#\/login$/, { timeout: 5000 });
      }
    }

    // 填写表单
    await page.getByPlaceholder("请输入用户名").fill(username);
    await page.getByPlaceholder("请输入密码").fill(password);

    // 勾选"记住登录"
    const rememberCheckbox = page.getByRole("checkbox");
    if (await rememberCheckbox.isVisible({ timeout: 1000 }).catch(() => false)) {
      const isChecked = await rememberCheckbox.isChecked().catch(() => false);
      if (!isChecked) {
        await rememberCheckbox.check();
      }
    }

    // 点击登录
    await page.getByRole("button", { name: /登\s*录/ }).click();

    // 等待进入工作区
    await page.waitForURL(/#\/workspace/, { timeout });

    return true;
  } catch {
    return false;
  }
}
