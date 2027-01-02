# MCP server — media and summary

Issue: #42 (`khonsu mcp`). Branch: `feat/mcp-server`.

## Media files

| File | What it shows |
| ---- | ------------- |
| `before.txt` | `khonsu mcp` at main (1555fd4): exits 127 with `extension "mcp" not found on PATH` |
| `after-session.txt` | Full raw JSON-RPC transcript against the new binary: initialize, notifications/initialized, tools/list, get_satellite_report, get_passes, ping |
| `before.png` | Terminal-style render of `before.txt` |
| `after.png` | Terminal-style render of `after-session.txt` |
| `/tmp/khonsu-media/mcp-server/after-session.webm` | Animated reveal of the after-session transcript (for central gif assembly) |

## What changed

- `cmd/mcp.go` — registers the `mcp` command and wires stdio (protocol on
  stdout, diagnostics on stderr).
- `internal/mcp/` — a stdlib-only MCP server (JSON-RPC 2.0 over stdio,
  protocol `2024-11-05`): initialize, notifications/initialized, tools/list,
  tools/call, ping, plus four read-only tools (`search_satellites`,
  `get_passes`, `get_satellite_report`, `get_tonight`) that wrap the existing
  catalog/orbit/output code.
- `internal/mcp/server_test.go`, `cmd/mcp_test.go` — scripted stdio session
  test, unknown-method and invalid-params tests, and per-tool envelope tests.
- `docs/mcp.md` — command, tools with parameter schemas, an example raw
  JSON-RPC session, and the stdio-discipline note.

No `go.mod`/`go.sum` changes: the protocol uses only the standard library.
