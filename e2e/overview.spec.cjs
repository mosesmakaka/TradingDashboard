/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : e2e/overview.spec.cjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
const { test, expect } = require("@playwright/test");
const path = require("node:path");

const portfolio = {
  account: { name: "Example", exchange: "Nairobi Securities Exchange (NSE)", currency: "KES", cash: 1000 },
  assumptions: { exitFeePct: 1.5, withholdingTaxPct: 5, scenarioMonths: 6, includeDividends: true,
    shocks: { bear: {}, base: {}, bull: {} } },
  trades: [{ id: "example", date: "2026-10-01", ticker: "DEMO", side: "buy", qty: 100, price: 40, total: 4000 }],
  unfilledOrders: [], unreconciled: [], openItems: [], appSnapshots: [],
  orderBook: { ticker: "", capturedAt: "", last: 0, bids: [], offers: [] }
};
function prices(values) {
  const snapshots = values.map((price, i) => {
    const date = "2026-11-" + (10+i);
    return { date, asOf: date+"T13:00:00Z", source: "MansaAPI Nairobi Securities Exchange", label: "Quote snapshot",
      quotes: { DEMO: {price, asOf: date} } };
  });
  return { updated: snapshots.at(-1).date, fx: {kesPer:{KES:1},asOf:"2026-11-10"},
    stocks:{DEMO:{name:"Example equity",sector:"Example",lo52:35,hi52:60,dividends:[]}}, watch:{},
    index:{name:"NSE",value:100,asOf:"2026-11-10"}, snapshots };
}

