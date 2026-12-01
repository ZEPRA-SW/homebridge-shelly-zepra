# Shelly ZEPRA 2.0.1

Shelly ZEPRA 2.0.1 adds per-device connection choices and more detailed diagnostics while preserving existing configuration, Scenes and Apple Home accessory identities.

- **Local connections:** Choose HTTP, WebSocket or Matter for supported devices. Existing devices retain their current transport until explicitly changed. Matter supports compatible cover positioning, verified slat positioning and single on/off channels, and requires a dedicated ZEPRA child bridge. Functions outside Matter’s supported scope, including dimming, BTHome and energy measurements, should continue using HTTP or WebSocket.
- **Connection monitoring:** Compare request counts, timeouts, errors and durations by device and transport. CSV downloads include Firefox support and selectable date/time ranges. Reset counters without disconnecting devices or deleting the archive. Retention is adjustable directly in the monitor from **1–90 days**, with **30 days** as the default. Archive data starts with this update; earlier aggregate counters cannot be reconstructed into historical intervals. The retention input and Apply button now have matching height and alignment across themes, languages and mobile layouts.
- **Configurable read deadlines:** Approved local HTTP and WebSocket reads now default to **15 seconds**, configurable from **8–60 seconds**. Actual writes and WebSocket connection setup retain their eight-second limits. Matter and Cloud deadlines remain unchanged, and commands are not automatically replayed.
- **BTHome and Scenes:** BLU Motion ZB provides named **Dark, Twilight and Bright** conditions without fabricated lux values. Invalid or stale readings cannot satisfy Scene conditions. Original BLU Motion devices retain actual lux, motion and battery readings while unsupported light-level entries and their cached HomeKit services are removed.

Intermittent device or network failures can still cause timeouts; longer read deadlines may increase waiting time.

Before updating, create a Homebridge backup. Keep your existing configuration and permanent device IDs, then restart Homebridge through its web interface.

Validation: 757 automated tests passed locally in all six Node.js 22/24/26 and Homebridge 1/2 combinations. Targeted browser checks cover both themes, mobile layout, four languages and Firefox/Chromium downloads.
