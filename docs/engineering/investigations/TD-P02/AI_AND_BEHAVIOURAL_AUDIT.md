# AI and Behavioural Capability Audit

## Assistant paths in the checked revision

| Surface | Execution and evidence | Boundaries |
|---|---|---|
| Web portfolio assistance | When account health advertises Workers AI, the web sends a question to the main Worker. The Worker authenticates the user, checks origin, requires an AI binding and an enabled D1 marker, and loads that account’s saved portfolio and prices. It sends a generated summary with the question to `@cf/openai/gpt-oss-20b`. The client renders the returned text and quote date. | The prompt includes balances, holdings, fees, recent valuations and limited unresolved receipt facts. The input is capped at 1,200 characters and context lists are bounded. The response is checked for non-empty text. It has no structured citation, arithmetic or advice validation. The reviewed route has no application-level per-user inference counter. Edge limits and deployment activation remain unknown. |
| Web local assistance | If account health disables Workers AI, the browser uses question matching and deterministic calculations in `public/js/ai.js`. Node’s POST handler returns 410 and its health handler advertises local assistance. | Local rules explain saved values, known comparisons and missing inputs. This path does not invoke a model. |
| iOS portfolio insights | The app renders account insight rows computed from the dashboard model. The checked `PortfolioEvidence` actor has a diagnostic test caller. | The reviewed production sources have no caller for that actor and no native portfolio model call was established. |
| iOS public research questions | The public research panel sends typed question text and an optional ticker to Central Intelligence. The Worker derives an answer from its public edition before optionally calling Models for a primary response and a counterpoint. The iOS client displays the returned text and citations. | The transport supplies no authenticated portfolio records. Typed text is sent to the server. Inference requires a binding, `CENTRAL_AI_ENABLED=1` and a cited base answer. Checked Wrangler config sets the flag to 0. A shared D1 counter allows six enhanced answers per UTC day. Each reservation can start up to two model calls. |
| Central edition briefing | The scheduled collector builds a deterministic brief. With AI enabled and evidence present, it can reserve one panel per UTC day, run GPT-OSS, Llama Scout and Gemma specialists, and optionally run a fourth synthesis call. | The inputs come from public research and market evidence. Validation caps point shape and accepts only known evidence IDs. It does not check whether a cited source supports the claim or the arithmetic. |
| Optional hosted briefing | `briefing-engine.js` uses `ai-adapter.js`, which contains Groq, Together and OpenRouter endpoint definitions and a separate hosted opt-in flag and provider credentials. | Checked app and Worker entry points did not show a caller for this briefing engine. Provider availability, plan terms and actual deployment use are unverified. |

Neither active Worker response streams generated model text. The public question route reads a bounded request body before producing JSON. No model tool execution path was found in the reviewed Worker calls. Prompt text asks models to use supplied evidence, state uncertainty and avoid financial recommendations. These constraints do not establish factual accuracy or resistance to instructions embedded in retrieved content.

## F-14. Counterpoint source dropped from the returned citation list

A synthetic call to `answerWithTeam()` mocked D1 reservation and both inference methods. The primary answer cited source A. The counterpoint cited source B. Both passed ID validation. The returned answer contained both texts and only the link to source A. The source of the counterpoint is discarded when only the counterpoint text is kept, and the final citation list is built from primary points. The iOS client displays that returned list. The checked config leaves this path inactive. [Findings register](TECHNICAL_FINDINGS.json)

The focused command `node --test test/portfolio-assistant.test.mjs test/central-feed.test.mjs` passed 7 of 7 cases. It exercises synthetic data, mock inference and deterministic fallbacks. The two-source counterpoint observation came from the separate mock call. No live model or provider was contacted.

## Behavioural analytics

A search of tracked JS and Swift and a review of adjacent features found operational trade records and portfolio metrics. Fee-by-size comparisons and cumulative buys use saved trade values. Broker report history and price, drawdown and concentration thresholds describe order or portfolio state. The historical journal stores opening balances, cash flows and other accounting events. These capabilities can support future studies of behaviour only with defined measurement windows, attribution rules, adequate samples and validation.

The reviewed sources yielded no integrated measurement of trade-plan adherence, post-loss decisions, session duration, emotion or psychological traits. No behavioural score, decision journal with emotional self-report, or validated behavioural recommendation was found. The FIOS roadmap treats this area as planned. P31–P35 will need to establish constructs, baselines, consent and uncertainty before turning activity records into personal interpretation.

The search establishes the scope checked in this revision. It does not establish feature or analytics settings on a live deployment.
