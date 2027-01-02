package cmd

import (
	"context"
	"fmt"
	"os"

	"github.com/Mohammed-Ashour/khonsu/internal/mcp"
	"github.com/urfave/cli/v3"
)

func init() {
	RootCmd.Commands = append(RootCmd.Commands, &cli.Command{
		Name:  "mcp",
		Usage: "Serve the Model Context Protocol over stdio",
		Description: "Runs a read-only MCP server that speaks JSON-RPC 2.0 over stdio. " +
			"Only protocol messages are written to stdout; diagnostics go to stderr.",
		Action: runMCP,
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
			fmt.Fprintln(w, "usage: khonsu mcp   (speaks JSON-RPC 2.0 over stdio; takes no flags)")
			return err
		},
	})
}

// runMCP owns the stdio discipline: JSON-RPC protocol messages go to the
// command's writer, and every diagnostic goes to its error writer.
func runMCP(ctx context.Context, c *cli.Command) error {
	in, out, errOut := c.Reader, c.Writer, c.ErrWriter
	if in == nil {
		in = os.Stdin
	}
	if out == nil {
		out = os.Stdout
	}
	if errOut == nil {
		errOut = os.Stderr
	}
	return mcp.NewServer(RootCmd.Version).Serve(ctx, in, out, errOut)
}
