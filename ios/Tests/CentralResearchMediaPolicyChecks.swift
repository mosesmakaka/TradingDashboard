/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/Tests/CentralResearchMediaPolicyChecks.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

@main struct CentralResearchMediaPolicyChecks {
    static func main() {
        let accepted = [
            ("https://businessdailyafrica.com/image.jpg", "Business Daily"),
            ("https://www.standardmedia.co.ke/video.mp4", "The Standard"),
            ("https://cdn.nation.africa/photo.jpg", "Business Daily"),
            ("https://media.capitalfm.co.ke/image.jpg", "Capital FM Business"),
            ("https://www.theeastafrican.co.ke/image.jpg", "The EastAfrican"),
            ("https://nation.africa/photo.jpg#section", "The EastAfrican"),
            ("https://nation.africa/photo.jpg", "Nation Africa"),
            ("https://standardmedia.co.ke:443/video.mp4", "The Standard")
        ]
        for (value, publisher) in accepted {
            precondition(CentralResearchMediaPolicy.publisherMediaURL(URL(string: value), publisher: publisher) != nil)
        }
        let canonical = CentralResearchMediaPolicy.publisherMediaURL(
            URL(string: "https://nation.africa/photo.jpg#section"), publisher: "The EastAfrican")!
        precondition(canonical.absoluteString == "https://nation.africa/photo.jpg")

        let rejected = [
            ("http://nation.africa/image.jpg", "Nation Africa"),
            ("https://attacker.example/image.jpg", "Nation Africa"),
            ("https://nation.africa.attacker.example/image.jpg", "Nation Africa"),
            ("https://reader@nation.africa/image.jpg", "Nation Africa"),
            ("https://nation.africa:8443/image.jpg", "Nation Africa"),
            ("https://nation.africa/image.jpg", "The Standard"),
            ("https://nation.africa/" + String(repeating: "a", count: 2050), "Nation Africa")
        ]
        for (value, publisher) in rejected {
            precondition(CentralResearchMediaPolicy.publisherMediaURL(URL(string: value), publisher: publisher) == nil)
        }
        print("Central research media policy checks passed")
    }
}