for (const [width,height] of [[320,740],[390,844],[768,1024],[1440,1000]]) {
  test("dashboard comparison and responsive layout at " + width + "px", async ({page}) => {
    await page.setViewportSize({width,height});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    let refreshCount = 0;
    const inferenceRequests = [];
    const useAI = width === 390;
    await page.route("https://portfolio.test/**", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/health") return route.fulfill({json:{ai:useAI,refresh:true,marketData:{available:true}}});
      if (url.pathname === "/data/portfolio.json") return route.fulfill({json:portfolio});
      if (url.pathname === "/data/prices.json") return route.fulfill({json:prices([40,42])});
      if (url.pathname === "/api/insights") {
        inferenceRequests.push(route.request().postDataJSON());
        return route.fulfill({json:{text:"The model explained the KES 500.00 change.", asOf:"2026-11-13"}});
      }
      if (url.pathname === "/api/refresh") {
        const data = prices(++refreshCount === 1 ? [40,42,45,50] : [40,42,45,50,55]);
        return route.fulfill({json:{prices:data,report:{cachedAt:new Date().toISOString()}}});
      }
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      return route.fulfill({path:path.join(__dirname,"..","public",file)});
    });
    await page.goto("https://portfolio.test/");
    const balance = page.locator(".account-total");
    await expect(balance).toContainText("6,000.00");
    const card = page.getByRole("article",{name:"Daily changes"});
    await expect(card.locator(".movement")).toContainText("+11.11%");
    if (useAI) {
      await expect(page.getByRole("heading", {name:"AI Assistance", exact:true})).toBeVisible();
      const question = "What would happen to my cash allocation if DEMO fell?";
      await page.locator("#question").fill(question);
      await page.locator("#askBtn").click();
      await expect(page.locator("#answer")).toContainText("The model explained");
      await expect(page.locator("#answer")).toContainText("2026-11-13");
      expect(inferenceRequests).toEqual([{question}]);
    } else {
      await page.getByRole("button", {name:"What changed since the previous snapshot?"}).click();
      await expect(page.locator("#answer")).toContainText("2026-11-12 to 2026-11-13");
      expect(inferenceRequests).toEqual([]);
    }
    const accountBox = await page.locator(".balance-card").boundingBox();
    const mixBox = await page.locator(".mix-card").boundingBox();
    if (width <= 390) expect(mixBox.y).toBeGreaterThan(accountBox.y + accountBox.height - 1);
    if (width === 1440) expect(mixBox.x).toBeGreaterThan(accountBox.x + accountBox.width - 1);
    if (width <= 768) {
      const toolbar = await page.locator(".appbar").boundingBox();
      expect(toolbar.height).toBeLessThanOrEqual(64);
      await expect(page.getByRole("button",{name:"Search",exact:true})).toBeVisible();
      await page.getByRole("button",{name:"More",exact:true}).click();
      await expect(page.locator("#commandDialog")).toBeVisible();
      await page.keyboard.press("Escape");
    }
    const overflowing = await page.locator("body").evaluate(body => body.scrollWidth > innerWidth + 1);
    expect(overflowing).toBe(false);
    if (width === 390) {
      const note = page.locator("#notes .note-card").first();
      await expect(note).toBeVisible();
      for (const colorScheme of ["dark", "light"]) {
        await page.emulateMedia({colorScheme});
        await expect(page.locator("html")).toHaveCSS("color-scheme", colorScheme);
        const ratios = await note.evaluate(card => {
          const ctx = document.createElement("canvas").getContext("2d");
          const surface = getComputedStyle(card).getPropertyValue("--surface").trim();
          const cardStyle = getComputedStyle(card);
          function luminance(color, underlay) {
            ctx.clearRect(0, 0, 1, 1);
            for (const layer of [surface, cardStyle.backgroundColor, underlay, color].filter(Boolean)) {
              ctx.fillStyle = layer;
              ctx.fillRect(0, 0, 1, 1);
            }
            const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3)
              .map(channel => channel / 255)
              .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
            return .2126 * r + .7152 * g + .0722 * b;
          }
          return ["h3", ".facts span", ".facts b", ".pill", "summary"].map(selector => {
            const style = getComputedStyle(card.querySelector(selector));
            const tile = card.querySelector(selector).closest(".facts > div");
            const underlay = tile ? getComputedStyle(tile).backgroundColor : style.backgroundColor;
            const background = luminance(underlay);
            const text = luminance(style.color, underlay);
            return { selector, ratio: (Math.max(background, text) + .05) / (Math.min(background, text) + .05) };
          });
        });
        for (const {selector, ratio} of ratios) expect(ratio, colorScheme + " " + selector).toBeGreaterThanOrEqual(4.5);
      }
      const disclosure = note.locator("summary");
      await disclosure.click();
      await expect(note.locator(".note-details")).toHaveAttribute("open", "");
    }
    await page.getByRole("link",{name:"Compare DEMO prices"}).click();
    await expect(card.locator(".comparison-result strong")).toContainText("50.00");
    await card.getByRole("button",{name:"Choose dates"}).click();
    await card.getByRole("combobox",{name:"From",exact:true}).selectOption("2026-11-10");
    await card.getByRole("combobox",{name:"To",exact:true}).selectOption("2026-11-12");
    await expect(card.locator(".movement")).toContainText("12.50%");
    await page.locator("#workspaceTools summary").click();
    await page.getByRole("button",{name:"Refresh prices"}).click();
    await expect(balance).toContainText("6,500.00");
    await page.locator("#workspaceTools summary").click();
    await expect(card.getByRole("combobox",{name:"To",exact:true})).toHaveValue("2026-11-12");
    await card.getByRole("button",{name:"Latest session"}).click();
    await expect(card.locator(".comparison-result strong")).toContainText("55.00");
    await card.getByRole("button",{name:"Show all 5 dates"}).click();
    await expect(card.locator("tbody tr")).toHaveCount(5);
    expect(errors).toEqual([]);
  });
}

test("AI Assistance shows provider failures and remains retryable", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const inferenceRequests = [];
  await page.route("https://portfolio.test/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/health") return route.fulfill({json:{ai:true,refresh:false,marketData:{available:true}}});
    if (url.pathname === "/data/portfolio.json") return route.fulfill({json:portfolio});
    if (url.pathname === "/data/prices.json") return route.fulfill({json:prices([40,42])});
    if (url.pathname === "/api/insights") {
      inferenceRequests.push(route.request().postDataJSON());
      if (inferenceRequests.length === 1) {
        return route.fulfill({status:503,json:{error:"The AI service is temporarily unavailable. Try again."}});
      }
      return route.fulfill({json:{text:"The model recovered for this retry.",asOf:"2026-11-13"}});
    }
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({path:path.join(__dirname,"..","public",file)});
  });

  await page.goto("https://portfolio.test/");
  await expect(page.getByRole("heading", {name:"AI Assistance",exact:true})).toBeVisible();
  const question = "What should I check if the assistant is unavailable?";
  const answer = page.locator("#answer");
  const ask = page.locator("#askBtn");
  await page.locator("#question").fill(question);
  await ask.click();
  await expect(answer).toHaveText("The AI service is temporarily unavailable. Try again.");
  await expect.poll(() => answer.getAttribute("aria-busy")).toBeNull();
  await expect(ask).toBeEnabled();
  await page.locator("#question").fill(question);
  await ask.click();
  await expect(answer).toContainText("The model recovered for this retry.");
  expect(inferenceRequests).toEqual([{question},{question}]);
});

