import Foundation

@main
struct DocumentDeskURLChecks {
    static func main() {
        precondition(documentDeskHTTPSURL("https://example.com/report") != nil)
        precondition(documentDeskHTTPSURL("HTTPS://example.com/report") != nil)
        for value in [
            "javascript:alert(1)", "file:///etc/passwd", "http://example.com",
            "https://user:pass@example.com", "https:///missing-host", "not a url"
        ] {
            precondition(documentDeskHTTPSURL(value) == nil, "unexpectedly accepted: \(value)")
        }
        print("Document Desk HTTPS URL checks passed.")
    }
}
