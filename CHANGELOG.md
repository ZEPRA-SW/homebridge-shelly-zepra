# Changelog

## 2.0.3

- **i4 and other physical buttons in Apple Home** can appear as individually named accessories. Choose **Separate accessory per button** under the device input settings. Grouped buttons have distinct HomeKit indices. In Apple Home, assign a scene directly to an accessory’s single-press action.
- **Default channel names** follow the device’s reported component number. The first input or output starts at zero. Existing names that match the old generated defaults are corrected. Custom names and channel IDs are preserved.
- **Input settings** stay open while changing an input’s display type.

Switching to individual accessories can require assigning rooms and automations again for affected buttons.

## 2.0.3-beta.2

- Optionally expose each enabled physical button input as an individual named Apple Home accessory. Switching layouts may require assigning rooms and automations again for affected buttons.

## 2.0.3-beta.1

- Give physical buttons on a shared Apple Home accessory stable button numbers. Existing accessory and service identifiers are preserved.

## 2.0.2

- **Virtual Apple Home controls** can trigger Scenes from switches, momentary buttons, dimmers, shades, alarm modes and other supported controls. Group up to 16 controls in one accessory. Apple Home chooses the tile layout. Media profiles remain experimental, and TV accessories require separate pairing.
- **Scene templates** copy conditions, schedules, actions and delays. The copy starts disabled. Existing Apple Home controls stay linked to the original. Action targets now follow the same device order as condition sources.
- **HomeKit status** recovers from false communication warnings on cached services when a Shelly poll returns the needed status. Missing or stale readings still report a fault. Device timeouts can still occur and the transport deadlines are unchanged.

Existing configuration and accessory identities are preserved. See the [virtual controls guide](SCENE-CONTROLS.md) and [installation instructions](INSTALLATION.md).

## 2.0.2-beta.5 (local test package)

- Fix stale HomeKit errors for cached `StatusFault` and `OutletInUse` characteristics when the corresponding Shelly status is available. Report genuine stale or unavailable readings as faults.

## 2.0.2-beta.4 (local test package)

- Copy an existing Scene as a disabled template, including its conditions, schedule and action stages. Each copy gets a new identity.
- Keep Apple Home controls and their bindings attached to the original Scene. Copied actions use their saved fixed values when the original takes input from a slider.
- Sort action targets in the same device groups and order as condition sources.

## 2.0.2-beta.3 (local test package)

- Create new HomeKit controls exclusively under Scene → Virtual controls. Remove the older per-Scene creation dropdown and name editor to avoid two competing setup paths.
- Display existing older Scene controls with their saved type/name and an explicit removal option. Preserve their configuration and HomeKit identities until deliberately removed; do not copy them into new accessories automatically.
- Link manual-start and percentage-control guidance to Virtual controls. Keep invalid manual or percentage configurations visible if removing an old control leaves them without a matching input.
- Retain the local beta scope and existing runtime behavior.

## 2.0.2-beta.2 (local test package)

- Add a Virtual switches subview under Scene with freely named accessories and up to 16 independently named controls per accessory.
- Offer 24 explicit native HomeKit profiles, including switches, momentary buttons, lighting, covers, alarm modes, climate and selected water/media controls. HomeKit determines presentation and tile grouping; some profiles require real feedback and media support is experimental.
- Bind supported operations or exact states to Scenes; optionally pass explicitly marked percentage values to selected percentage actions. Keep temperature, angles, time and other native units intact.
- Configure current-state feedback separately from target inputs. Unknown/stale feedback stays unavailable; restoring persistent logical state never starts a Scene. Validate binding and feedback loops.
- Preserve existing per-Scene controls and accessory identities. TV profiles use separate external-accessory pairing. No Shelly hardware is emulated or added to Shelly Cloud.
- Keep this beta local and block accidental npm publication. See SCENE-CONTROLS-BETA.md for limits and iPhone testing.

## 2.0.2-beta.1 (local test package)

- Add optional Apple Home controls per Scene: a momentary button or a persistent switch.
- Add experimental dimmer and cover controls that can pass a percentage to explicitly selected Scene actions.
- Preserve existing accessory identities and automatic Scene behavior when no control is configured.
- Keep this beta local; see SCENE-CONTROLS-BETA.md for installation and device testing.

