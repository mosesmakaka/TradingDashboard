/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/ExportService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation
import SwiftUI
import UIKit
import PDFKit

@MainActor
public final class ExportService: NSObject {

    public static let shared = ExportService()

    private let dateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private init() {}

    public func generatePortfolioStatement(
        data: Dashboard,
        accountName: String,
        preparedBy: String = "Ziidi Assist"
    ) throws -> URL {
        let pdfMeta = [
            kCGPDFContextTitle: "Portfolio Statement - \(accountName)",
            kCGPDFContextAuthor: preparedBy,
            kCGPDFContextCreationDate: Date()
        ] as [CFString: Any]

        let pageWidth: CGFloat = 612
        let pageHeight: CGFloat = 792
        let margin: CGFloat = 54

        let data = NSMutableData()
        guard let consumer = CGDataConsumer(data: data),
              let context = CGContext(consumer: consumer, mediaBox: .init(x: 0, y: 0, width: pageWidth, height: pageHeight), nil) else {
            throw ExportError.pdfCreationFailed
        }

        context.beginPDFInfo(nil as CFDictionary?)
        context.beginPDFPage(nil)

        var y: CGFloat = pageHeight - margin

        y = drawText(context: context, text: "Ziidi Assist", x: margin, y: y, font: .boldSystemFont(ofSize: 24), color: .teal)
        y = drawText(context: context, text: "Portfolio Statement", x: margin, y: y - 8, font: .systemFont(ofSize: 16), color: .darkGray)
        y = drawText(context: context, text: "Account: \(accountName)", x: margin, y: y - 16, font: .systemFont(ofSize: 12), color: .gray)
        y = drawText(context: context, text: "Generated: \(dateFormatter.string(from: .now))", x: margin, y: y - 14, font: .systemFont(ofSize: 12), color: .gray)
        y -= 24

        y = drawSectionHeader(context: context, text: "Summary", x: margin, y: y)
        let summaryRows = [
            ("Account value", kes(data.summary.account)),
            ("Available cash", kes(data.summary.cash)),
            ("Holdings value", kes(data.summary.holdings)),
            ("Unrealized gain/loss", kes(data.summary.pl)),
            ("Realized gain/loss", kes(data.realized)),
            ("Total fees paid", kes(data.fees)),
        ]
        for (label, value) in summaryRows {
            y = drawText(context: context, text: label, x: margin, y: y, font: .systemFont(ofSize: 12), color: .black)
            y = drawText(context: context, text: value, x: pageWidth - margin - value.width(ofFont: .systemFont(ofSize: 12)), y: y, font: .systemFont(ofSize: 12), color: .black)
            y -= 16
        }
        y -= 16

        y = drawSectionHeader(context: context, text: "Holdings", x: margin, y: y)
        y = drawText(context: context, text: "Ticker    Shares    Avg Cost    Price    Market Value    P&L", x: margin, y: y, font: .boldSystemFont(ofSize: 10), color: .darkGray)
        y -= 4
        for row in data.rows {
            let line = "\(row.ticker)    \(row.shares.formatted())    \(kes(row.avg))    \(kes(row.px))    \(kes(row.val))    \(kes(row.pl))"
            y = drawText(context: context, text: line, x: margin, y: y, font: .systemFont(ofSize: 10), color: .black)
            y -= 14
            if y < margin + 100 {
                context.endPDFPage()
                context.beginPDFPage(nil)
                y = pageHeight - margin
                y = drawSectionHeader(context: context, text: "Holdings (continued)", x: margin, y: y)
                y = drawText(context: context, text: "Ticker    Shares    Avg Cost    Price    Market Value    P&L", x: margin, y: y, font: .boldSystemFont(ofSize: 10), color: .darkGray)
                y -= 4
            }
        }
        y -= 16

        y = drawSectionHeader(context: context, text: "Trade History", x: margin, y: y)
        y = drawText(context: context, text: "Date    Ticker    Side    Qty    Price    Fee    Total", x: margin, y: y, font: .boldSystemFont(ofSize: 10), color: .darkGray)
        y -= 4
        for trade in data.trades {
            let line = "\(trade.date)    \(trade.ticker)    \(trade.side)    \(trade.qty)    \(kes(trade.price))    \(kes(trade.fee))    \(kes(trade.total))"
            y = drawText(context: context, text: line, x: margin, y: y, font: .systemFont(ofSize: 10), color: .black)
            y -= 14
            if y < margin + 100 {
                context.endPDFPage()
                context.beginPDFPage(nil)
                y = pageHeight - margin
                y = drawSectionHeader(context: context, text: "Trade History (continued)", x: margin, y: y)
                y = drawText(context: context, text: "Date    Ticker    Side    Qty    Price    Fee    Total", x: margin, y: y, font: .boldSystemFont(ofSize: 10), color: .darkGray)
                y -= 4
            }
        }

        context.endPDFPage()
        context.closePDF()

        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Ziidi-Portfolio-Statement-\(dateFormatter.string(from: .now)).pdf")
        try data.write(to: url)
        return url
    }
    }

    public func exportTradesCSV(trades: [Dashboard.Trade]) throws -> URL {
        let lines = ["date,ticker,side,shares,price_kes,fee_kes,total_kes"]
        for trade in trades {
            lines.append("\(trade.date),\(trade.ticker),\(trade.side),\(trade.qty),\(trade.price),\(trade.fee),\(trade.total)")
        }
        let csv = lines.joined(separator: "\r\n")
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Ziidi-Trades-\(dateFormatter.string(from: .now)).csv")
        try csv.data(using: .utf8)?.write(to: url, options: .atomic)
        return url
    }

    public func exportLedgerJSON(_ ledger: PersonalLedger) throws -> URL {
        let data = try JSONEncoder().encode(ledger)
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Ziidi-Ledger-\(dateFormatter.string(from: .now)).json")
        try data.write(to: url, options: .atomic)
        return url
    }

    private func drawSectionHeader(context: CGContext, text: String, x: CGFloat, y: CGFloat) -> CGFloat {
        context.setFillColor(UIColor.teal.cgColor)
        context.fill(CGRect(x: x, y: y - 4, width: 4, height: 14))
        let newY = drawText(context: context, text: text, x: x + 8, y: y, font: .boldSystemFont(ofSize: 13), color: .darkGray)
        return newY - 8
    }

    private func drawText(context: CGContext, text: String, x: CGFloat, y: CGFloat, font: UIFont, color: UIColor) -> CGFloat {
        let attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
        let attrString = NSAttributedString(string: text, attributes: attributes)
        let lineHeight = font.lineHeight
        attrString.draw(at: CGPoint(x: x, y: y - lineHeight))
        return y - lineHeight - 4
    }
}

// MARK: - Errors

public enum ExportError: LocalizedError {
    case pdfCreationFailed
    case writeFailed

    public var errorDescription: String? {
        switch self {
        case .pdfCreationFailed: return "Could not create PDF document."
        case .writeFailed: return "Could not write file to disk."
        }
    }
}

// MARK: - Helpers

private extension String {
    func width(ofFont font: UIFont) -> CGFloat {
        (self as NSString).size(withAttributes: [.font: font]).width
    }
}

private func kes(_ value: Double) -> String {
    "KSh " + value.formatted(.number.precision(.fractionLength(2)))
}