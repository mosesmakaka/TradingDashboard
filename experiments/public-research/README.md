# Public Research Status Mirror

The pilot lets Netlify and Cloudflare serve Central Intelligence status concurrently. The existing Central Intelligence Worker remains the authoritative collector. The additional host serves a static projection of its public status. It needs no database, Worker bindings, provider credentials or access to the private portfolio app.

## Build the publish directory

From the repository root, use a new directory outside the checkout:

```sh
node experiments/public-research/build.mjs /tmp/ziidi-research-status
```

Append `--sample` for an offline synthetic bundle. The command creates only `status.json` and Netlify’s `_headers` file. The export accepts a single fixed public endpoint and selects typed status, date and coverage fields. Sample output is explicitly marked. The app’s public-assets directory and standalone export are outside the publish bundle.

## Publish and verify the pilot

1. Use a dedicated Netlify Free site and confirm the account has the current hard credit limit. Upload the generated directory as a manual deploy. [Netlify manual deploy instructions](https://docs.netlify.com/deploy/create-deploys/)
2. Open the published `/status.json` alongside [the Cloudflare source](https://ziidi-central-intelligence.moseskax.workers.dev/v1/status). Compare the mirror’s `checkedAt` with the source edition timestamp at export time. Confirm `sample` is false and check the response’s cache header.
3. Treat the mirror as dated status. The `publishedAt` timestamp labels export time. The `checkedAt` and `lastCompleteFullAt` fields label collection evidence. Consumers should check age explicitly and fall back to the source if their freshness requirement is unmet. The 60-second cache rule controls response caching. It does not update the snapshot.
4. Keep initial publishes manual and sparse. The current Free plan includes 300 shared credits per month and charges 15 credits for each production deploy. Rebuilding the site for all 96 Central Intelligence ticks per day would exceed the allowance through deploys alone. [Netlify credit rates](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/)

The Cloudflare publisher and static mirror can serve requests independently after publication. This pilot measures whether a second origin can serve public status. Existing clients will continue using their current URLs until routing is introduced. Portfolio request counts, private D1 writes and private storage are outside the pilot. Alternate compute that still queries D1 would share its existing quota. [Cloudflare D1 limits](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/)

## Local verification

The exporter built an artifact from the live public status endpoint on 2026-12-02 and built a separate synthetic artifact. Local checks verified the two-file output, sample marker, rejection of an undated edition and omission of fields outside the projection. No Netlify site was connected in this session.
