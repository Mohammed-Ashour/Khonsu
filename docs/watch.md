# Pass alerts

`khonsu watch` tells you shortly before a satellite is worth looking for. It uses the same viewing windows as `khonsu tonight`: the satellite is sunlit, your sky is dark and it is high enough. See [visibility estimates](visibility.md) for the criteria and limits.

```bash
khonsu watch                                        # the ISS, from your saved location
khonsu watch 25544 48274 --lat 51.48 --lon 0 --lead 15m
khonsu watch --ntfy my-khonsu-topic                 # also notify your phone through ntfy.sh
khonsu watch --once --webhook https://example.test/hook   # one check, for cron
```

Without an ID it watches the ISS (25544). Without `--lat` and `--lon` it uses the observer saved by `khonsu setup` or the TUI's Settings, like `tonight` and `passes`.

## Modes

- **Long-running** (the default) keeps checking until you press Ctrl+C or the process receives SIGTERM, then exits with status 0. It wakes when the next alert is due, and at least every 30 minutes to pick up refreshed elements and recompute the windows. Status lines and warnings go to stderr.
- **`--once`** checks the next 24 hours once and exits. It alerts for any window that starts within `--lead`, or is already under way, and has not been alerted yet. Run it at least as often as the lead time, for example every 5 minutes with the default 10-minute lead:

  ```cron
  */5 * * * * khonsu watch --once --ntfy https://ntfy.example.org/sky > /dev/null
  ```

  When nothing is due, `--once` prints nothing and exits 0.

## Where alerts go

Every alert goes to stdout. `--ntfy` and `--webhook` add destinations, and each destination receives each pass once.

| Destination | What is sent |
|---|---|
| stdout, text | A title such as `ISS visible in 10 min · look SW`, then where it appears, how high it climbs and where it fades, with local times (`--utc` for UTC), and the caveat "Brightness, weather and obstructions may prevent a sighting." |
| stdout, `--format json` | One compact JSON document per line, using the v1 envelope with `kind: "watch_alert"`. |
| `--ntfy URL` | An HTTP POST of the text to an [ntfy](https://ntfy.sh/) topic, with `Title` (RFC 2047 encoded when it has non-ASCII characters) and `Tags: artificial_satellite` headers. A bare topic name means `https://ntfy.sh/<topic>`. Anyone who knows a topic on the public server can read it, so pick a hard-to-guess name or run your own server. |
| `--webhook URL` | An HTTP POST of the same v1 envelope as `--format json`, with `Content-Type: application/json`. Any 2xx status counts as delivered. |

The `watch_alert` record holds `name`, `catalog_id`, `summary`, `alert_at`, `lead_seconds`, `starts_in_seconds` (0 once the window has begun), the visibility criteria and the `pass` with its `start`, `peak` and `end` look points, as in the `tonight` record. It does not include your coordinates. [The schema](schema-v1.json) defines it and [a fixture](fixtures/watch-alert-v1.json) shows an example.

## Repeats, failures and exit codes

Sent alerts are remembered in `watch/alerts.json` inside the cache directory (`--cache-dir`, by default the platform user cache shared with the other commands). Each entry has the catalog ID, the time of the pass's highest point, the destination and a short hash of your rounded location instead of the coordinates. Refreshed elements move a pass by seconds, so an alert counts as sent when a recorded peak is within 10 minutes. Entries are dropped after two days. A damaged file is replaced with a warning. A sidecar `watch/alerts.json.lock` file coordinates overlapping watchers (for example cron plus a daemon) so the same pass is never alerted twice; it is left in place between runs and needs no cleanup.

If a destination fails, the others still receive the alert, and only the failed one is tried again: after a minute in long-running mode, or on the next `--once` run. Elements come from the shared catalog cache, which asks CelesTrak only when its copy is older than `--cache-ttl` (12 hours by default). When retrieval fails, a long-running watcher backs off from one minute up to 30 minutes.

| Status | Meaning |
|---|---|
| 0 | Success: alerts delivered or none due, or a long-running watcher stopped by Ctrl+C or SIGTERM |
| 1 | Invalid input, or with `--once` a delivery or element retrieval that failed. Delivered alerts stay recorded, so the next run retries only what failed. |

With `--format json`, errors are JSON records on stderr, as for the other commands.

`--file` watches records from a local TLE or GP JSON file, every record unless IDs are given, and makes no provider requests. `--time` makes `--once` check as of another time, which helps with testing.
