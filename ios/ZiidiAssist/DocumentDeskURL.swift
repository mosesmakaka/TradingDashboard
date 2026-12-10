/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DocumentDeskURL.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

func documentDeskHTTPSURL(_ value: String) -> URL? {
    guard let components = URLComponents(string: value),
          components.scheme?.caseInsensitiveCompare("https") == .orderedSame,
          let host = components.host, !host.isEmpty,
          components.user == nil, components.password == nil,
          let url = components.url else { return nil }
    return url
}
