# Shelly ZEPRA for Homebridge

[![Verified by Homebridge](https://img.shields.io/badge/homebridge-verified-blueviolet?color=%23491F59&style=for-the-badge&logoColor=%23FFFFFF&logo=homebridge)](https://github.com/homebridge/homebridge/wiki/Verified-Plugins)

Shelly ZEPRA brings supported Shelly devices and solar shading into Apple Home through Homebridge. Choose local HTTP, WebSocket or Matter for each compatible device. The plugin also provides device dashboards, local Scene automation with dew-point calculation, and a shared queue for Shelly Cloud requests.

**Your Shellys in your language: Deutsch · English · Français · Español.** The four languages cover the entire interface — device settings, live status, shading, Scenes, help texts and event history — with one shared language selection.

**Version 2.0.2** adds configurable virtual Apple Home controls, Scene templates and a fix for stale HomeKit warnings. See the [virtual controls guide](SCENE-CONTROLS.md).

## Features

- **Shading:** roller shutters and Venetian blinds, separate height and slat controls, daily sun-period timelines and live position visualizations.
- **Solar automation:** per-device orientation, independent left/right sun limits, signed start/end offsets, adjustable slat update interval and minimum change, and a configurable end position.
- **Manual control and protection:** automatic pause, optional wind-alarm controls for blinds, global controls and restoration after a wind alarm. Height and slat commands use the existing movement queue and position feedback.
- **Other Shelly devices:** supported relays, plugs, lights, inputs, energy meters, add-ons and BTHome readings, grouped by device model and channel. Plus 1 Mini, Pro 3EM and Pro 3EM-400 have separate model selections.
- **Connection monitor:** view reachability, recent device updates and supported capabilities. Compare measured operation duration, timeouts and other errors per device and transport.
- **Four complete interface languages:** German, English, French and Spanish throughout all device areas and Scenes.
- **Scenes:** nested AND/OR conditions, confirmation durations, schedules, ordered actions, delays and intermediate conditions with timeouts.
- **Virtual controls:** group named switches, momentary buttons and selected native HomeKit control profiles into accessories; assign Scenes to each supported operation and configure actual feedback separately. Apple Home determines the final tiles and grouping.
- **Current source feedback:** read-only sensor values, On/Off states, dim levels and cover feedback below the chosen Scene measurement; stale or unavailable feedback is clearly marked.
- **Dew-point automation:** calculate dew point from selected temperature and relative-humidity readings, view the current result and use °C thresholds with hysteresis and confirmation durations in Scene conditions.
- **One cloud queue:** both device areas share request spacing, coalesced reads and rate-limit cooldowns per cloud server/key combination.
- **HomeKit visibility:** hide an individual device from Apple Home while retaining its plugin dashboard and configured automation.
- **Device configuration:** collapsible cards, copying and sorting. Common settings are edited once.

Devices are added manually; there is no automatic discovery. The plugin does not install scripts on Shelly devices.

## Requirements

The package requires Node.js 22.13 or later in the 22 line, Node.js 24 or 26, and Homebridge 1.8+ or 2.x. The [upgrade and migration guide](MIGRATION.md) lists the tested combinations. Matter requires a ZEPRA child bridge and a local network that allows Matter discovery and IPv6 communication between Homebridge and the device.

For local access, Homebridge must be able to reach each device. Enter its host and the expected Shelly hardware ID; the permanent plugin ID is a separate identifier and should remain stable after pairing. For cloud access, enter the appropriate Shelly Cloud server, key and device ID for each device. Different cloud servers and keys are supported.

Shading requires original Shelly firmware with the Gen2+ Cover RPC interface, cover mode and calibration. Venetian blinds additionally require available and enabled slat control. A relay operating in switch mode belongs in **Other Shelly devices**, not in **Shading**.

## Compatibility

| Area | Support scope | Evidence and limits |
| --- | --- | --- |
| Shading | Gen2+ devices exposing the required cover and position APIs; slat control where available | Height/slat operation has been user-tested with Shelly Plus 2PM and 2PM Gen3. This does not validate every firmware or the latest Scene features. |
| Multiple cover channels | Separate configured entries for each cover channel | A dual-cover device uses the same host/hardware ID with different channel numbers and permanent plugin IDs. Pro Dual Cover hardware operation has not been confirmed by a live test. |
| General devices | Model templates for selected Gen1, Plus, Pro, Gen3 and Gen4 devices | Only functions exposed by the selected model and returned device data are available. Model selection is not a guarantee that every firmware feature is supported. |
| Energy meters | Selected EM/3EM and Pro/Gen3 meter models | Shelly EM Gen1 identification and its two measurement channels were checked read-only; its relay was not switched in that check. |
| BTHome | Configured sensor groups and supported readings supplied by the host device | IDs remain visible. Missing, stale and unsupported readings are not presented as fresh values. Raw BTHome button events are not Scene triggers. |

Gen1 cover control, including Shelly 2.5 in roller mode, is not supported by the shading engine. A Shelly 2.5 may still be used as a supported general relay in relay mode. The general-device engine deliberately excludes cover profiles.

Cloud access has additional restrictions: thermostat control, virtual components, button events and scheduled device reboots are not equivalent to their local counterparts. Supported functions depend on the model, firmware and data provided by Shelly Cloud.

## Connection methods

| Method | When to use it |
| --- | --- |
| **HTTP** | Default for existing local devices. Uses periodic status reads and remains the local option for supported Gen1 devices. |
| **WebSocket** | For compatible Gen2 and newer Shellys. Homebridge opens a direct local RPC connection for commands and live status updates. The Shelly setting **Outbound WebSocket** can stay off. [Shelly RPC channels](https://shelly-api-docs.shelly.cloud/gen2/General/RPCChannels/#websocket) |
| **Matter** | For eligible models and firmware that expose the configured device functions. ZEPRA pairs with the Shelly as a local Matter controller and publishes the accessories to Apple Home through Homebridge/HomeKit. [Shelly Matter documentation](https://shelly-api-docs.shelly.cloud/gen2/ComponentsAndServices/Matter/) |
| **Shelly Cloud** | For devices configured with a Shelly Cloud server, key and device ID. The existing cloud connection and request queue remain available. |

V2 supports Matter shade height, tilt where verified, and a compatible single on/off channel. Use WebSocket or HTTP for devices that need dimming, energy readings or BTHome. A Venetian blind without Matter tilt can use height-only control after confirmation if its configuration permits it.

Choose **Connection method** in the device settings. Save and restart the ZEPRA child bridge to apply the change. During ordinary WebSocket and Matter operation, status and commands use the selected connection. Explicit device checks and Matter setup can use local HTTP. When the optional daily restart is enabled, it uses HTTP for HTTP and Matter devices and WebSocket for WebSocket devices.

### Pair a Shelly with Matter

1. In ZEPRA, add the Shelly with its local host and Shelly hardware ID, save it and restart the ZEPRA child bridge. Run **Check device** in its settings.
2. Enable Matter on the Shelly and open its pairing window. For a Shelly already paired to another controller, use that controller to open an additional pairing window and obtain a fresh code.
3. Open **Connections**, choose the device in Matter setup and enter its manual pairing code. Once the available functions have been verified, choose **Matter** in the device settings, save and restart the child bridge.

An existing ZEPRA installation can keep the same device entries, permanent IDs and Apple Home accessories when changing transports. Keep the existing bridge paired in Apple Home. Matter pairing adds the Shelly to ZEPRA's controller separately.

## Installation

Install Shelly ZEPRA through Homebridge UI. See the [installation guide](INSTALLATION.md) for npm and GitHub archive instructions. Existing installations can find upgrade details in the [migration guide](MIGRATION.md).

The package is also available on [npm](https://www.npmjs.com/package/homebridge-shelly-zepra). For manual installation of this release, use `homebridge-shelly-zepra-2.0.2.tgz` from the [GitHub release assets](https://github.com/ZEPRA-SW/homebridge-shelly-zepra/releases) and follow [INSTALLATION.md](INSTALLATION.md).

The package has no installation hooks that enable or disable other plugins or rewrite the Homebridge configuration.

## Configuration

Use the Homebridge plugin UI. The top-level areas include **Shading**, **Other Shelly devices**, **Scene**, **General settings** and **Connections**. On collapsed device cards, the symbol shows the selected transport. Green means reachable, red means offline or stale, and white means the status is unknown. Open **Connections** for capabilities, recent updates and transport measurements.

A minimal platform block is:

```json
{
  "platform": "ShellyZepra",
  "name": "Shelly ZEPRA",
  "language": "en",
  "pollInterval": 20,
  "devices": [],
  "shading": {
    "timeZone": "Europe/Berlin",
    "devices": []
  },
  "scenes": []
}
```

General devices are stored in `devices`; shading devices are stored in `shading.devices`. Configure the actual coordinates and time zone before enabling solar automation. The time-zone dropdown initially selects the Homebridge host system zone, not the browser zone; an explicitly saved zone is retained. Choose the installation site’s zone if the Homebridge host uses a different one. The selected zone applies to the daily overview, Scene schedules and scheduled reboots, including daylight-saving changes. Coordinates determine solar geometry; a time zone is not inferred from them. New configurations and the public example leave latitude and longitude empty. Enter your own installation coordinates before enabling solar automation; they are required for solar automation, not for manual shading or other devices. Zero coordinates are valid. Existing explicit coordinates are retained.

A physical Shelly cannot be configured in both device areas at the same time. Multiple cover channels of one device are configured as separate shading entries. Keep permanent plugin IDs unique and stable. A cover ID identifies a channel, not the device hardware.

`pollInterval` controls regular status reads for HTTP and Cloud devices. It is separate from the minimum interval between automatic slat adjustments and the minimum required slat change. Raising the status interval can delay condition confirmation and position feedback. Cloud shading uses a minimum 30-second polling interval.

### HomeKit visibility and pairing

The **Show in Apple Home** option controls whether a device is published to HomeKit. Hiding it retains polling, dashboard data and configured plugin automation. Re-enabling preserves its plugin UUID, but Apple Home room assignments and automations may need review.

After adding a device, save the configuration and restart the ZEPRA child bridge. New accessories normally appear through the existing paired bridge; check Apple Home's default room. Removing and re-pairing the bridge is not required for ordinary additions.

### Languages

The entire custom interface supports **German, English, French and Spanish**, including general settings, both device areas, status views, Scenes, validation messages and Scene history. New configurations default to English. Choose the language once in **General settings**. An explicitly saved German, English, French or Spanish selection is retained. Existing Scene history is translated when displayed; device identifiers, user-defined names and automation values are preserved. Save and restart the child bridge to apply the language to runtime logs and default HomeKit labels.

## BTHome sensors on a shading host

Add sensor mappings directly to the existing device under **Shading → Devices → BLU / BTHome** when that Shelly operates a blind or shutter. Do not add the same physical host again under **Other Shelly devices**. Sensor reads use the existing host connection and request queue. They do not create another cover, host accessory or output controller. The BTHome readings appear in the shading status card and are available as Scene sources under the existing shading device. Sensor freshness is independent of cover feedback.

This extension supports local read-only measurements and contact/motion states. BTHome button event streaming on shading hosts is not implemented; existing general-device button support is unchanged. Hiding the shading device from HomeKit also hides its attached sensor accessories while retaining plugin status and Scenes.

Scene source devices are grouped by device category, with Pro devices in their own categories, and sorted by name within each category. Stored device IDs, sources and Scene settings remain unchanged. A separate **Sensors** group lists configured BTHome groups, including the WS90, and available native/Add-on sensor components directly. Select the sensor first, then its measurement; the existing Shelly host and sensor ID are assigned automatically. For direct sensors, selecting a measurement sets the appropriate numeric or state comparison. Configured BTHome groups remain visible while offline without inventing readings. Direct sensor measurement names appear first, followed by their component ID. A read-only information line displays the current value or state using existing cached status updates. It never copies the live value into a condition threshold or changes an action. Missing, faulty, stale or future-dated feedback is unavailable.

## Shelly BLU Motion ZB

The BLU Motion ZB sends a BTHome **light level** (`0x64`): **Dark**, **Twilight** or **Bright**. It does not send the original BLU Motion's Lux object through this interface. The plugin displays the named levels in both device status areas and offers them as state conditions in Scenes. No Lux values are inferred. Existing BLU Motion Lux readings are unchanged.

When the host confirms model ID 5 for the original BLU Motion, its unsupported light-level component is omitted from status, available Scene sources and HomeKit services. Lux, motion and battery remain available. This uses the host-reported model identity, so older plugin selections for a BLU Motion ZB continue to work. No component is deleted on the Shelly.

Keep the existing sensor ID and BTHome device component on its Shelly host. Existing generic or BLU Motion mappings decode the new object automatically; **Shelly BLU Motion ZB** is also available in the sensor model list. Missing, invalid and stale levels remain unavailable. This uses the host's configured BTHome interface and does not add a Zigbee coordinator. The level is available as a read-only custom HomeKit sensor value; Apple Home may not display custom sensor values, so use the plugin status and Scenes for the named states. See the [official Shelly specification](https://shelly-api-docs.shelly.cloud/docs-ble/Devices/BLU_ZB/BluMotionZB/).

## Ecowitt WS90 Powered by Shelly

Configure the Shelly-compatible WS90 weather station as a BTHome device on a supported Shelly host first. In the host's plugin settings choose **Add BLU / BTHome**, select **Ecowitt WS90 Powered by Shelly** and enter the BTHome device component actually configured on that host. The station is a host-connected BTHome device, not a separate IP-controlled relay. Existing **Other BTHome sensors** mappings continue to work.

The weather mapping covers wind speed, gust speed, wind direction, rain status, UV index, air pressure, reported dew point, capacitor voltage and reported precipitation, alongside battery, illumination, humidity and temperature. Object types and occurrence indices follow the [official Shelly WS90 specification](https://shelly-api-docs.shelly.cloud/docs-ble/Devices/BLU_ZB/wstation/). Wind and gust speed use km/h, converted once from Shelly's decoded m/s readings. Other measurements retain Shelly's decoded units. Reported precipitation is shown in mm without assuming an hourly or daily period.

The maintainer confirmed the WS90 update from local test build `1.2.1` in practical use.

Fresh decoded sensor packets remain valid when the host reports `paired: false`; pairing for direct Bluetooth access is separate from receiving broadcast measurements. Device errors, decoding errors and invalid or stale sensor values are still rejected.

Each weather reading retains its BTHome component identity. Invalid, stale, missing or faulty readings remain unavailable; a valid zero remains zero. New WS90 selections use a 120-second stale limit by default. BTHome confirmation durations and intermediate Scene conditions use the sensor measurement timestamp; repeatedly polling an unchanged host cache does not count as a new confirming sample. Weather values can be viewed in the status dashboard and used as Scene conditions. Additional weather values use custom read-only HomeKit characteristics; their display depends on the HomeKit app. Apple Home does not offer standard tiles for every weather measurement.

No scripts or peripherals are created on the station or its host. The plugin uses the existing configured component reads. The maintainer has confirmed the WS90 update in practical use. Automated checks cover the latest Scene editor feedback; practical coverage differs by model and function.

## Sensor Add-on inputs

For supported Sensor Add-ons, enable the required digital inputs for contact switches and select the configured analog input as a percentage or voltage reading. Component numbers must match the peripherals already configured on the Shelly; the plugin does not create or rewire those peripherals. The Pro Sensor Add-on supports two separately configured analog inputs.

Enabled analog inputs show their current value and unit in the device status view and can trigger Scene value conditions. Missing, faulty or stale measurements do not count as valid values. Analog measurements are read-only and use a custom HomeKit characteristic; Apple Home has no standard generic analog-value tile, so use the plugin dashboard, Scenes or a compatible HomeKit app for these readings. Live validation with the connected sensors is still required.

## Scenes

A Scene has one start-condition tree and one ordered sequence of action stages. AND requires all child conditions; OR requires at least one. Groups and stages are collapsible.

1. Add a Scene and select **Status**, **Value**, **Time** or **Dew point** conditions. Choose the Shelly first, then its state or sensor reading. BTHome identifiers are retained for assignment.
2. Use **Add condition** beside **Continue to action** to add conditions. Select AND/OR for the group; nested groups support more complex expressions.
3. Add action stages. Each stage runs its fixed delay, then its optional intermediate conditions, then its action. Intermediate conditions have a maximum wait, default 300 seconds.
4. Choose **Off**, **Always active** or a weekday/time activation window. New Scenes are off. Save and restart the child bridge to apply configuration changes.

Supported actions include output on/off, light brightness, shade height/slats and configured Auto, Auto Pause and Wind Alarm controls. For shading, **0% means closed and 100% means open**. For slats, **100% means horizontal**.

A status/value condition with zero confirmation duration triggers on a false-to-true transition; the first fresh value after startup or a data gap is the baseline. Positive durations require a continuously matching condition and a fresh confirming reading after the duration. Hysteresis is available for numeric thresholds. Time conditions match the configured local minute and weekdays, at most once per matching clock branch and local day; missed times are not replayed.

After the first command is accepted, the original trigger normally stays latched so a sequence such as light on, wait, light off can complete. Later stages may impose their own conditions. Failed stages, expired waits, activation-window expiry and shutdown stop remaining actions. Already accepted commands are not automatically retried. Waiting sequences are marked aborted after a restart and are not resumed.

### Dew-point conditions

Choose **Dew point** as a Scene condition, select a temperature source and a relative-humidity source, then set the comparison and dew-point threshold in °C. Both native and configured BTHome readings can be selected, with their device/sensor identifiers retained. The two readings must describe the same air; selecting unrelated locations does not yield a meaningful local dew point. A read-only preview shows the current result when both readings are valid and fresh.

The calculation uses the [NPL Magnus approximation over water](https://www.npl.co.uk/resources/q-a/dew-point-and-relative-humidity), with coefficients 17.62 and 243.12. Input temperature must be between −45 and 60 °C and relative humidity must be greater than 0 and no more than 100%. This is a dew-point estimate over water, not a frost-point calculation. Missing, faulty, stale or out-of-range readings are unavailable and cannot trigger or reset a Scene. Confirmation duration requires fresh samples from both sources. Dew-point conditions also work in nested AND/OR groups and between action stages.

### Optional return to the previous state

Enable **Restore previous state when the condition resets** to capture original target values before the first command. Once the entire start-condition expression becomes definitively false, the Scene attempts to restore its accepted changes to those original values. This is restoration, not simply inversion. Unknown original values block the Scene from starting; missing source data does not count as a reset.

For blinds, restoration includes height, slats and the previous automation-pause state where available. The existing motion buffer and position confirmation remain in use. Known later controls, changed targets, wind protection and recovery locks take precedence. Same-value external writes without identifiable provenance cannot always be distinguished. A partial or failed reset is recorded without automatic retries. Pending reset contexts are discarded and logged after a Homebridge restart.

### Status lamp and protocol

The green lamp in a Scene's collapsed header means its start conditions, including confirmation durations, are currently fulfilled and allowed by the Scene mode/schedule. False, unknown, stale or disabled conditions are gray. The lamp does not confirm that an actuator has reached its destination.

Each Scene retains its **last ten events**, newest first. These include triggers, waits, command handoffs, confirmed shade returns, skipped resets and abort reasons. A handoff entry is distinct from physical arrival. Status and protocol refresh roughly every five seconds while the Scene view is visible, without rebuilding focused input fields.

Scenes evaluate existing in-memory status snapshots and do not add regular Shelly reads. Limits include 100 Scenes, 20 action stages per Scene, five nested condition levels, at least five seconds between triggers and 30 Scene commands per minute in total. Actuator trigger cycles are rejected during validation.

## Cloud behavior and protection

Requests are spaced by at least two seconds per server/key combination. Duplicate queued reads are combined. Rate limiting sets a shared cooldown; repeated limiting increases the pause. Controls with ambiguous results are not blindly replayed.

Only requests inside this ZEPRA instance share its queue. Other plugins, applications and Homebridge installations using the same cloud account still contribute to cloud limits. Avoid duplicate control paths while testing.

Cloud feedback may be delayed. Wind and stop commands still depend on server limits and connectivity. **Cloud control must not be the only time-critical wind-protection mechanism.** Plugin locks cannot block commands sent directly to a Shelly by another system.

## Migration

This is a separate platform, `ShellyZepra`, combining the general-device and shading engines. It does not automatically replace existing Shelly plugins. Back up Homebridge and prevent parallel polling/control of the same devices during migration.

The optional `scripts/merge-config.cjs` helper merges exported `ShellyRaffstore` and `ShellyUniversal` platform blocks into a new ZEPRA block. It leaves its input files and the active Homebridge configuration unchanged, and refuses to overwrite an existing output file:

```bash
node scripts/merge-config.cjs old-shading.json old-devices.json zepra-config.json
```

The new ZEPRA child bridge must be paired in Apple Home. Room assignments, scenes and automations from separate old bridges are not automatically transferred. Runtime cache state such as current Auto, Pause and Wind Alarm values is not imported from configuration exports. Export files can contain credentials; keep them private.

## Testing

All 757 automated tests pass locally with real Homebridge/HAP libraries under Node.js 22, 24 and 26 against Homebridge 1 and 2. The CI workflow is configured to run this matrix on Linux. Browser checks cover both themes, mobile layouts, all four interface languages, the connection monitor, archived period exports, retention, counter reset, BLU Motion ZB and ordinary Firefox/Chromium downloads inside the Homebridge frame. Simulated transport and filesystem tests do not establish fault-free operation on every device or firmware. Live read-only checks covered the two BLU Motion models and archive/reset persistence; the longer on-device monitoring test remains ongoing.

For development:

```bash
npm ci --ignore-scripts
npm run check
npm test
```

## Feedback, suggestions and bug reports

Please send feedback, feature suggestions and bug reports to [pm@zepra-app.de](mailto:pm@zepra-app.de). You can also open a GitHub issue.

Include the plugin, Homebridge and Node.js versions, Shelly model/firmware, local or cloud connection, the relevant sanitized log excerpt and steps to reproduce. Describe whether the Shelly app or direct device interface still works at the same time.

Do not post cloud keys, passwords, full Homebridge backups or unredacted configuration exports. Keep configuration and backups private; the plugin uses the credentials configured there for local/cloud access.

## License

[MIT](LICENSE).

## Connection measurements

**Connections** records measured operations, timeouts, other errors and average operation duration per device and transport, including failed operations. It also shows when state was last reported. The measured duration covers a transport operation. Time to visible feedback in Apple Home and time to physical movement can be measured separately on site.

Sort the connection list by device, connection method or status. Open a device by name to see its readings and previous measurement windows. The current CSV export includes measurements and history for all listed devices, including the actual start and last completed measurement time. Dates use the displayed browser time zone. Firefox opens the named CSV file through a new tab; a persistent download link and text/copy alternatives remain available.

In **Connections**, choose measurement retention from **1 to 90 days**, with **30 days** as the default. The preference persists without a bridge restart. Reducing retention permanently limits the available older measurements; increasing it does not recover removed data. Cleanup removes complete expired UTC day files; a partly retained file can occupy up to one additional day on disk, while reports enforce the selected cutoff. The archive stores minute aggregates of completed local transport operations: identity/endpoint, counts and durations, without request or response payloads, sensor values or credentials. Completed days are compressed.

Choose a start and end for **Period CSV** to export recorded measurements at minute resolution. Completion minutes are selected from the start up to, but excluding, the end. The export identifies the requested interval and the actual available measurements. It does not attach current device states to historical periods. Archive data starts when this update is installed; older aggregate comparison windows cannot be split retrospectively into arbitrary periods. **Reset counters** starts a new current measurement window while keeping this archive and leaving device connections and controls unchanged.

For a transport comparison, first collect an HTTP baseline and then use a compatible alternative under similar conditions. Compare timeouts relative to the number of measured operations and account for the different mix of reads, commands and connection maintenance. The monitor retains the last measurement window for each transport across restarts. Long-term results depend on the devices, firmware and local network.

### Local HTTP polling

Local cover polling verifies the hardware ID once per read-only batch and always requests live position feedback. Local configuration/settings may be reused for up to 60 seconds; they are invalidated after failures, relevant identity/firmware/profile changes and plugin-issued mutations/reboots. External configuration changes may therefore take up to one minute to appear. General-device status and BTHome measurement timestamps remain fresh and are not extended by a configuration cache.

For local HTTP, movement, output and reboot commands verify the expected device. Control commands use a single attempt. In **General settings**, the **Local read timeout (seconds)** is 15 by default and accepts whole numbers from 8 to 60. It applies to explicitly supported local HTTP and WebSocket reads, including identity checks before a command. The actual write request and WebSocket connection opening retain their eight-second limits. Safe HTTP cover reads may retry once. Unsuccessful reads are shown as unavailable. Longer read deadlines also mean a failed read can hold the device queue longer; they do not repair lost connections, Matter availability or cloud rate limits. Restart the child bridge after changing this setting.

Recurring local polling is spread using a deterministic per-device delay of up to 15% of the configured interval, capped at three seconds, after each completed poll. It never polls earlier than requested. The initial poll is immediate. Cloud polling and shared cloud scheduling are unchanged.

General-device timeout logs identify the failed local HTTP request and its request or response-body phase. The log entries omit credentials.
