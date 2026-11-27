# Physical iPhone deployment

On 2026-11-25, Xcode 26.5 (17F42) built the ZiidiAssist shared scheme in Debug for iphoneos, including QuoteWidget. Both targets declare iOS 26.0. The source was branch ios/portfolio-replay at 3c6e05d plus the existing staged and unstaged native edits.

CoreDevice identified one connected iPhone 15 Pro. The signed application installed successfully. The process launch command returned success for com.ziidiassist.portfolio, and a subsequent process-list query returned the ZiidiAssist executable with PID 7184. This verifies installation, launch and continued execution at the time of the check.

## Reproduce

1. Check the checkout and working-tree diff. Use xcrun devicectl list devices to identify the intended device.
2. Run xcodebuild -project ios/ZiidiAssist.xcodeproj -scheme ZiidiAssist -configuration Debug -destination 'generic/platform=iOS' -derivedDataPath /tmp/ziidi-mission-dd build.
3. Run xcrun devicectl device install app --device DEVICE /tmp/ziidi-mission-dd/Build/Products/Debug-iphoneos/ZiidiAssist.app.
4. Run xcrun devicectl device process launch --device DEVICE com.ziidiassist.portfolio and query device info processes for the app executable. Substitute the actual device identifier locally.

## Outstanding acceptance

Inspect Today, Portfolio, Market and Records on device. Pin an instrument, add each supported widget family on the Home Screen, open the watchlist deep link and disable sharing. Exercise authenticated flows with a dedicated account. Capture sanitized screenshots and measure launch time and scrolling with Instruments. Distribution signing and App Store submission are separate release milestones.

Both generated signing entitlement inputs contain the expected App Group. An on-device group-directory listing failed with CoreDevice StreamingAction error 3. The widget’s actual rendered contents remain unverified.

On 2026-11-25 the final on-device evidence build installed and launched successfully on the connected iPhone 15 Pro using CoreDevice. The signed build includes both evidence tools and the updated adapter. Model generation on the physical phone and authenticated account lookups were not exercised during this deployment.

## Renaissance

The Renaissance Debug build signed successfully in Xcode 26.5. The previously discovered iPhone 15 Pro became unavailable. CoreDevice rejected the install with error 1011 and a subsequent listing reported the paired phone as unavailable. After the phone was reconnected and unlocked, CoreDevice installed the signed build and launched com.ziidiassist.portfolio successfully. A separate process query confirmed the new installation executable was still running. Physical touch gestures, OLED contrast, haptics and Instruments measurements remain open.

## Alpha

Xcode 26.5 built and signed the Alpha Debug app and embedded widget. After the iPhone 15 Pro was reconnected and unlocked, CoreDevice installed the signed bundle and launched it successfully on 2026-11-25. The build contains the offline Market → Opportunity Radar route. The production Worker was not published for this milestone.

## Issuer intelligence and feedback milestone

The new build has no recorded physical installation. Verify Today pull to refresh and its menu action, the three layouts, issuer marks, signed-in cold launch, expired session and sign-out on a dedicated iPhone account. The hosted Worker must serve the new endpoint before live-feed acceptance.

### Physical installation on 2026-11-25

Xcode 26.5 built the iPhone app and widget from committed source at 7b1f336. The standard signed build stalled, so the asset catalog was compiled with Xcode's actool and the two Debug bundles were signed separately with the existing Apple Development profiles and the project's Debug entitlements. Signature verification passed. CoreDevice installed and launched Ziidi Assist on the iPhone 15 Pro. A separate process query confirmed that it was running. In-app refresh, sign-in and the live issuer feed were outside this launch check.

## Metal research build

Xcode built the Metal research milestone for iPhone. The development signatures for the app and widget passed strict verification. CoreDevice listed the paired iPhone 15 Pro as unavailable during this checkpoint. The physical verification path is Today or Market, Central Intelligence, section selection, rotation buttons and horizontal drag, then Reduce Motion and VoiceOver. Source refresh requires the hosted Worker edition.

## Standalone research API handoff

The iPhone Debug compile passed with the separate research origin and new news and company media consumers. The updated app has no recorded physical install in this milestone. The public service is reachable independently of the phone.

## NSE logo directory

The iOS Debug build succeeded against the new optional catalog field and listing-mark lookup. The compile ran from a clean source snapshot with code signing and asset-catalog compilation disabled. Physical installation and rendering verification remain open.

## Native Central Intelligence connection

On 2026-11-26 Xcode built and development-signed the app and widget from committed source at `688a02e`, including the asset catalog. CoreDevice installed and launched the build on the connected iPhone 15 Pro and confirmed the process was running. The app wrote a fresh public research cache containing a Central Intelligence edition and 65 available company logos. Physical interaction checks remain open for event filtering, source links, evidence search and the screener.

## Scheduled research desk

Xcode 26.5 built and development-signed the research desk app and embedded widget with assets enabled. The iPhone 15 Pro accepted the installation. After the phone was unlocked, CoreDevice launched the app and found the running process. The app wrote a fresh public research edition from the production Worker. Remote notification delivery requires a push-enabled build, a configured APNs account Worker and an opted-in test account.

## Embedded feed and server-only assistant

The final development-signed app and widget compiled on 2026-11-26. The bundle signature passed strict verification. CoreDevice installed and launched the final build on the connected iPhone 15 Pro and found the running process. Screen-level gestures and APNs delivery were outside the launch check.

## Physical release verification on 27 November 2026

Xcode built the app and widget from release commit 67f135a. Strict bundle signature verification passed. CoreDevice installed the build on the paired iPhone 15 Pro, launched it and confirmed a running ZiidiAssist process. Individual screen gestures and VoiceOver behavior were not exercised.
