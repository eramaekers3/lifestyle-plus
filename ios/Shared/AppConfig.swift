import UIKit

enum AppConfig {
    static let id = "lifestyle"
    static let name = "lifestyle+"
    static let url = URL(string: "https://lifestyle-plus.vercel.app/")!
    static let background = UIColor(red: 0.149, green: 0.149, blue: 0.141, alpha: 1)
}

struct BridgeError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}
