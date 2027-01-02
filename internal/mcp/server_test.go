package mcp

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func gpResponse(status int, body string) *http.Response {
	return &http.Response{
		StatusCode: status,
		Status:     fmt.Sprintf("%d %s", status, http.StatusText(status)),
		Header:     make(http.Header),
		Body:       io.NopCloser(strings.NewReader(body)),
	}
}

// issGPJSON is a valid GP OMM record for the ISS with an epoch shortly before
// the test clock.
func issGPJSON() string {
	return `{"OBJECT_NAME":"ISS (ZARYA)","NORAD_CAT_ID":"25544","EPOCH":"2025-01-02T03:04:05","MEAN_MOTION":15.5,"ECCENTRICITY":0.001,"INCLINATION":51.6,"RA_OF_ASC_NODE":247.4,"ARG_OF_PERICENTER":130.5,"MEAN_ANOMALY":325.0,"BSTAR":0.00001,"MEAN_MOTION_DOT":-0.00002,"MEAN_MOTION_DDOT":0}`
}

func newTestServer(t *testing.T) *Server {
	t.Helper()
	client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
		return gpResponse(http.StatusOK, issGPJSON()), nil
	})}
	store := catalog.NewStoreWithClient(t.TempDir(), time.Hour, client)
	return &Server{
		Version: "test",
		Store:   store,
		Now:     func() time.Time { return time.Date(2025, 1, 2, 5, 0, 0, 0, time.UTC) },
	}
}

func decodeResponse(t *testing.T, line string) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal([]byte(line), &m); err != nil {
		t.Fatalf("invalid JSON-RPC response %q: %v", line, err)
	}
	if m["jsonrpc"] != "2.0" {
		t.Fatalf("jsonrpc = %v, want 2.0", m["jsonrpc"])
	}
	return m
}

// TestServeStdioSession drives the server over pipes exactly as an MCP client
// would: initialize, the initialized notification, tools/list, one tools/call
// and ping, asserting each response and the tool envelope shape.
func TestServeStdioSession(t *testing.T) {
	s := newTestServer(t)
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()

	done := make(chan error, 1)
	go func() {
		err := s.Serve(context.Background(), inR, outW, io.Discard)
		outW.Close()
		done <- err
	}()

	go func() {
		for _, req := range []string{
			`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}`,
			`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
			`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
			`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_satellite_report","arguments":{"norad_id":"25544"}}}`,
			`{"jsonrpc":"2.0","id":4,"method":"ping"}`,
		} {
			fmt.Fprintln(inW, req)
		}
		inW.Close()
	}()

	scanner := bufio.NewScanner(outR)
	var ids []string
	var responses []map[string]any
	for scanner.Scan() {
		m := decodeResponse(t, scanner.Text())
		responses = append(responses, m)
		ids = append(ids, fmt.Sprintf("%v", m["id"]))
	}
	if err := scanner.Err(); err != nil {
		t.Fatalf("read responses: %v", err)
	}
	if err := <-done; err != nil {
		t.Fatalf("Serve: %v", err)
	}

	// The notification must not produce a response: exactly 4 answers.
	if len(responses) != 4 {
		t.Fatalf("got %d responses, want 4 (notification must be silent)", len(responses))
	}
	if got, want := strings.Join(ids, ","), "1,2,3,4"; got != want {
		t.Fatalf("response ids = %q, want %q", got, want)
	}

	// initialize result.
	initResult := responses[0]["result"].(map[string]any)
	if initResult["protocolVersion"] != ProtocolVersion {
		t.Fatalf("protocolVersion = %v, want %s", initResult["protocolVersion"], ProtocolVersion)
	}
	serverInfo := initResult["serverInfo"].(map[string]any)
	if serverInfo["name"] != ServerName || serverInfo["version"] != "test" {
		t.Fatalf("serverInfo = %v", serverInfo)
	}
	if caps, ok := initResult["capabilities"].(map[string]any); !ok || caps["tools"] == nil {
		t.Fatalf("capabilities.tools missing: %v", initResult["capabilities"])
	}

	// tools/list result lists the four tools with schemas.
	tools := responses[1]["result"].(map[string]any)["tools"].([]any)
	if len(tools) != 4 {
		t.Fatalf("tools/list returned %d tools, want 4", len(tools))
	}

	// tools/call result wraps the v1 report envelope in one text content item.
	callResult := responses[2]["result"].(map[string]any)
	if callResult["isError"] != false {
		t.Fatalf("tools/call isError = %v", callResult["isError"])
	}
	content := callResult["content"].([]any)
	if len(content) != 1 {
		t.Fatalf("content has %d items, want 1", len(content))
	}
	text := content[0].(map[string]any)["text"].(string)
	var envelope map[string]any
	if err := json.Unmarshal([]byte(text), &envelope); err != nil {
		t.Fatalf("tool text is not JSON: %v", err)
	}
	if envelope["schema_version"] != "1.0" || envelope["kind"] != "report" {
		t.Fatalf("envelope = %v", envelope)
	}
	data := envelope["data"].(map[string]any)
	if data["catalog_id"] != "25544" {
		t.Fatalf("report data.catalog_id = %v", data["catalog_id"])
	}

	// ping returns an empty result.
	if _, ok := responses[3]["result"]; !ok {
		t.Fatalf("ping result missing: %v", responses[3])
	}
}

