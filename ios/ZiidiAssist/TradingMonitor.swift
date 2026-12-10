/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/TradingMonitor.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import ActivityKit
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import UserNotifications

@MainActor final class MonitorDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        guard info["researchAlert"] is String, let ticker = info["ticker"] as? String,
              ticker.range(of: #"^[A-Z0-9.-]{1,12}$"#, options: .regularExpression) != nil else { return }
        PortfolioNavigation.shared.tab = "market"
        PortfolioNavigation.shared.researchTicker = ticker
    }

    static var token: String?
    static let tokenChanged = Notification.Name("ZiidiPushRegistration")
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Self.token = deviceToken.map { String(format:"%02x",$0) }.joined()
        NotificationCenter.default.post(name:Self.tokenChanged,object:nil)
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name:Self.tokenChanged,object:error.localizedDescription)
    }
}
private struct MonitorReport: Decodable {
    struct Rule: Decodable, Identifiable { let id,ticker,kind:String; let threshold:Double }
    struct Event: Decodable { let ticker,kind,asOf:String; let previous,value:Double }
    let rules:[Rule], events:[Event], orders:[OrderActivity.ContentState], pushConfigured:Bool
    let reservedMinor: Int?
    let researchAlerts: Bool?
}
@MainActor struct TradingMonitor: View {
    @ObservedObject var account:AccountConnection
    @State private var report:MonitorReport?
    @State private var ticker=""
    @State private var threshold=""
    @State private var kind="above"
    @State private var message=""
    @State private var importing=false
    @State private var pending:[OrderActivity.ContentState]=[]
    @State private var working=false
    @State private var enablingResearchAlerts = false
    #if ZIIDI_PUSH
    private let signedForPush = true
    #else
    private let signedForPush = false
    #endif
    private let base="/api/v1/monitor"
    var body: some View {
        List {
            if let report {
                Section("Market alerts") {
                    ForEach(report.rules) { rule in
                        HStack {
                            Text("\(rule.ticker) · \(rule.kind) \(rule.threshold.formatted())")
                            Spacer()
                            Button(role:.destructive) { run { try await post("/rules/remove",["id":rule.id]) } } label:{ Image(systemName:"trash") }
                        }
                    }
                    TextField("Listing symbol",text:$ticker).textInputAutocapitalization(.characters)
                    Picker("Alert",selection:$kind) {
                        Text("Price at or above").tag("above"); Text("Price at or below").tag("below")
                        Text("Drawdown (%)").tag("drawdown"); Text("Portfolio weight (%)").tag("concentration")
                    }
                    TextField("Threshold",text:$threshold).keyboardType(.decimalPad)
                    Button("Save alert") { run {
                        guard let value=Double(threshold.replacingOccurrences(of:",",with:".")) else {throw AppFailure("Enter a numeric threshold.")}
                        try await post("/rules",["id":UUID().uuidString,"ticker":ticker.uppercased(),"kind":kind,"threshold":value])
                    } }
                    if report.pushConfigured && signedForPush {
                        Button("Enable iPhone notifications") { run {
                            guard try await UNUserNotificationCenter.current().requestAuthorization(options:[.alert,.sound,.badge]) else {throw AppFailure("Allow notifications in Settings to receive alerts.")}
                            UIApplication.shared.registerForRemoteNotifications()
                        } }
                    } else { Text("Alerts are saved here. Remote delivery needs a push-enabled build and Worker credentials.").font(.footnote) }
                }
                Section("Research notifications") {
                    if report.researchAlerts == true {
                        Button("Turn off research notifications") {
                            run { try await post("/research-alerts", ["enabled": false]) }
                        }
                    } else if report.pushConfigured && signedForPush {
                        Button("Turn on research notifications") {
                            run {
                                guard try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) else {
                                    throw AppFailure("Allow notifications in Settings to receive research alerts.")
                                }
                                enablingResearchAlerts = true
                                UIApplication.shared.registerForRemoteNotifications()
                            }
                        }
                    } else {
                        Text("Remote research notifications are currently unavailable.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                }
                Section("Alert history") {
                    if report.events.isEmpty { Text("No crossings recorded.") }
                    ForEach(Array(report.events.enumerated()),id:\.offset) { _,e in
                        VStack(alignment:.leading) { Text("\(e.ticker) · \(e.kind)"); Text("\(e.previous.formatted()) → \(e.value.formatted()) · \(e.asOf)").font(.caption) }
                    }
                }
                Section("Broker orders") {
                    if let reserved = report.reservedMinor {
                        LabeledContent("Reserved cash", value: kes(Double(reserved) / 100))
                    }
                    Button("Import broker reports from JSON") {importing=true}
                    if !pending.isEmpty {
                        Text("\(pending.count) reports · \(pending.first?.ticker ?? "")").font(.caption)
                        Button("Confirm report import") {run {
                            let array=try JSONSerialization.jsonObject(with:JSONEncoder().encode(pending))
                            try await post("/orders/import",["orders":array]);pending=[]
                        }}
                        Button("Discard preview"){pending=[]}
                    }
                    ForEach(report.orders,id:\.id) { order in
                        VStack(alignment:.leading,spacing:5) {
                            Text("\(order.ticker) · \(order.side.capitalized) · \(order.status.capitalized)").font(.headline)
                            Text("\(order.filled)/\(order.quantity) filled · \(order.updatedAt)").font(.caption)
                            NavigationLink("Report history") { BrokerRevisionHistory(account: account, order: order) }
                            if order.filled>0 {
                                Button("Check against trade ledger") { run {
                                    struct Match:Decodable {struct Candidate:Decodable {let id,date:String};let status:String;let candidates:[Candidate]}
                                    let result=try JSONDecoder().decode(Match.self,from:try await account.request(base+"/reconciliation?id="+order.id))
                                    message=result.candidates.isEmpty ? "No matching single recorded trade for "+order.id : "Possible ledger matches: "+result.candidates.map { $0.id+" ("+$0.date+")" }.joined(separator:", ")
                                }}
                            }
                            if !order.finished { Button("Follow on Lock Screen"){run {try await follow(order,remote:report.pushConfigured && signedForPush)}} }
                        }
                    }
                }
            }
            if !message.isEmpty { Text(message).font(.footnote) }
        }.navigationTitle("Trading monitor").disabled(working)
        .task { do {try await reload()} catch {message=error.localizedDescription} }
        .refreshable {do {try await reload()} catch {message=error.localizedDescription}}
        .onReceive(NotificationCenter.default.publisher(for:MonitorDelegate.tokenChanged)) { note in
            if let error = note.object as? String {
                enablingResearchAlerts = false
                message = error
            } else if let token = MonitorDelegate.token {
                let enableResearch = enablingResearchAlerts
                enablingResearchAlerts = false
                run {
                    try await post("/device", ["token": token])
                    if enableResearch { try await post("/research-alerts", ["enabled": true]) }
                    message = enableResearch ? "Research notifications enabled." : "Push alerts registered."
                }
            }
        }
        .fileImporter(isPresented:$importing,allowedContentTypes:[.json]) { result in
            do {
                let url=try result.get(); let access=url.startAccessingSecurityScopedResource()
                defer {if access {url.stopAccessingSecurityScopedResource()}}
                let handle=try FileHandle(forReadingFrom:url); defer {try? handle.close()}
                let bytes=try handle.read(upToCount:131073) ?? Data()
                guard bytes.count<=131072 else {throw AppFailure("Choose a file smaller than 128 KiB.")}
                let imported=try JSONDecoder().decode([OrderActivity.ContentState].self,from:bytes)
                guard (1...100).contains(imported.count) else {throw AppFailure("Choose 1–100 reports.")}
                pending=imported
            } catch {message=error.localizedDescription}
        }
    }
    private func post(_ path:String,_ body:[String:Any]) async throws { _ = try await account.request(base+path,body:body) }
    private func reload() async throws {
        let data=try await account.request(base)
        let latest=try JSONDecoder().decode(MonitorReport.self,from:data)
        report=latest
        for activity in Activity<OrderActivity>.activities {
            guard let order=latest.orders.first(where:{$0.id==activity.attributes.orderID}) else {continue}
            let content=ActivityContent(state:order,staleDate:Date().addingTimeInterval(900))
            if order.finished {await activity.end(content,dismissalPolicy:.default)} else {await activity.update(content)}
        }
    }
    private func follow(_ order:OrderActivity.ContentState,remote:Bool) async throws {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {throw AppFailure("Enable Live Activities in Settings.")}
        let activity:Activity<OrderActivity>
        if let existing=Activity<OrderActivity>.activities.first(where:{$0.attributes.orderID==order.id}) {activity=existing}
        else {
            activity=try Activity.request(attributes:OrderActivity(orderID:order.id),content:ActivityContent(state:order,staleDate:Date().addingTimeInterval(900)),pushType:remote ? .token:nil)
        }
        if remote {
            let stamp=account.generation
            Task {
                for await bytes in activity.pushTokenUpdates {
                    guard account.connected && account.generation==stamp else {break}
                    do { try await post("/device",["token":bytes.map {String(format:"%02x",$0)}.joined(),"orderId":order.id]) }
                    catch {message=error.localizedDescription;break}
                }
            }
        }
        message="Following \(order.ticker) on the Lock Screen."
    }
    private func run(_ operation:@escaping @MainActor () async throws -> Void) {
        Task {working=true;defer{working=false};do {message="";try await operation();try await reload()} catch {message=error.localizedDescription}}
    }
}

private struct BrokerRevisionHistory: View {
    let account: AccountConnection
    let order: OrderActivity.ContentState
    @State private var revisions: [OrderActivity.ContentState] = []
    @State private var loading = false
    @State private var failure: String?

    var body: some View {
        List {
            if loading { ProgressView("Loading reports") }
            if let failure { Text(failure).foregroundStyle(.secondary) }
            if revisions.isEmpty && !loading && failure == nil {
                ContentUnavailableView("No saved revisions", systemImage: "clock.arrow.circlepath")
            }
            ForEach(Array(revisions.enumerated()), id: \.offset) { _, revision in
                Section(revision.updatedAt) {
                    LabeledContent("Status", value: revision.status.capitalized)
                    LabeledContent("Filled", value: "\(revision.filled) of \(revision.quantity)")
                    LabeledContent("Remaining", value: revision.remaining.formatted())
                    LabeledContent("Reserved", value: kes(Double(revision.reservedMinor) / 100))
                    if revision.filled > 0 {
                        LabeledContent("Average fill price", value: kes(Double(revision.averagePriceMinor) / 100))
                        LabeledContent("Fees", value: kes(Double(revision.feesMinor) / 100))
                    }
                }
            }
        }
        .navigationTitle(order.ticker + " report history")
        .task { await load() }
        .refreshable { await load() }
    }

    @MainActor private func load() async {
        guard !loading else { return }
        loading = true
        failure = nil
        defer { loading = false }
        do {
            struct Response: Decodable { let revisions: [OrderActivity.ContentState] }
            var url = URLComponents()
            url.path = "/api/v1/monitor/revisions"
            url.queryItems = [URLQueryItem(name: "id", value: order.id)]
            guard let path = url.string else { throw AppFailure("The order ID is unavailable.") }
            let bytes = try await account.request(path)
            revisions = Array(try JSONDecoder().decode(Response.self, from: bytes).revisions.reversed())
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }
}
