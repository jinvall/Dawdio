# Slutty Rabbit Productions Universal Project Format (`slutty-rabbit-project` v1.0.0)

## 1. Design Goals

- Platform-independent JSON document storing all musical structure, synthesis settings, mixer routing, automation, and asset references.
- Explicitly versioned with `schemaVersion` so future versions migrate forward safely without data loss.
- Binary audio assets stored separately in IndexedDB (web) or project bundle directory (native) and linked by `assetId` and SHA/FNV integrity checksum.
- Missing audio files or unavailable external plugins remain preserved in metadata and are surfaced to the user instead of silently dropped.

## 2. Top-Level Structure

```json
{
  "format": "slutty-rabbit-project",
  "schemaVersion": "1.0.0",
  "id": "uuid",
  "metadata": {
    "title": "Untitled Session",
    "author": "",
    "createdAt": "ISO-8601",
    "updatedAt": "ISO-8601",
    "bpm": 120,
    "timeSignature": { "numerator": 4, "denominator": 4 },
    "swing": 0,
    "keySignature": { "root": "C", "scale": "minor" },
    "notes": ""
  },
  "transport": {
    "loopEnabled": true,
    "loopStartBar": 0,
    "loopEndBar": 4,
    "mode": "pattern",
    "metronomeEnabled": false,
    "countInBars": 0
  },
  "channels": [],
  "patterns": [],
  "tracks": [],
  "clips": [],
  "automationLanes": [],
  "markers": [],
  "mixer": {
    "channels": [],
    "master": {}
  },
  "assets": [],
  "externalPlugins": []
}
```

## 3. Integrity & Recovery

1. **Atomic Save**: Writes serialize to a staging string, validate required fields, rotate the previous valid save to `cadence_backup_prev`, and then update `cadence_active_project`.
2. **Autosave Recovery**: Periodic recovery snapshots persist every 15 seconds while dirty, allowing restoration after unexpected tab close or crash.
3. **Validation**: Imported `.srp.json` files are parsed and checked for format identifier, numeric bounds (BPM 30–300, gain bounds, step counts), and orphaned references.
4. **Checksum Tracking**: Imported and recorded audio assets compute a lightweight content checksum stored on the `AudioAssetMeta` record to detect duplicates and corruption.
