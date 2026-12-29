# lifestyle+ for iPhone

A native app around the live site (lifestyle-plus.vercel.app). Changes to the site show up here without a new build; only changes in
this folder need one. The site talks to the phone through `src/lib/native.js`, which does nothing in Safari.

- Apple Health (steps, weight, sleep, workouts) goes to `/api/health`, including in the background. Connect it in Settings → Connections.
- Apple Calendar (`App/Calendars.swift`, `src/lib/phoneCalendar.js`): shows the phone's own calendars, opens Apple's editor for events, and
  puts a time block in a calendar when you choose one on it. After that the two follow each other; if both changed, the block wins.
  Connect it in Settings → Connections. Blocks edited in Safari reach the calendar the next time the iPhone app is open.
- Siri: "Add a task to lifestyle+", "Add groceries to lifestyle+".
- Deep work shows on the Lock Screen and in the Dynamic Island, filling up toward the time you planned.
- Connecting a bank still has to be done in the Safari version (some banks finish signing in there).
- Widgets: today and your stack, for the Home Screen and Lock Screen (`Shared/DayWidgets.swift`, fed by `src/lib/widget.js`).
  Tap a task's circle on the Home Screen to check it off (`Shared/CheckOff.swift` → `/api/check`). With no signal it's kept and saved later.

The look: the site sends what's picked in Customize (`theme.set`, from `src/lib/theme.js`), and `Theme.swift` turns it into the colors, fonts and
corners everything outside the page is drawn with. It copies the numbers in `src/looks.css`, so a change there needs one here too. The file is
the same in all four apps. The fonts in `Fonts/` are open source (`FONT-LICENSES.txt`), renamed so they can't clash with others.

## Getting it on your phone

One time, with an Apple Developer membership:

1. [App Store Connect](https://appstoreconnect.apple.com) → Users and Access → Integrations → App Store Connect API → make a
   **Team key** with the **Admin** role and download the `.p8` file (Apple only lets you download it once).
2. GitHub → this repo → Settings → Secrets and variables → Actions → add:
   - `ASC_KEY_ID`: the key's ID
   - `ASC_ISSUER_ID`: the Issuer ID above the list of keys
   - `ASC_KEY_P8`: everything in the `.p8` file
   - `APPLE_TEAM_ID`: from [your membership page](https://developer.apple.com/account)
3. GitHub → Actions → iPhone app → Run workflow (on `main`). The first run registers `com.eramaekers.lifestyleplus` and then stops within a minute.
4. App Store Connect → Apps → + → New App: iOS, any unused name, bundle ID `com.eramaekers.lifestyleplus`, any SKU.
5. Run the workflow again. When it's done, add yourself under TestFlight → Internal Testing and open TestFlight on your phone.

Pushing to `iphone-app` instead makes a practice release build and sends nothing.

After that, any change to `ios/` on `main` builds and uploads by itself. TestFlight builds last 90 days.

## Notifications

The ones the server sends need Apple's push key: developer.apple.com → Keys → + → Apple Push Notifications service. Add to this
app's Vercel project: `APNS_KEY` (everything in that `.p8` file), `APNS_KEY_ID` and `APPLE_TEAM_ID`. The same key works for all the apps.
