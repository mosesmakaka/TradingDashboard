/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DocumentStorageAdapter.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Default hosted storage adapter. The native app only sees the `DocumentStorage`
/// protocol; swapping the concrete backend never changes app code.
public final class ServerDocumentStorage: DocumentStorage {

    private let persistHandler: (String, Data, PrivateDocumentMetadata) async throws -> String
    private let loadHandler: (String, String) async throws -> Data
    private let removeHandler: (String, String) async throws -> Void

    public init(persist: @escaping (String, Data, PrivateDocumentMetadata) async throws -> String,
                load: @escaping (String, String) async throws -> Data,
                remove: @escaping (String, String) async throws -> Void) {
        persistHandler = persist
        loadHandler = load
        removeHandler = remove
    }

    public func storeDocument(userId: String, encryptedBytes: Data, metadata: PrivateDocumentMetadata) async throws -> String {
        return try await persistHandler(userId, encryptedBytes, metadata)
    }

    public func retrieveDocument(userId: String, documentId: String) async throws -> Data {
        return try await loadHandler(userId, documentId)
    }

    public func deleteDocument(userId: String, documentId: String) async throws {
        try await removeHandler(userId, documentId)
    }
}

public enum DocumentStorageAdapterError: Error {
    case requestFailed
}

/// Builds the hosted storage adapter from the authenticated backend origin. The endpoint
/// paths are owned by the backend contract in docs/INTERFACES.md; provider swaps happen
/// behind the `DocumentStorage` protocol without native app changes.
public enum DocumentStorageFactory {

    public static func make(baseURL: URL, session: URLSession = .shared) -> DocumentStorage {
        let documentsURL = baseURL.appendingPathComponent("api").appendingPathComponent("v1").appendingPathComponent("private").appendingPathComponent("documents")
        return ServerDocumentStorage(
            persist: { userId, encryptedBytes, metadata in
                var request = URLRequest(url: documentsURL)
                request.httpMethod = "POST"
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                let body = PrivateDocumentUploadRequest(
                    documentId: metadata.documentId,
                    userId: metadata.userId,
                    sourceType: metadata.sourceType,
                    encryptedBytesBase64: encryptedBytes.base64EncodedString(),
                    encryptionKeyId: metadata.encryptionKeyId)
                request.httpBody = try JSONEncoder().encode(body)
                let (data, response) = try await session.data(for: request)
                guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw DocumentStorageAdapterError.requestFailed }
                let decoded = try JSONDecoder().decode(PrivateDocumentUploadResponse.self, from: data)
                return decoded.documentId
            },
            load: { userId, documentId in
                var request = URLRequest(url: documentsURL.appendingPathComponent(documentId))
                request.httpMethod = "GET"
                let (data, response) = try await session.data(for: request)
                guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw DocumentStorageAdapterError.requestFailed }
                let decoded = try JSONDecoder().decode(PrivateDocumentRetrieveResponse.self, from: data)
                guard let encoded = decoded.encryptedBytes, let encryptedBytes = Data(base64Encoded: Data(encoded.utf8)) else { throw DocumentStorageAdapterError.requestFailed }
                return encryptedBytes
            },
            remove: { userId, documentId in
                var request = URLRequest(url: documentsURL.appendingPathComponent(documentId))
                request.httpMethod = "DELETE"
                let (data, response) = try await session.data(for: request)
                guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw DocumentStorageAdapterError.requestFailed }
                return
            }
        )
    }
}

private struct PrivateDocumentUploadRequest: Encodable {
    let documentId: String
    let userId: String
    let sourceType: String
    let encryptedBytesBase64: String
    let encryptionKeyId: String

    enum CodingKeys: String, CodingKey {
        case documentId = "documentId"
        case userId = "userId"
        case sourceType = "sourceType"
        case encryptedBytes = "encryptedBytes"
        case encryptionKeyId = "encryptionKeyId"
    }

    init(documentId: String, userId: String, sourceType: String, encryptedBytesBase64: String, encryptionKeyId: String) {
        self.documentId = documentId
        self.userId = userId
        self.sourceType = sourceType
        self.encryptedBytesBase64 = encryptedBytesBase64
        self.encryptionKeyId = encryptionKeyId
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(documentId, forKey: .documentId)
        try container.encode(userId, forKey: .userId)
        try container.encode(sourceType, forKey: .sourceType)
        try container.encode(encryptedBytesBase64, forKey: .encryptedBytes)
        try container.encode(encryptionKeyId, forKey: .encryptionKeyId)
    }
}

private struct PrivateDocumentUploadResponse: Decodable {
    let documentId: String
    let encryptionKeyId: String
    let status: String
}

private struct PrivateDocumentRetrieveResponse: Decodable {
    let document: PrivateDocumentMetadata?
    let encryptedBytes: String?
}
