import SwiftUI
import WidgetKit

enum Look {
    static let tint = Color(red: 1, green: 0.81, blue: 0.36)
    static let background = Color(red: 0.149, green: 0.149, blue: 0.141)
}

@main
struct Widgets: WidgetBundle {
    var body: some Widget {
        TimerWidget()
    }
}
