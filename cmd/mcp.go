package cmd

import (
	"context"
	"fmt"
	"os"

	"github.com/Mohammed-Ashour/khonsu/internal/mcp"
	"github.com/urfave/cli/v3"
)

func init() {
	RootCmd.Commands = append(RootCmd.Commands, newMCPCommand())
}

func newMCPCommand() *cli.Command {
	return &cli.Command{
		Name:  "mcp",
		Usage: "Serve the Model Context Protocol over stdio",
		Description: "Runs a read-only MCP server that speaks JSON-RPC 2.0 over stdio. " +
			"Only protocol messages are written to stdout; diagnostics go to stderr.",
		Action: runMCP,
		Flags: []cli.Flag{
			&cli.BoolFlag{Name: "print-config", Usage: "Print a paste-ready MCP client config and exit"},
		},
		// Stdout carries only JSON-RPC protocol messages: route usage
		// diagnostics to the error stream instead of the default help
		// printer, which writes to stdout.
		OnUsageError: func(ctx context.Context, c *cli.Command, err error, isSubcommand bool) error {
			// The returned error is printed by the CLI's exit handling, so
			// only the usage hint is written here to avoid duplicating it.
			w := c.ErrWriter
			if w == nil {
				w = os.Stderr
			}
			fmt.Fprintln(w, "usage: khonsu mcp [--print-config]   (serve MCP over stdio, or print a client config)")
			return err
		},
	}
}

// runMCP owns the stdio discipline: JSON-RPC protocol messages go to the
// command's writer, and every diagnostic goes to its error writer.
func runMCP(ctx context.Context, c *cli.Command) error {
	out := c.Writer
	if out == nil {
		out = os.Stdout
	}
	if c.Bool("print-config") {
		// Use the path as invoked, without resolving symlinks: for
		// package-manager layouts (Homebrew Cellar) the symlink is the
		// stable path that survives upgrades, while the resolved path
		// pins a version. On Linux os.Executable already reports the
		// kernel-resolved path.
		exe, err := os.Executable()
		if err != nil {
			return err
		}
		cfg, err := mcp.ClientConfig(exe)
		if err != nil {
			return err
		}
		fmt.Fprintln(out, string(cfg))
		return nil
	}
	in, errOut := c.Reader, c.ErrWriter
	if in == nil {
		in = os.Stdin
	}
	if errOut == nil {
		errOut = os.Stderr
	}
	return mcp.NewServer(RootCmd.Version).Serve(ctx, in, out, errOut)
}
