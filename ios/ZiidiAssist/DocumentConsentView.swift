/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DocumentConsentView.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

/// Explicit consent sheet shown before any document upload.
/// Dismissing without tapping Upload denies consent — no upload happens.
struct DocumentConsentView: View {
    let file: DocumentUploadView.PendingFile
    let onUpload: () -> Void
    let onCancel: () -> Void

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Image(systemName: "lock.shield.fill")
                        .font(.system(size: 44))
                        .foregroundStyle(ZiidiStyle.tint)
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Upload this document?")
                            .font(.title2.weight(.semibold))
                            .accessibilityAddTraits(.isHeader)
                        Text(file.fileName).font(.subheadline).foregroundStyle(.secondary)
                        Text([file.mimeType.uppercased(),
                              ByteCountFormatter.string(fromByteCount: Int64(file.byteCount), countStyle: .file)].joined(separator: " · "))
                            .font(.caption).foregroundStyle(.tertiary)
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        Text("Before you upload").font(.headline)
                        Text("Upload this document to help curate your portfolio? It will be encrypted and stored under your account only.")
                            .font(.subheadline).foregroundStyle(.secondary)
                        ConsentRow(symbol: "key.fill", title: "Encrypted on this iPhone",
                                   detail: "The document is encrypted client-side before it leaves the device. The encryption key stays in your iPhone Keychain (service com.ziidiassist.portfolio); Ziidi Assist's server never sees it.")
                        ConsentRow(symbol: "person.badge.key.fill", title: "Your account only",
                                   detail: "The document is stored under your account id. Other accounts cannot read it, and private uploads never appear in Market Pulse, widgets or public briefings.")
                        ConsentRow(symbol: "trash.fill", title: "You stay in control",
                                   detail: "No document is uploaded without you tapping Upload below. You can delete this upload at any time from the Document Desk.")
                    }

                    Button("Upload", action: onUpload)
                        .buttonStyle(.borderedProminent)
                        .frame(maxWidth: .infinity)
                        .accessibilityLabel("Upload \(file.fileName)")
                        .accessibilityHint("Encrypts this document and stores it under your account.")

                    Button("Cancel", action: onCancel)
                        .frame(maxWidth: .infinity)
                        .accessibilityLabel("Cancel upload")
                        .accessibilityHint("The document is not uploaded and no consent is recorded.")
                }
                .padding(20)
            }
            .background(ZiidiStyle.canvas.ignoresSafeArea())
            .navigationTitle("Consent to upload")
            .navigationBarTitleDisplayMode(.inline)
            // Consent must be explicit: swiping away does not upload.
            .interactiveDismissDisabled(true)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", action: onCancel)
                        .accessibilityLabel("Cancel upload")
                }
            }
        }
    }
}

private struct ConsentRow: View {
    let symbol: String
    let title: String
    let detail: String

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: symbol)
                .font(.title3)
                .foregroundStyle(ZiidiStyle.tint)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline.weight(.semibold))
                Text(detail).font(.footnote).foregroundStyle(.secondary)
            }
        }
    }
}
