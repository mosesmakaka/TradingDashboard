import Foundation

private struct TestSource: ResearchSourceRecord {
    let key: String
    let authority: String
    let licenseStatus: String
}

@main
struct ResearchSourceMetadataChecks {
    static func main() {
        let sources = [
            TestSource(key: "exchange", authority: "Official issuer record", licenseStatus: "official-public"),
            TestSource(key: "duplicate", authority: "first", licenseStatus: "first-license"),
            TestSource(key: "duplicate", authority: "second", licenseStatus: "second-license"),
            TestSource(key: "empty", authority: "", licenseStatus: "")
        ]
        precondition(researchSourceAttribution(sourceKey: "exchange", sources: sources) ==
                     ResearchSourceAttribution(authority: "Official issuer record", licenseStatus: "official-public"))
        precondition(researchSourceAttribution(sourceKey: "duplicate", sources: sources) ==
                     ResearchSourceAttribution(authority: "first", licenseStatus: "first-license"),
                     "duplicate source keys should resolve deterministically to the first record")
        precondition(researchSourceAttribution(sourceKey: "missing", sources: sources) == .unknown)
        precondition(researchSourceAttribution(sourceKey: "empty", sources: sources) == .unknown)
        print("Research source metadata checks passed.")
    }
}