test("quote refresh failures preserve saved marks and allow manual recovery", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  let refreshRequests = 0;
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.route("https://portfolio.test/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/health") return route.fulfill({json:{ai:false,refresh:true,marketData:{available:true}}});
    if (url.pathname === "/data/portfolio.json") return route.fulfill({json:portfolio});
    if (url.pathname === "/data/prices.json") return route.fulfill({json:prices([40,42])});
    if (url.pathname === "/api/refresh") {
      refreshRequests++;
      if (refreshRequests === 1) {
        return route.fulfill({status:503,json:{error:"Quotes temporarily unavailable."}});
      }
      if (refreshRequests === 2) {
        return route.fulfill({json:{prices:null,report:{cachedAt:new Date().toISOString()}}});
      }
      if (refreshRequests === 3) {
        const emptyPrices = prices([40,42]);
        emptyPrices.snapshots = [];
        return route.fulfill({json:{prices:emptyPrices,report:{cachedAt:new Date().toISOString()}}});
      }
      if (refreshRequests === 4) {
        const emptyQuotes = prices([40,42]);
        emptyQuotes.snapshots = [{ date: "2026-12-10", source: "Legacy account snapshot", quotes: {} }];
        return route.fulfill({json:{prices:emptyQuotes,report:{cachedAt:new Date().toISOString()}}});
      }
      return route.fulfill({json:{prices:prices([40,42,45,50]),report:{cachedAt:new Date().toISOString()}}});
    }
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({path:path.join(__dirname,"..","public",file)});
  });

  await page.goto("https://portfolio.test/");
  const balance = page.locator(".account-total");
  await expect(balance).toContainText("5,200.00");
  await expect(page.locator("#quoteCheck")).toHaveText("Showing saved values. Quotes temporarily unavailable.");
  await expect(page.locator("#refreshStatus")).toHaveText("Showing saved values. Quotes temporarily unavailable.");

  await page.locator("#workspaceTools summary").click();
  const refresh = page.getByRole("button", {name:"Refresh prices"});
  await expect(refresh).toBeEnabled();
  await refresh.click();
  await expect(balance).toContainText("5,200.00");
  await expect(page.locator("#quoteCheck")).toHaveText("Showing saved values. The quote service returned an invalid price response.");
  await expect(page.locator("#refreshStatus")).toHaveText("Showing saved values. The quote service returned an invalid price response.");
  await expect(refresh).toBeEnabled();
  await refresh.click();
  await expect(balance).toContainText("5,200.00");
  await expect(page.locator("#quoteCheck")).toHaveText("Showing saved values. The quote service returned an invalid price response.");
  await expect(page.locator("#refreshStatus")).toHaveText("Showing saved values. The quote service returned an invalid price response.");
  await expect(refresh).toBeEnabled();
  await refresh.click();
  await expect(balance).toContainText("5,200.00");
  await expect(page.locator("#quoteCheck")).toHaveText("Showing saved values. The quote service returned an invalid price response.");
  await expect(page.locator("#refreshStatus")).toHaveText("Showing saved values. The quote service returned an invalid price response.");
  await expect(refresh).toBeEnabled();
  await refresh.click();
  await expect(balance).toContainText("6,000.00");
  await expect(page.locator("#refreshStatus")).toContainText("Quotes as of");
  await expect(refresh).toBeEnabled();
  expect(refreshRequests).toBe(5);
  expect(pageErrors).toEqual([]);
});

