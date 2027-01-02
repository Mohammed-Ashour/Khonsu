// Package mcp implements a minimal Model Context Protocol (MCP) server for
// Khonsu, speaking JSON-RPC 2.0 over stdio. It exposes read-only tools that
// wrap the existing catalog, orbit and output packages, so no propagation is
// reimplemented here.
//
// Stdio discipline: only JSON-RPC protocol messages are written to the output
// stream. Diagnostics go to the error stream passed to Serve.
package mcp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
)

// ProtocolVersion is the MCP protocol revision this server speaks.
const ProtocolVersion = "2024-11-05"

// ServerName and ServerVersion identify the server in the initialize handshake.
const ServerName = "khonsu"

// Server serves MCP over a byte stream. Version is the application version
// reported in serverInfo; Store is the catalog used by the tools.
type Server struct {
	Version string
	Store   *catalog.Store
	// Now returns the evaluation time used by the time-based tools. It is a
	// field so tests can pin a deterministic instant.
	Now func() time.Time
}

// NewServer returns a server backed by a fresh catalog store with the default
// cache directory and a 12-hour freshness window.
func NewServer(version string) *Server {
	return &Server{Version: version, Store: catalog.NewStore("", 12*time.Hour), Now: time.Now}
}

// JSON-RPC 2.0 error codes.
const (
	codeParseError     = -32700
	codeInvalidRequest = -32600
	codeMethodNotFound = -32601
	codeInvalidParams  = -32602
	codeInternalError  = -32603
)

// rpcRequest is one incoming JSON-RPC message. ID is kept raw so the response
// can echo whatever the client chose (string, number, or null).
type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

// Error lets *rpcError flow through ordinary error returns from tool handlers.
func (e *rpcError) Error() string { return e.Message }

func (s *Server) store() *catalog.Store {
	if s.Store != nil {
		return s.Store
	}
	return catalog.NewStore("", 12*time.Hour)
}

func (s *Server) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// Serve reads newline-delimited JSON-RPC requests from in and writes one
// response per request to out. Notifications get no response. Diagnostics are
// written to errOut only.
func (s *Server) Serve(ctx context.Context, in io.Reader, out, errOut io.Writer) error {
	scanner := bufio.NewScanner(in)
	scanner.Buffer(make([]byte, 0, 64*1024), 4<<20)
	for scanner.Scan() {
		if err := ctx.Err(); err != nil {
			return err
		}
		response, write := s.Handle(ctx, scanner.Bytes())
		if !write {
			continue
		}
		if _, err := fmt.Fprintln(out, string(response)); err != nil {
			return err
		}
	}
	if err := scanner.Err(); err != nil {
		return err
	}
	return nil
}

// Handle processes one raw JSON-RPC message and returns the marshaled response
// bytes. write is false for notifications, which must not be answered. This is
// the in-process entry point used by tests.
func (s *Server) Handle(ctx context.Context, raw []byte) (response []byte, write bool) {
	line := bytes.TrimSpace(raw)
	if len(line) == 0 {
		return nil, false
	}
	var req rpcRequest
	if err := json.Unmarshal(line, &req); err != nil {
		// Valid JSON of the wrong shape (a batch array, a scalar, wrongly
		// typed fields) is an invalid request; unparsable bytes are a parse
		// error. Both carry id:null because no request id can be determined.
		var shape any
		if json.Unmarshal(line, &shape) == nil {
			return errorResponse(nil, &rpcError{Code: codeInvalidRequest, Message: "Invalid Request"}), true
		}
		return errorResponse(nil, &rpcError{Code: codeParseError, Message: "Parse error"}), true
	}
	// An invalid id (object, array, boolean) cannot be echoed back, so every
	// error response below carries null instead; a valid id is echoed even
	// when another part of the request is invalid.
	id := req.ID
	if !validID(id) {
		id = nil
	}
	if req.JSONRPC != "2.0" {
		return errorResponse(id, &rpcError{Code: codeInvalidRequest, Message: "Invalid Request"}), true
	}
	if req.Method == "" {
		return errorResponse(id, &rpcError{Code: codeInvalidRequest, Message: "Invalid Request"}), true
	}
	if !validID(req.ID) {
		return errorResponse(nil, &rpcError{Code: codeInvalidRequest, Message: "Invalid Request"}), true
	}
	// A missing id marks a notification; requests carry an id member.
	if req.ID == nil {
		return nil, false
	}
	result, rpcErr := s.dispatch(ctx, req.Method, req.Params)
	if rpcErr != nil {
		return errorResponse(req.ID, rpcErr), true
	}
	return mustResponse(req.ID, result), true
}

// validID reports whether a raw JSON-RPC id is absent (notification), null,
// a string, or a number. Objects, arrays and booleans are invalid.
func validID(id json.RawMessage) bool {
	if id == nil {
		return true
	}
	var v any
	if err := json.Unmarshal(id, &v); err != nil {
		return false
	}
	switch v.(type) {
	case nil, string, float64:
		return true
	}
	return false
}

// dispatch routes a method to its handler, returning either a result value or
// an *rpcError.
func (s *Server) dispatch(ctx context.Context, method string, params json.RawMessage) (any, *rpcError) {
	switch method {
	case "initialize":
		return s.initialize(), nil
	case "tools/list":
		return map[string]any{"tools": s.tools()}, nil
	case "tools/call":
		return s.callTool(ctx, params)
	case "ping":
		return map[string]any{}, nil
	default:
		return nil, &rpcError{Code: codeMethodNotFound, Message: "Method not found"}
	}
}

func (s *Server) initialize() map[string]any {
	version := s.Version
	if version == "" {
		version = "dev"
	}
	return map[string]any{
		"protocolVersion": ProtocolVersion,
		"capabilities":    map[string]any{"tools": map[string]any{}},
		"serverInfo":      map[string]any{"name": ServerName, "version": version},
	}
}

func mustResponse(id json.RawMessage, value any) []byte {
	if value == nil {
		value = map[string]any{}
	}
	b, err := json.Marshal(rpcResponse{JSONRPC: "2.0", ID: id, Result: value})
	if err != nil {
		b, _ = json.Marshal(rpcResponse{JSONRPC: "2.0", ID: id, Error: &rpcError{Code: codeInternalError, Message: "Internal error"}})
	}
	return b
}

func errorResponse(id json.RawMessage, e *rpcError) []byte {
	b, _ := json.Marshal(rpcResponse{JSONRPC: "2.0", ID: id, Error: e})
	return b
}
