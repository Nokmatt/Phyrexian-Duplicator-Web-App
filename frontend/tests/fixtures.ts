import { test as base, expect } from "@playwright/test";

// Tests remain offline unless they explicitly replace this route.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("**/api/automatic-checkpoints", route => route.fulfill({ json: [] }));
    await page.route("**/api/finished-drafts", route => route.fulfill({ json: [] }));
    await page.route("**/api/preparations/*/draft-status", route => route.fulfill({ json: {pending:false,error:null,saved:true} }));
    await page.route("**/api/preparations/*/draft-settings", route => route.fulfill({ json: {ok:true} }));
    await use(page);
  },
});
export { expect };
