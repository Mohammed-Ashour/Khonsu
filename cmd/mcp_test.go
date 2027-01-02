package cmd

import (
	"context"
	"io"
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
