import { expect, test as base } from "@playwright/test";
import { launchMobileWork } from "../mobilework-app.js";

const MOBILEWORK_READY_TIMEOUT = 2 * 60 * 1000;

async function waitForMobileWorkReady(page) {
  await expect
    .poll(
      async () => {
        const bodyText = await page
          .locator("body")
          .innerText()
          .catch(() => "");
        if (
          !bodyText ||
          bodyText.includes("正在准备 MobileWork") ||
          bodyText.includes("正在启动 MobileWork")
        ) {
          return false;
        }

        const authPageReady =
          /#\/(?:login|register)$/.test(page.url()) &&
          (await page
            .getByPlaceholder("请输入用户名")
            .isVisible()
            .catch(() => false));
        const mainPageReady = await page
          .locator('[data-sidebar="sidebar"]')
          .isVisible()
          .catch(() => false);

        return authPageReady || mainPageReady;
      },
      {
        message:
          "MobileWork 在规定时间内没有完成启动，未进入登录、注册或主页面。",
        timeout: MOBILEWORK_READY_TIMEOUT,
        intervals: [500, 1_000],
      },
    )
    .toBe(true);
}

export const test = base.extend({
  mobilework: async ({}, use) => {
    const app = await launchMobileWork();
    try {
      await use(app);
    } finally {
      await app.close();
    }
  },

  page: async ({ mobilework }, use) => {
    await waitForMobileWorkReady(mobilework.page);
    await use(mobilework.page);
  },
});

export { expect };
