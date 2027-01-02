package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"path/filepath"
	"strings"
	"testing"

	"github.com/urfave/cli/v3"
)

func TestMCPCommandRegistered(t *testing.T) {
	for _, c := range RootCmd.Commands {
		if c.Name == "mcp" {
			return
		}
	}
	t.Fatal("mcp command is not registered")
}

func TestMCPCommandHasPrintConfigFlag(t *testing.T) {
	for _, c := range RootCmd.Commands {
		if c.Name != "mcp" {
			continue
		}
		for _, f := range c.Flags {
			for _, name := range f.Names() {
				if name == "print-config" {
					return
				}
			}
		}
		t.Fatal("mcp command has no print-config flag")
	}
	t.Fatal("mcp command is not registered")
}

func TestMCPCommandServesPing(t *testing.T) {
	in := strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"ping"}` + "\n")
	var out strings.Builder
	c := &cli.Command{Reader: in, Writer: &out, ErrWriter: io.Discard}
	if err := runMCP(context.Background(), c); err != nil {
		t.Fatalf("runMCP: %v", err)
	}
	got := strings.TrimSpace(out.String())
	want := `{"jsonrpc":"2.0","id":1,"result":{}}`
	if got != want {
		t.Fatalf("ping response = %q, want %q", got, want)
	}
}

// TestMCPPrintConfigEndToEnd runs the real flag-parsing path: --print-config
// must print the client config and return without starting the server (if it
// started Serve, Run would block reading stdin and this test would hang).
func TestMCPPrintConfigEndToEnd(t *testing.T) {
	var stdout, stderr bytes.Buffer
	command := newMCPCommand()
	command.Writer, command.ErrWriter = &stdout, &stderr
	command.ExitErrHandler = func(context.Context, *cli.Command, error) {}
	if err := command.Run(context.Background(), []string{"mcp", "--print-config"}); err != nil {
		t.Fatalf("run --print-config: %v (stderr: %s)", err, stderr.String())
	}
	var cfg map[string]map[string]map[string]any
	if err := json.Unmarshal(stdout.Bytes(), &cfg); err != nil {
		t.Fatalf("output is not the client config JSON: %v\n%s", err, stdout.String())
	}
	server := cfg["mcpServers"]["khonsu"]
	commandPath, _ := server["command"].(string)
	if commandPath == "" || !filepath.IsAbs(commandPath) {
		t.Fatalf("command = %q, want an absolute path", commandPath)
	}
	args, _ := server["args"].([]any)
	if len(args) != 1 || args[0] != "mcp" {
		t.Fatalf("args = %v, want [mcp]", server["args"])
	}
	if stderr.Len() != 0 {
		t.Fatalf("stderr not empty: %s", stderr.String())
	}
}
