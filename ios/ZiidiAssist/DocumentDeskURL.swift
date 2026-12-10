import Foundation

func documentDeskHTTPSURL(_ value: String) -> URL? {
    guard let components = URLComponents(string: value),
          components.scheme?.caseInsensitiveCompare("https") == .orderedSame,
          let host = components.host, !host.isEmpty,
          components.user == nil, components.password == nil,
          let url = components.url else { return nil }
    return url
}
