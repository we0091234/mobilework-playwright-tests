import { expect, test as base } from "@playwright/test";
import { launchMobileWork } from "../mobilework-app.js";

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
    await use(mobilework.page);
  },
});

export { expect };
