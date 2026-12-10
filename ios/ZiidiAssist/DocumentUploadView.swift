/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DocumentUploadView.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import CryptoKit
import SwiftUI
import UniformTypeIdentifiers

/// Document entry point: pick a file, give explicit consent, encrypt client-side, store,
/// then show success or error. All state lives in this view; the store only records the result.
struct DocumentUploadView: View {
    let store: DocumentDeskStore
    let userId: String
    @Environment(\.dismiss) private var dismiss
    @State private var showingPicker = false
    @State private var showingConsent = false
    @State private var pendingFile: PendingFile?
    @State private var phase: UploadPhase = .idle
    @State private var progress: Double = 0
    @State private var uploadError: String?

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 16) {
                header

                switch phase {
                case .idle:
                    idleContent
                case .validating, .encrypting, .uploading:
                    uploadProgress
                case .success(let documentId):
                    uploadSuccess(documentId: documentId)
                case .error(let message):
                    uploadErrorView(message)
                }

                Spacer(minLength: 0)
            }
            .padding(20)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(ZiidiStyle.canvas.ignoresSafeArea())
            .navigationTitle("Add document")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                        .accessibilityLabel("Close upload")
                }
            }
            .fileImporter(
                isPresented: $showingPicker,
                allowedContentTypes: DocumentAllowedContentTypes,
                allowsMultipleSelection: false,
                onCompletion: handlePicked(_:)
            )
            .sheet(isPresented: $showingConsent) {
                if let pendingFile {
                    DocumentConsentView(file: pendingFile) {
                        Task { await upload() }
                    } onCancel: {
                        showingConsent = false
                        pendingFile = nil
                    }
                }
            }
        }
    }

    // MARK: - Idle

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Add a document", systemImage: "plus.document.fill")
                .font(.headline.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            Text("Choose a PDF, CSV, PNG or JPG (up to 25 MB). The file is encrypted on this iPhone before it is stored under your account only.")
                .font(.subheadline).foregroundStyle(.secondary)
        }
    }

    private var idleContent: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button { showingPicker = true } label: {
                HStack(spacing: 10) {
                    Image(systemName: "doc.on.doc").font(.title2)
                    Text("Choose document…").font(.body)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(ZiidiStyle.paper, in: .rect(cornerRadius: 12))
                .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(.primary.opacity(0.12)) }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Choose document")
            .accessibilityHint("Opens the document picker. Supported types: PDF, CSV, PNG, JPG. Maximum file size 25 MB.")
        }
    }

    // MARK: - In progress

    private var uploadProgress: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(phaseLabel, systemImage: "arrow.up.circle")
                .font(.subheadline.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            ProgressView(phaseLabel, value: progress, total: 1)
                .accessibilityLabel("Upload progress \(Int(progress * 100)) percent")
            Text(phaseDetail).font(.footnote).foregroundStyle(.secondary)
        }
    }

    private var phaseLabel: String {
        switch phase {
        case .validating: return "Validating file"
        case .encrypting: return "Encrypting on this iPhone"
        case .uploading: return "Storing under your account"
        default: return "Uploading document"
        }
    }

    private var phaseDetail: String {
        "Encrypted bytes are stored under your account only. The server never sees the encryption key."
    }

    // MARK: - Success

    private func uploadSuccess(documentId: String) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 44))
                .foregroundStyle(ZiidiStyle.tint)
                .accessibilityHidden(true)
            Text("Document uploaded")
                .font(.title2.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            Text("The encrypted document is stored under your account. Open it in the Document Desk to retrieve or delete it.")
                .font(.subheadline).foregroundStyle(.secondary)
            Button("Close") { dismiss() }
                .buttonStyle(.borderedProminent)
                .frame(maxWidth: .infinity)
                .accessibilityLabel("Close upload")
        }
    }

    // MARK: - Error

    private func uploadErrorView(_ message: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: 34))
                .foregroundStyle(.red)
                .accessibilityHidden(true)
            Text("Upload failed")
                .font(.title2.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            Text(message).font(.subheadline).foregroundStyle(.secondary)
            Button("Try again") {
                phase = .idle
                pendingFile = nil
            }
            .buttonStyle(.borderless)
        }
    }

    // MARK: - File picker

    private func handlePicked(_ result: Result<[URL], Error>) {
        guard case .success(let urls) = result, let url = urls.first else { return }
        guard url.startAccessingSecurityScopedResource() else {
            uploadError = "The selected file could not be opened."
            return
        }
        defer { url.stopAccessingSecurityScopedResource() }

        do {
            let values = try url.resourceValues(forKeys: [.fileSizeKey, .typeIdentifierKey])
            let size = values.fileSize ?? 0
            guard size > 0 else { throw DocumentStorageError.invalidFile("The file is empty.") }
            guard size <= DocumentMaxFileSize else {
                throw DocumentStorageError.invalidFile("The file exceeds the 25 MB upload limit.")
            }
            let mime = values.typeIdentifier ?? "public.data"
            guard let utType = UTType(mime),
                  DocumentAllowedContentTypes.contains(where: { utType == $0 || utType.conforms(to: $0) })
            else {
                throw DocumentStorageError.invalidFile("Unsupported file type. Choose a PDF, CSV, PNG or JPG.")
            }
            pendingFile = PendingFile(
                url: url,
                fileName: url.lastPathComponent,
                mimeType: mime,
                byteCount: size,
                sourceType: sourceType(for: mime)
            )
            showingConsent = true
        } catch {
            uploadError = error.localizedDescription
        }
    }

    private func sourceType(for mime: String) -> String {
        switch mime.lowercased() {
        case "public.pdf": return "pdf"
        case "public.csv": return "csv"
        case "public.png": return "png"
        case "public.jpeg": return "jpg"
        default: return "document"
        }
    }

    // MARK: - Upload

    @MainActor
    private func upload() async {
        guard let file = pendingFile else { return }
        phase = .validating
        progress = 0.1

        do {
            guard file.url.startAccessingSecurityScopedResource() else {
                throw DocumentStorageError.storageUnavailable("The selected file could not be opened.")
            }
            defer { file.url.stopAccessingSecurityScopedResource() }

            let bytes = try Data(contentsOf: file.url)

            phase = .encrypting
            progress = 0.45
            let key = try DocumentEncryptionKey.key(for: userId)
            let sealed = try AES.GCM.seal(bytes, using: key)
            let encrypted = sealed.combined

            phase = .uploading
            progress = 0.75
            let metadata = DocumentMetadata(
                documentId: UUID().uuidString,
                userId: userId,
                sourceType: file.sourceType,
                uploadedAt: Date(),
                status: "uploaded",
                encryptionKeyId: "device-key"
            )
            let documentId = try await FileManagerDocumentStorage.shared.storeDocument(
                userId: userId, encryptedBytes: encrypted, metadata: metadata
            )
            let record = PrivateUploadRecord(
                id: documentId, userId: userId, fileName: file.fileName, mimeType: file.mimeType,
                byteCount: file.byteCount, uploadedAt: metadata.uploadedAt, status: "uploaded",
                encryptionKeyId: metadata.encryptionKeyId
            )
            store.recordUpload(record)

            progress = 1
            phase = .success(documentId: documentId)
        } catch {
            phase = .error(error.localizedDescription)
        }
    }
}