func TestUnknownMethod(t *testing.T) {
	s := newTestServer(t)
	resp, write := s.Handle(context.Background(), []byte(`{"jsonrpc":"2.0","id":1,"method":"does/not/exist"}`))
	if !write {
		t.Fatal("request should produce a response")
	}
	m := decodeResponse(t, string(resp))
	errObj := m["error"].(map[string]any)
	if code, _ := errObj["code"].(float64); int(code) != codeMethodNotFound {
		t.Fatalf("error code = %v, want %d", errObj["code"], codeMethodNotFound)
	}
	if errObj["message"] != "Method not found" {
		t.Fatalf("error message = %v", errObj["message"])
	}
}

func TestInvalidParamsUnknownTool(t *testing.T) {
	s := newTestServer(t)
	resp, write := s.Handle(context.Background(), []byte(`{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"nope"}}`))
	if !write {
		t.Fatal("request should produce a response")
	}
	m := decodeResponse(t, string(resp))
	errObj := m["error"].(map[string]any)
	if code, _ := errObj["code"].(float64); int(code) != codeInvalidParams {
		t.Fatalf("error code = %v, want %d", errObj["code"], codeInvalidParams)
	}
}

func TestInvalidParamsMissingArgument(t *testing.T) {
	s := newTestServer(t)
	resp, _ := s.Handle(context.Background(), []byte(`{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"get_passes","arguments":{"norad_id":"25544"}}}`))
	m := decodeResponse(t, string(resp))
	errObj := m["error"].(map[string]any)
	if code, _ := errObj["code"].(float64); int(code) != codeInvalidParams {
		t.Fatalf("error code = %v, want %d", errObj["code"], codeInvalidParams)
	}
}

func TestSearchEnvelope(t *testing.T) {
	s := newTestServer(t)
	text, err := s.searchSatellites(context.Background(), map[string]any{"query": "iss"})
	if err != nil {
		t.Fatalf("searchSatellites: %v", err)
	}
	var envelope map[string]any
	if err := json.Unmarshal([]byte(text), &envelope); err != nil {
		t.Fatalf("search envelope not JSON: %v", err)
	}
	if envelope["kind"] != "search" {
		t.Fatalf("kind = %v", envelope["kind"])
	}
	data := envelope["data"].([]any)
	if len(data) != 1 || data[0].(map[string]any)["catalog_id"] != "25544" {
		t.Fatalf("search data = %v", data)
	}
}

func TestPassesEnvelope(t *testing.T) {
	s := newTestServer(t)
	text, err := s.getPasses(context.Background(), map[string]any{
		"norad_id": "25544", "lat": 30.0, "lon": 31.0, "hours": 6.0,
	})
	if err != nil {
		t.Fatalf("getPasses: %v", err)
	}
	var envelope map[string]any
	if err := json.Unmarshal([]byte(text), &envelope); err != nil {
		t.Fatalf("passes envelope not JSON: %v", err)
	}
	if envelope["kind"] != "passes" {
		t.Fatalf("kind = %v", envelope["kind"])
	}
}

