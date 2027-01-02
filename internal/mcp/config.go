package mcp

import "encoding/json"

// clientConfig is the paste-ready MCP client configuration shape. Struct
// fields (not a map) keep the key order stable and match the documentation:
// command first, then args.
type clientConfig struct {
	MCPServers map[string]serverConfig `json:"mcpServers"`
}

type serverConfig struct {
	Command string   `json:"command"`
	Args    []string `json:"args"`
}

// ClientConfig returns a paste-ready MCP client configuration for the khonsu
// server, using executable as the command path. Most MCP clients accept a
// command and arguments for stdio servers, so installing Khonsu for an
// assistant is: run "khonsu mcp --print-config", paste the output into the
// client's MCP config, restart the client.
func ClientConfig(executable string) ([]byte, error) {
	cfg := clientConfig{
		MCPServers: map[string]serverConfig{
			"khonsu": {Command: executable, Args: []string{"mcp"}},
		},
	}
	return json.MarshalIndent(cfg, "", "  ")
}