// MARK: - Supporting types

/// File chosen by the user but not yet consented to.
struct PendingFile: Identifiable, Equatable {
    let id = UUID()
    let url: URL
    let fileName: String
    let mimeType: String
    let byteCount: Int
    let sourceType: String

    static func == (lhs: PendingFile, rhs: PendingFile) -> Bool {
        lhs.id == rhs.id
    }
}

private enum UploadPhase: Equatable {
    case idle, validating, encrypting, uploading, success(documentId: String), error(String)
}

/// Status chip: text label plus symbol, never colour alone.
struct DocumentStatusChip: View {
    let status: String

    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: symbol).imageScale(.small)
            Text(status.capitalized).font(.caption2.weight(.semibold))
        }
        .padding(.horizontal, 7).padding(.vertical, 2.5)
        .background(foreground.opacity(0.12), in: .capsule)
        .foregroundStyle(foreground)
        .accessibilityLabel("Status: \(status.capitalized)")
    }

    private var symbol: String {
        switch status.lowercased() {
        case "sample": return "sparkles"
        case "missing": return "questionmark.circle"
        case "estimated": return "clock"
        case "stale": return "exclamationmark.triangle"
        case "curated": return "checkmark.seal"
        case "uploaded": return "arrow.up"
        case "processed": return "checkmark"
        case "error": return "xmark.octagon"
        default: return "doc.text"
        }
    }

    private var foreground: Color {
        switch status.lowercased() {
        case "curated", "processed": return ZiidiStyle.tint
        case "error", "stale": return .red
        case "sample": return ZiidiStyle.champagne
        default: return .secondary
        }
    }
}