func TestTonightEnvelope(t *testing.T) {
	s := newTestServer(t)
	text, err := s.getTonight(context.Background(), map[string]any{"lat": 30.0, "lon": 31.0})
	if err != nil {
		t.Fatalf("getTonight: %v", err)
	}
	var envelope map[string]any
	if err := json.Unmarshal([]byte(text), &envelope); err != nil {
		t.Fatalf("tonight envelope not JSON: %v", err)
	}
	if envelope["kind"] != "tonight" {
		t.Fatalf("kind = %v", envelope["kind"])
	}
}

func TestInitializeHandshake(t *testing.T) {
	s := newTestServer(t)
	resp, write := s.Handle(context.Background(), []byte(`{"jsonrpc":"2.0","id":9,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}`))
	if !write {
		t.Fatal("initialize must produce a response")
	}
	m := decodeResponse(t, string(resp))
	result := m["result"].(map[string]any)
	if result["protocolVersion"] != "2024-11-05" {
		t.Fatalf("protocolVersion = %v", result["protocolVersion"])
	}
}

func TestParseError(t *testing.T) {
	s := newTestServer(t)
	resp, write := s.Handle(context.Background(), []byte(`not valid json`))
	if !write {
		t.Fatal("parse error must produce a response")
	}
	m := decodeResponse(t, string(resp))
	if _, ok := m["result"]; ok {
		t.Fatalf("parse error must not carry a result member: %v", m)
	}
	errObj, ok := m["error"].(map[string]any)
	if !ok {
		t.Fatalf("parse error must carry an error member: %v", m)
	}
	if code, _ := errObj["code"].(float64); int(code) != codeParseError {
		t.Fatalf("error code = %v, want %d", errObj["code"], codeParseError)
	}
	if id, present := m["id"]; !present || id != nil {
		t.Fatalf("parse error id = %v (present=%v), want explicit null", id, present)
	}
}

func TestInvalidRequestShapes(t *testing.T) {
	s := newTestServer(t)
	cases := []struct {
		name  string
		input string
	}{
		{"wrong version", `{"jsonrpc":"1.0","id":1,"method":"ping"}`},
		{"missing method", `{"jsonrpc":"2.0","id":2}`},
		{"object id", `{"jsonrpc":"2.0","id":{},"method":"ping"}`},
		{"boolean id", `{"jsonrpc":"2.0","id":true,"method":"ping"}`},
		{"batch array", `[{"jsonrpc":"2.0","id":1,"method":"ping"}]`},
		{"scalar", `42`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			resp, write := s.Handle(context.Background(), []byte(tc.input))
			if !write {
				t.Fatal("invalid request must produce a response")
			}
			m := decodeResponse(t, string(resp))
			if _, ok := m["result"]; ok {
				t.Fatalf("invalid request must not carry a result member: %v", m)
			}
			errObj, ok := m["error"].(map[string]any)
			if !ok {
				t.Fatalf("invalid request must carry an error member: %v", m)
			}
			if code, _ := errObj["code"].(float64); int(code) != codeInvalidRequest {
				t.Fatalf("error code = %v, want %d", errObj["code"], codeInvalidRequest)
			}
		})
	}
}

