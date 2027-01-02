# khonsu mcp

`khonsu mcp` runs a read-only [Model Context Protocol](https://modelcontextprotocol.io)
(MCP) server that speaks JSON-RPC 2.0 over standard input and output. It lets an
MCP client (an AI assistant, for example) query the satellite catalog and reuse
Khonsu's existing propagation and report code — the server reimplements none of
the orbital math.

```sh
khonsu mcp
```

## Install in one step

Most MCP clients configure stdio servers with a command and arguments. Print a
paste-ready config for the binary you are running, paste it into your client's
MCP config, and restart the client:

```sh
khonsu mcp --print-config
```

```json
{
  "mcpServers": {
    "khonsu": {
      "command": "/usr/local/bin/khonsu",
      "args": [
        "mcp"
      ]
    }
  }
}
```

The `command` path is what `os.Executable` reports for the khonsu binary you
ran the command with: on macOS an invoked symlink is kept (so Homebrew links
stay valid across upgrades), on Linux it is the kernel-resolved path. Install
khonsu first (a release binary or `go install`) and run `--print-config` from
that same binary. For example,
Claude Desktop reads `claude_desktop_config.json`; other clients take the same
`mcpServers` shape in their own config file.

The command never exits until standard input closes (or it is interrupted). It
uses only the Go standard library for the protocol itself; the tools reuse the
existing `internal/catalog`, `internal/orbit` and `internal/output` packages.

## Stdio discipline

Standard output carries **only** MCP protocol messages (newline-delimited
JSON-RPC 2.0), one message per line. Every diagnostic — including nothing, in
normal operation — goes to standard error. This keeps the stream safe for an
MCP client that parses stdout as JSON.

```
stdout  -> JSON-RPC messages only
stderr  -> diagnostics (normal runs are silent here)
```

## Protocol

- Protocol version: `2024-11-05`
- Transport: newline-delimited JSON-RPC 2.0 over stdio
- Server identity: `serverInfo.name` is `khonsu`, `serverInfo.version` is the
  binary's reported version (`khonsu --version`)

Supported methods:

| Method                     | Type         | Description                                    |
| -------------------------- | ------------ | ---------------------------------------------- |
| `initialize`               | request      | Handshake; returns protocolVersion, capabilities.tools and serverInfo |
| `notifications/initialized`| notification | Acknowledged silently; no response             |
| `tools/list`               | request      | Lists the tools and their JSON-Schema parameters |
| `tools/call`               | request      | Invokes one read-only tool                     |
| `ping`                     | request      | Liveness check; returns an empty result        |

Protocol errors are JSON-RPC error responses: unparsable input returns
`-32700` (Parse error) and structurally invalid requests (wrong version,
missing method, invalid id, batch arrays) return `-32600` (Invalid Request),
both with `id: null` when no request id can be determined. Unknown methods
return `-32601` (`Method not found`); malformed parameters return `-32602`
(`Invalid params`). A tool that fails at runtime (for example a NORAD ID
CelesTrak does not have) returns a successful `tools/call` result whose
content carries the underlying message with `isError: true`, per the MCP
contract, so the client can inspect the failure and recover.

## Tools

Every tool returns its result in the versioned v1 JSON envelope (the same
shape the CLI's `--format=json` emits), carried as the `text` of a single MCP
content item:

```json
{
  "content": [ { "type": "text", "text": "<v1 envelope as a JSON string>" } ],
  "isError": false
}
```

The envelope has `schema_version`, `kind`, `data`, `provenance` and `warnings`.

### search_satellites

Search the CelesTrak catalog for satellites whose name or NORAD ID matches a
keyword, case-insensitively.

| Parameter | Type   | Required | Description                              |
| --------- | ------ | -------- | ---------------------------------------- |
| `query`   | string | yes      | Keyword matched against names and IDs    |

Returns `kind: "search"` with `data` as an array of `{name, catalog_id}`.

### get_passes

Estimate passes of one satellite above an observer's horizon.

| Parameter | Type   | Required | Description                                      |
| --------- | ------ | -------- | ------------------------------------------------ |
| `norad_id`| string | yes      | NORAD catalog ID                                 |
| `lat`     | number | yes      | Observer latitude in degrees, −90 to 90          |
| `lon`     | number | yes      | Observer longitude in degrees, −180 to 180       |
| `alt`     | number | no       | Observer altitude in km above the ellipsoid (default 0) |
| `hours`   | number | no       | Forecast window in hours, > 0 and ≤ 720 (default 24) |

Returns `kind: "passes"` — the `output.PassPlanV1` record.

### get_satellite_report

Generate a report for one satellite: orbital parameters, current position, and
the plain-language explanation of why its orbit is shaped the way it is.

| Parameter | Type   | Required | Description        |
| --------- | ------ | -------- | ------------------ |
| `norad_id`| string | yes      | NORAD catalog ID   |

Returns `kind: "report"` — the `output.ReportV1` record, including the
`explanation` block.

### get_tonight

List naked-eye viewing windows for the ISS (NORAD 25544) in the next dark
period at an observer's location.

| Parameter | Type   | Required | Description                                      |
| --------- | ------ | -------- | ------------------------------------------------ |
| `lat`     | number | yes      | Observer latitude in degrees, −90 to 90          |
| `lon`     | number | yes      | Observer longitude in degrees, −180 to 180       |
| `alt`     | number | no       | Observer altitude in km above the ellipsoid (default 0) |

Returns `kind: "tonight"` — the `output.TonightV1` record.

## Example session

A complete client session, exactly as bytes cross stdio. The notification is
not answered; every request gets one response line.

Request (stdin):

```
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"demo","version":"0"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_satellite_report","arguments":{"norad_id":"25544"}}}
{"jsonrpc":"2.0","id":4,"method":"ping"}
```

Response (stdout):

```
{"jsonrpc":"2.0","id":1,"result":{"capabilities":{"tools":{}},"protocolVersion":"2024-11-05","serverInfo":{"name":"khonsu","version":"dev"}}}
{"jsonrpc":"2.0","id":2,"result":{"tools":[...]}}
{"jsonrpc":"2.0","id":3,"result":{"content":[{"text":"{\n  \"schema_version\": \"1.0\",\n  \"kind\": \"report\",\n  \"data\": { ... },\n  \"provenance\": { ... },\n  \"warnings\": []\n}","type":"text"}],"isError":false}}
{"jsonrpc":"2.0","id":4,"result":{}}
```

## Notes

- **Read-only.** All four tools only fetch and compute; nothing is written back
  to any provider or configuration file. Elements are cached on disk under the
  normal Khonsu cache directory, exactly as the CLI does.
- **No new dependencies.** The MCP protocol is implemented with `net/http`,
  `encoding/json` and `bufio` from the standard library; the tools call the
  existing catalog/orbit/output packages.
- Element freshness, cache behaviour and provenance match the CLI's
  `--format=json` output (`celestrak` source, `fresh`/`stale` cache status).
