# Shelly ZEPRA 2.0.2

- **Virtual Apple Home controls** can trigger Scenes from switches, momentary buttons, dimmers, shades, alarm modes and other supported controls. Group up to 16 controls in one accessory. Apple Home chooses the tile layout. Media profiles remain experimental, and TV accessories require separate pairing.
- **Scene templates** copy conditions, schedules, actions and delays. The copy starts disabled. Existing Apple Home controls stay linked to the original. Action targets now follow the same device order as condition sources.
- **HomeKit status** recovers from false communication warnings on cached services when a Shelly poll returns the needed status. Missing or stale readings still report a fault. Device timeouts can still occur and the transport deadlines are unchanged.

Existing configuration and accessory identities are preserved. See the [virtual controls guide](SCENE-CONTROLS.md) and [installation instructions](INSTALLATION.md).
