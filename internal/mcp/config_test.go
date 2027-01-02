package mcp

import (
	"encoding/json"
	"testing"
)

func TestClientConfig(t *testing.T) {
	b, err := ClientConfig("/usr/local/bin/khonsu")
	if err != nil {
		t.Fatalf("ClientConfig: %v", err)
	}
	var cfg map[string]map[string]map[string]any
	if err := json.Unmarshal(b, &cfg); err != nil {
		t.Fatalf("config is not valid JSON: %v\n%s", err, b)
	}
	server, ok := cfg["mcpServers"]["khonsu"]
	if !ok {
		t.Fatalf("mcpServers.khonsu missing: %s", b)
	}
	if server["command"] != "/usr/local/bin/khonsu" {
		t.Fatalf("command = %v, want the executable path", server["command"])
	}
	args, ok := server["args"].([]any)
	if !ok || len(args) != 1 || args[0] != "mcp" {
		t.Fatalf("args = %v, want [mcp]", server["args"])
	}
}