func TestInvalidIDIsNeverEchoed(t *testing.T) {
	s := newTestServer(t)
	cases := []struct {
		name  string
		input string
	}{
		{"invalid id with missing method", `{"jsonrpc":"2.0","id":{}}`},
		{"invalid id with wrong version", `{"jsonrpc":"1.0","id":true,"method":"ping"}`},
		{"invalid id with otherwise valid request", `{"jsonrpc":"2.0","id":[],"method":"ping"}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			resp, write := s.Handle(context.Background(), []byte(tc.input))
			if !write {
				t.Fatal("invalid request must produce a response")
			}
			m := decodeResponse(t, string(resp))
			if id, present := m["id"]; !present || id != nil {
				t.Fatalf("response id = %v (present=%v), want explicit null for an invalid request id", id, present)
			}
			errObj, ok := m["error"].(map[string]any)
			if !ok {
				t.Fatalf("must carry an error member: %v", m)
			}
			if code, _ := errObj["code"].(float64); int(code) != codeInvalidRequest {
				t.Fatalf("error code = %v, want %d", errObj["code"], codeInvalidRequest)
			}
		})
	}
	// A valid id is still echoed when another part of the request is invalid.
	resp, _ := s.Handle(context.Background(), []byte(`{"jsonrpc":"1.0","id":7,"method":"ping"}`))
	m := decodeResponse(t, string(resp))
	if id, _ := m["id"].(float64); int(id) != 7 {
		t.Fatalf("valid id must be echoed on a wrong-version request, got %v", m["id"])
	}
}

func TestInvalidParamsWrongType(t *testing.T) {
	s := newTestServer(t)
	cases := []struct {
		name    string
		params  string
		wantMsg string
	}{
		{"hours as string", `{"name":"get_passes","arguments":{"norad_id":"25544","lat":30.0,"lon":31.0,"hours":"720"}}`, "hours must be a number"},
		{"lat as string", `{"name":"get_passes","arguments":{"norad_id":"25544","lat":"abc","lon":31.0}}`, "lat must be a number"},
		{"alt as bool", `{"name":"get_tonight","arguments":{"lat":30.0,"lon":31.0,"alt":false}}`, "alt must be a number"},
		{"malformed norad_id", `{"name":"get_satellite_report","arguments":{"norad_id":"abc"}}`, "norad_id"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			resp, write := s.Handle(context.Background(), []byte(`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":`+tc.params+`}`))
			if !write {
				t.Fatal("invalid params must produce a response")
			}
			m := decodeResponse(t, string(resp))
			errObj, ok := m["error"].(map[string]any)
			if !ok {
				t.Fatalf("wrong-typed params must produce a JSON-RPC error, got: %v", m)
			}
			if code, _ := errObj["code"].(float64); int(code) != codeInvalidParams {
				t.Fatalf("error code = %v, want %d", errObj["code"], codeInvalidParams)
			}
			if msg, _ := errObj["message"].(string); !strings.Contains(msg, tc.wantMsg) {
				t.Fatalf("error message = %q, want it to contain %q", msg, tc.wantMsg)
			}
		})
	}
}

// newFailingTestServer returns a server whose every upstream fetch fails, to
// exercise the tool-runtime-failure path.
func newFailingTestServer(t *testing.T) *Server {
	t.Helper()
	client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
		return gpResponse(http.StatusNotFound, "not found"), nil
	})}
	store := catalog.NewStoreWithClient(t.TempDir(), time.Hour, client)
	return &Server{
		Version: "test",
		Store:   store,
		Now:     func() time.Time { return time.Date(2025, 1, 2, 5, 0, 0, 0, time.UTC) },
	}
}

func TestToolRuntimeFailureIsErrorResult(t *testing.T) {
	s := newFailingTestServer(t)
	resp, write := s.Handle(context.Background(), []byte(`{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"get_satellite_report","arguments":{"norad_id":"25544"}}}`))
	if !write {
		t.Fatal("tool failure must produce a response")
	}
	m := decodeResponse(t, string(resp))
	if _, ok := m["error"]; ok {
		t.Fatalf("tool runtime failure must not be a JSON-RPC error (MCP contract): %v", m)
	}
	result, ok := m["result"].(map[string]any)
	if !ok {
		t.Fatalf("tool runtime failure must carry a result member: %v", m)
	}
	if result["isError"] != true {
		t.Fatalf("isError = %v, want true", result["isError"])
	}
	content, ok := result["content"].([]any)
	if !ok || len(content) == 0 {
		t.Fatalf("content missing: %v", result)
	}
	first, ok := content[0].(map[string]any)
	if !ok || first["type"] != "text" || first["text"] == "" {
		t.Fatalf("content[0] = %v, want a non-empty text entry", content[0])
	}
}
