import AppIntents

struct AddToStack: AppIntent {
    static let title: LocalizedStringResource = "Add to stack"
    static let description = IntentDescription("Adds a task to your lifestyle+ stack.")
    @Parameter(title: "Task", requestValueDialog: "What’s the task?") var text: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let reply = try await PhoneKey.post("api/capture", ["text": text, "to": "stack"])
        return .result(dialog: "\(reply)")
    }
}

struct AddGroceries: AppIntent {
    static let title: LocalizedStringResource = "Add groceries"
    static let description = IntentDescription("Adds items to your lifestyle+ grocery list.")
    @Parameter(title: "Items", requestValueDialog: "What do you need?") var text: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let reply = try await PhoneKey.post("api/capture", ["text": text, "to": "groceries"])
        return .result(dialog: "\(reply)")
    }
}

struct Shortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddToStack(), phrases: ["Add a task to \(.applicationName)", "Add to my stack in \(.applicationName)", "New \(.applicationName) task"], shortTitle: "Add to stack", systemImageName: "square.stack.3d.up.fill")
        AppShortcut(intent: AddGroceries(), phrases: ["Add groceries to \(.applicationName)", "Add to my \(.applicationName) grocery list"], shortTitle: "Add groceries", systemImageName: "cart.fill")
    }
}
