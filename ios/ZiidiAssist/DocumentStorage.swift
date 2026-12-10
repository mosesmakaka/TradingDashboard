/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DocumentStorage.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Lifecycle and source vocabulary shared by the private document layer.
public enum DocumentStatus: String {
    case uploaded = "uploaded"
    case processed = "processed"
    case error = "error"
}

public enum DocumentSourceType: String {
    case brokerStatement = "broker_statement"
    case performanceReport = "performance_report"
    case contractNote = "contract_note"
}

/// Metadata for one private encrypted document. The server stores only ciphertext
/// plus this metadata. `encryptionKeyId` is a reference only and never the key material.
public struct PrivateDocumentMetadata: Codable, Hashable, Identifiable {
    public let documentId: String
    public let userId: String
    public let sourceType: String
    public let uploadedAt: Date
    public let status: String
    public let encryptionKeyId: String

    public init(documentId: String, userId: String, sourceType: String, uploadedAt: Date, status: String, encryptionKeyId: String) {
        self.documentId = documentId
        self.userId = userId
        self.sourceType = sourceType
        self.uploadedAt = uploadedAt
        self.status = status
        self.encryptionKeyId = encryptionKeyId
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        documentId = try container.decode(String.self, forKey: .documentId)
        userId = try container.decode(String.self, forKey: .userId)
        sourceType = try container.decode(String.self, forKey: .sourceType)
        uploadedAt = try container.decode(Date.self, forKey: .uploadedAt)
        status = try container.decode(String.self, forKey: .status)
        encryptionKeyId = try container.decode(String.self, forKey: .encryptionKeyId)
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(documentId, forKey: .documentId)
        try container.encode(userId, forKey: .userId)
        try container.encode(sourceType, forKey: .sourceType)
        try container.encode(uploadedAt, forKey: .uploadedAt)
        try container.encode(status, forKey: .status)
        try container.encode(encryptionKeyId, forKey: .encryptionKeyId)
    }

    public static func == (lhs: PrivateDocumentMetadata, rhs: PrivateDocumentMetadata) -> Bool {
        lhs.documentId == rhs.documentId && lhs.userId == rhs.userId && lhs.sourceType == rhs.sourceType
            && lhs.uploadedAt == rhs.uploadedAt && lhs.status == rhs.status && lhs.encryptionKeyId == rhs.encryptionKeyId
    }

    public func hash(into hasher: inout Hasher) {
        hasher.combine(documentId)
        hasher.combine(userId)
        hasher.combine(sourceType)
        hasher.combine(uploadedAt)
        hasher.combine(status)
        hasher.combine(encryptionKeyId)
    }

    public var id: String { documentId }

    private enum CodingKeys: String, CodingKey {
        case documentId = "documentId"
        case userId = "userId"
        case sourceType = "sourceType"
        case uploadedAt = "uploadedAt"
        case status = "status"
        case encryptionKeyId = "encryptionKeyId"
    }
}

/// Native document storage contract. Implementations never receive or return
/// plaintext document content: callers encrypt before storing and decrypt after loading.
public protocol DocumentStorage {
    func storeDocument(userId: String, encryptedBytes: Data, metadata: PrivateDocumentMetadata) async throws -> String
    func retrieveDocument(userId: String, documentId: String) async throws -> Data
    func deleteDocument(userId: String, documentId: String) async throws
}
