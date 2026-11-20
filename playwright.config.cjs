const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./e2e",
  projects: [
    { name: "Chromium", use: { browserName: "chromium" } },
    { name: "Mobile WebKit", grep: /390px/, use: { browserName: "webkit", isMobile: true, hasTouch: true } }
  ]
});
