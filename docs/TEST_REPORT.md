# Verification report

## 2026-11-25 physical deployment checkpoint

| Check | Actual result |
| --- | --- |
| Full repository Node suite | Node v24.22.3, node --test, 103 passed, zero failed or skipped, 3.08 seconds. Includes historical ledger, market data, order monitor, research, mobile authentication and server tests. |
| Test setup | Initial checkout lacked @simplewebauthn/server. Installed locked dependencies with npm ci --ignore-scripts. A sandboxed rerun denied loopback binds. The final passing run permitted localhost test servers. |
| Native build | Xcode 26.5, shared ZiidiAssist scheme, Debug, generic iOS device destination. BUILD SUCCEEDED for app and embedded QuoteWidget. One warning about skipping stripping of the signed extension. |
| Packaging | Both generated signing entitlement inputs listed group.com.ziidiassist.portfolio. CoreDevice could not enumerate the on-device group directory, reporting StreamingAction error 3. This check does not establish widget runtime behavior. |
| Physical startup | iPhone 15 Pro install and launch succeeded. Later process query found the executable. See DEVICE_DEPLOYMENT.md. |
| Native test coverage | The shared scheme has no configured XCTest target. No native UI, VoiceOver, Instruments or screenshot acceptance result was obtained in this run. |

The passing Node suite covers repository logic and local service fixtures. Live passkey authentication, performance on large accounts, privacy masking across routes, widget rendering and public distribution signing still need independent verification.