## 2.0.1

- Add local HTTP, WebSocket and supported Matter connection choices while keeping existing device identities and configuration.
- Add archived period CSV reports, Firefox downloads, counter reset and configurable 1–90 day retention.
- Support BLU Motion ZB light levels and omit unsupported light levels for the original BLU Motion.
- Align the retention input and Apply button across themes, languages and mobile layouts.
- See the migration guide for compatibility, device checks and read timeout settings.

## 2.0.1-beta.10

- Omit the unsupported light-level component for the original BLU Motion when the Shelly host confirms model ID 5. Keep its Lux, motion and battery readings; keep light levels for BLU Motion ZB and generic BTHome devices.
- Remove that component from plugin status, available Scene sources and HomeKit services without deleting components on the Shelly or altering saved sensor identities.

## 2.0.1-beta.9

- Add a persistent, minute-resolution connection measurement archive with configurable retention from 1 to 90 days (30 by default), set directly in the connection monitor. Store counters and durations without device payloads; compress completed days.
- Export a chosen start/end interval from recorded data. Preserve archived counters when starting a new live counter window with Reset; do not reconnect devices or change their settings.

## 2.0.1-beta.8

- Use named-file navigation for the Firefox CSV download link; retain the normal download route in other browsers and keep text/copy fallbacks.
- Include measurement start and last completed measurement in the connection monitor and CSV, using the actual counter timestamps. Show the browser time zone and leave unmeasured periods unavailable.
- Support the BLU Motion ZB BTHome light-level object as Dark, Twilight or Bright in device status and Scene conditions. Preserve the existing Lux support for the original BLU Motion without converting the new levels into invented Lux values.
- Offer BLU Motion ZB in both sensor settings areas. Existing BTHome mappings also decode the new object without changing sensor IDs.
- Expose the light level as a read-only custom sensor characteristic. Apple Home may not display custom sensor values; the plugin status and Scenes provide the named levels.
- Reject missing, invalid or stale light levels as unavailable, including for Scene comparisons. No new polling loop or sensor configuration changes are introduced.

## 2.0.1-beta.7

- Keep a visible CSV download link available after export and provide complete CSV text and a copy option for browsers that restrict downloads. Preserve sorting, measurement history, UTF-8 and spreadsheet formula protection.
- Add a shared local read timeout in General settings: 15 seconds by default, configurable from 8 to 60 seconds. Apply it to explicitly supported local HTTP and WebSocket reads; actual writes and WebSocket connection opening retain their eight-second limits.
- Distinguish WebSocket read timeouts from commands with an unknown acknowledgment, and include the applied deadline and phase in timeout diagnostics. No new command retries are introduced. Matter and cloud deadlines are unchanged.

## 2.0.1-beta.6

- Show a compact connection list with expandable measurements and history for each device.

## 2.0.1-beta.5

- Keep connection-monitor labels and values readable in narrow Homebridge windows and on phones.
- Sort the connection monitor by device, transport or state.
- Export the connection monitor as CSV, including prior measurement windows.

## 2.0.1-beta.4

- Use one symbol on collapsed device settings cards to show the configured connection method and its reachability.
- Use the same connection settings layout for shading and other Shelly devices.

## 2.0.1-beta.3

- Place an individual connection symbol next to the status lamp on collapsed device settings cards.
- Show device reachability on collapsed shading settings cards.
- Document WebSocket, Matter pairing, compatibility and transport measurements in the package README.

## 2.0.1-beta.2

- Show the configured connection method on collapsed device settings cards.

## 2.0.1-beta

- Explain the steps for adding and pairing a Matter device next to the connection method.

## 2.0.0-beta.2

- Place the connection method above the base fields for local device setup.
- Keep scheduled reboots optional for each local device. Use the selected HTTP or WebSocket channel, with an isolated local HTTP maintenance call for Matter. Cover movement and wind protection still take priority.

## 2.0.0-beta.1

