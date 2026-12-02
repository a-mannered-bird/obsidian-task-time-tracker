# Settings without Apply

Decided on 2026-11-26. Applies across the plugin; no phase of its own.

- The settings tab's Apply button is gone. Settings already saved on each change; Apply only remounted the daily views. Now the views remount once when the settings tab closes, and only if a setting changed (a snapshot taken on open, compared on `hide()`). Remounting on each change was rejected: text fields would remount the views per keystroke (flicker, lost scroll and focus, half-typed tags and emoji shown), and the settings modal covers the views on desktop anyway. Reactive settings (views re-deriving without a remount) stay possible if a live preview is ever wanted.
