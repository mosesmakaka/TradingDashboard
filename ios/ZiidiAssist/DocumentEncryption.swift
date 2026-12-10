/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DocumentEncryption.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation
import CryptoKit
import Security

/// Client-side AES-256-GCM encryption for private Ziidi Assist documents.
/// Random key material is stored in an account-scoped iOS Keychain item under the
/// `com.ziidiassist.portfolio` service. The server never receives the key.
public final class DocumentEncryption {

    public static let keychainService = "com.ziidiassist.portfolio"
    private static let keyAccountPrefix = "document-encryption-"
    private static let keySize = 32
    private static let nonceSize = 12
    private static var cachedKeys: [String: SymmetricKey] = [:]

    private static func keyQuery(userId: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keyAccountPrefix + userId
        ]
    }

    private static func randomBytes(count: Int, failure: DocumentEncryptionError) throws -> Data {
        var data = Data(count: count)
        let status = data.withUnsafeMutableBytes { buffer -> OSStatus in
            guard let baseAddress = buffer.baseAddress else { return errSecParam }
            return SecRandomCopyBytes(kSecRandomDefault, count, baseAddress)
        }
        guard status == errSecSuccess else { throw failure }
        return data
    }

    private static func load(userId: String) throws -> SymmetricKey {
        var query: [String: Any] = keyQuery(userId: userId)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else {
            throw DocumentEncryptionError.keyNotFound(userId)
        }
        return SymmetricKey(data: data)
    }

    private static func generate(userId: String) throws -> SymmetricKey {
        let bytes = try randomBytes(count: keySize, failure: .keyGenerationFailed)
        let key = SymmetricKey(data: bytes)
        var query: [String: Any] = keyQuery(userId: userId)
        query[kSecValueData as String] = bytes
        query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let addStatus = SecItemAdd(query as CFDictionary, nil)
        guard addStatus == errSecSuccess else { throw DocumentEncryptionError.keyGenerationFailed }
        return key
    }

    private static func keyMaterial(userId: String) throws -> SymmetricKey {
        if let cached = cachedKeys[userId] { return cached }
        let key: SymmetricKey
        if let existing = try? load(userId: userId) { key = existing } else { key = try generate(userId: userId) }
        cachedKeys[userId] = key
        return key
    }

    private static func randomNonceBytes() throws -> Data {
        try randomBytes(count: nonceSize, failure: .nonceGenerationFailed)
    }

    /// Seals plaintext with AES-256-GCM. Returns the authenticated sealed value
    /// (nonce ‖ ciphertext ‖ tag) for transport to the storage layer.
    public static func encrypt(_ plaintext: Data, userId: String) throws -> Data {
        let key = try keyMaterial(userId: userId)
        let nonceBytes = try randomNonceBytes()
        let nonce = try AES.GCM.Nonce(data: nonceBytes)
        let sealedBox = try AES.GCM.seal(plaintext, using: key, nonce: nonce)
        guard let combined = sealedBox.combined else { throw DocumentEncryptionError.sealedBoxUnavailable }
        return combined
    }

    /// Opens a sealed value produced by `encrypt(_:userId:)` with AES-256-GCM.
    public static func decrypt(_ sealed: Data, userId: String) throws -> Data {
        let key = try keyMaterial(userId: userId)
        let box = try AES.GCM.SealedBox(combined: sealed)
        return try AES.GCM.open(box, using: key)
    }
}

public enum DocumentEncryptionError: Error {
    case keyNotFound(String)
    case keyGenerationFailed
    case nonceGenerationFailed
    case sealedBoxUnavailable
}