- Add optional local WebSocket and Matter transports per compatible device.
- Keep the existing configuration, Apple Home accessory identities and HTTP/Cloud defaults on upgrade.
- Pair eligible Matter devices in Connections while their previous transport remains active. After capability verification, select Matter in device settings.
- Record timeouts, other errors and operation duration. Keep the last measurement window per transport across restarts.
- Place the optional slat correction after manual height changes with the other Raffstore controls.

## 1.2.8

- Honor the Homebridge light/dark preference across the shared header, general settings, Scenes and both embedded device areas.
- Isolate shared UI colors from host-dialog styles and apply the selected theme before loading embedded documents.
- Improve light-mode contrast for controls, validation messages, device status, timeline labels, status chips and angle diagrams.
- Retain local polling/timeout behavior from 1.2.7; no changes to device configuration or control commands.

## 1.2.7

- Reduce local cover poll traffic by batching the identity/config/status reads under the existing per-device queue, with one fresh hardware-ID verification per batch.
- Cache only local configuration/settings for at most 60 seconds; live positions, sensor samples and BTHome measurements remain uncached by this change.
- Invalidate configuration caches after failures, hardware/firmware/profile changes and plugin-issued writes or reboots. Every control command retains its own fresh hardware-ID check.
- Spread recurring local poll starts with bounded per-device drift (up to 15%, capped at 3 seconds, never shorter than the configured interval). Cloud scheduling is unchanged.
- Add sanitized request/response-body timeout diagnostics for general local devices, including method, phase, duration and known transport codes.
- Keep the eight-second request deadline and existing read-only retry limit. Never replay movement, output or reboot commands automatically.

## 1.2.6

- Add the large official Verified by Homebridge badge below the README heading and remove the obsolete verification disclaimer.
- Default new configurations and unsupported-language fallbacks to English; retain existing explicit language choices.
- Leave new latitude/longitude fields blank. Require a valid explicit site only when solar automation is enabled, with instructions in all four languages.
- Prevent solar geometry from silently using example coordinates and show missing-site feedback in the overview.
- Replace the time-zone text field with a dropdown. New configurations use the Homebridge host system zone; existing explicit zones and aliases are retained. The browser zone does not override the host default.
- Retain existing coordinates, device IDs, Scenes and all protection/movement behavior. No new runtime dependency, telemetry or installation hook.

## 1.2.5

- Declare HomeKit/HAP support with the `supports-hap` keyword.
- Keep Homebridge only in development dependencies; installations use the existing Homebridge host without automatically installing a peer copy.
- Check transport declarations, dependency placement and package/lockfile versions before release.
- Retain the WS90, sensor-selection and Scene current-value improvements from 1.2.4.

## 1.0.3

- Validate the shared time zone before either device engine starts, preventing an uncaught scheduled-reboot initialization error.
- Report invalid time zones in all four languages without starting devices or modifying existing state.
- Includes the safe configuration rejection introduced in 1.0.2.

## 1.0.2

- Catch malformed shared device lists and invalid general-device settings before initialization.
- Report the configuration error in the selected language and remain inactive without modifying cached accessories or persisted state.

## 1.0.1

- Complete German, English, French and Spanish language support across the shared interface, general devices and Scenes.
- Translate existing Scene history at display time while retaining user names, IDs and automation values.
- Fill remaining shading translations, accessibility labels, date/time formats and generated HomeKit labels.
- Add four-language catalog and browser regression checks, including switching languages with an existing configuration.

## 1.0.0 — initial public release

- Combine supported Shelly general devices and solar shading in one Homebridge bridge.
- Keep device editors and status dashboards separate, with shared general settings.
- Share cloud scheduling across device areas, independently per server/key combination.
- Add configurable HomeKit visibility and retain device identification checks.
- Provide solar shading timelines, slat following, wind controls and manual pauses.
- Provide local Scenes with nested AND/OR trees, ordered stages, delays and intermediate condition gates.
- Provide optional restoration of prior target values, a fulfilled-condition indicator and a ten-event protocol per Scene.
- Put Add condition beside Continue to action and expose AND/OR directly.
- Prepare English public documentation and sanitized, reproducible source and release assets.
- Publish version 1.0.0 to npm for standard Homebridge installation.

This is the first public release. See README.md for tested combinations, model evidence and limitations. The public preparation does not add npm publication or certify untested devices.