test("M-Pesa reconcile failure preserves reviewed mappings for retry", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const portfolioWithPendingImport = {
    ...portfolio,
    mpesaImports: [
      {
        id:"TX-MPESA-1", date:"2026-11-12", description:"Cash adjustment", amountMinor:-50000, currency:"KES",
        importedAt:"2026-11-13T08:00:00.000Z", reconciliation:{status:"pending"}
      },
      {
        id:"TX-MPESA-2", date:"2026-11-12", description:"Stock purchase", amountMinor:-50000, currency:"KES",
        importedAt:"2026-11-13T08:00:00.000Z", reconciliation:{status:"pending"}
      }
    ]
  };
  const reconcileRequests = [];
  await page.route("https://portfolio.test/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/health") return route.fulfill({json:{ai:false,refresh:false,marketData:{available:true}}});
    if (url.pathname === "/data/portfolio.json") return route.fulfill({json:portfolioWithPendingImport});
    if (url.pathname === "/data/prices.json") return route.fulfill({json:prices([40,42])});
    if (url.pathname === "/api/mpesa/reconcile") {
      reconcileRequests.push(route.request().postDataJSON());
      if (reconcileRequests.length === 1) return route.fulfill({status:400,json:{error:"This mapping is invalid. Correct it and try again."}});
      const reconciledPortfolio = structuredClone(portfolioWithPendingImport);
      reconciledPortfolio.mpesaImports[0].reconciliation = {status:"cash",appliedMinor:-50000};
      reconciledPortfolio.mpesaImports[1].reconciliation = {status:"trade",tradeId:"trade-imported"};
      return route.fulfill({json:{reconciled:2,portfolio:reconciledPortfolio}});
    }
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({path:path.join(__dirname,"..","public",file)});
  });

  await page.goto("https://portfolio.test/");
  const cashAction = page.locator('[data-mpesa-action][data-mpesa-id="TX-MPESA-1"]');
  const tradeAction = page.locator('[data-mpesa-action][data-mpesa-id="TX-MPESA-2"]');
  await cashAction.selectOption("cash");
  await tradeAction.selectOption("trade");
  const tradeRow = page.locator("[data-mpesa-action][data-mpesa-id=\"TX-MPESA-2\"]").locator("xpath=..")
    .locator("xpath=..");
  await tradeRow.locator("[data-mpesa-ticker]").selectOption("DEMO");
  await tradeRow.locator("[data-mpesa-side]").selectOption("buy");
  await tradeRow.locator("[data-mpesa-qty]").fill("10");
  await tradeRow.locator("[data-mpesa-price]").fill("50");
  const consent = page.locator("#mpesaReconcileConsent");
  await consent.check();
  const apply = page.getByRole("button", {name:"Apply selected mappings"});
  await expect(apply).toBeEnabled();
  page.once("dialog", dialog => dialog.accept());
  await apply.click();
  await expect(page.locator("#mpesaStatus")).toHaveText("This mapping is invalid. Correct it and try again.");
  await expect(cashAction).toHaveValue("cash");
  await expect(tradeAction).toHaveValue("trade");
  await expect(tradeRow.locator("[data-mpesa-ticker]")).toHaveValue("DEMO");
  await expect(tradeRow.locator("[data-mpesa-side]")).toHaveValue("buy");
  await expect(tradeRow.locator("[data-mpesa-qty]")).toHaveValue("10");
  await expect(tradeRow.locator("[data-mpesa-price]")).toHaveValue("50");
  await expect(consent).toBeChecked();
  await expect(apply).toBeEnabled();

  page.once("dialog", dialog => dialog.accept());
  await apply.click();
  await expect(page.locator("#mpesaStatus")).toHaveText("2 imported transactions reconciled. Unselected rows remain pending.");
  expect(reconcileRequests).toEqual([
    {confirm:true,decisions:[
      {id:"TX-MPESA-1",action:"cash"},
      {id:"TX-MPESA-2",action:"trade",ticker:"DEMO",side:"buy",qty:"10",price:"50"}
    ]},
    {confirm:true,decisions:[
      {id:"TX-MPESA-1",action:"cash"},
      {id:"TX-MPESA-2",action:"trade",ticker:"DEMO",side:"buy",qty:"10",price:"50"}
    ]}
  ]);
});
