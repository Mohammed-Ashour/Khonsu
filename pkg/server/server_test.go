package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
	"github.com/Mohammed-Ashour/khonsu/internal/elements"
	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
	"github.com/Mohammed-Ashour/khonsu/internal/output"
)

func TestVersionedPositionAndInvalidIDWithoutNetwork(t *testing.T) {
	cache := t.TempDir()
	if err := os.MkdirAll(filepath.Join(cache, "norad"), 0755); err != nil {
		t.Fatal(err)
	}
	payload, err := os.ReadFile("../../examples/tui-demo/iss.tle")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cache, "norad", "25544.tle"), payload, 0644); err != nil {
		t.Fatal(err)
	}
	handler := newHandler(catalog.NewStore(cache, 0))
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest("GET", "/api/v1/position?norad_id=25544&time=2026-10-24T05:01:11Z", nil))
	if recorder.Code != http.StatusOK {
		t.Fatal(recorder.Code, recorder.Body.String())
	}
	var result struct {
		SchemaVersion string                `json:"schema_version"`
		Kind          string                `json:"kind"`
		Data          output.PositionRecord `json:"data"`
		Provenance    output.Provenance     `json:"provenance"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	records, err := catalog.ParseTLE(payload)
	if err != nil {
		t.Fatal(err)
	}
	instant := time.Date(2026, 10, 24, 5, 1, 11, 0, time.UTC)
	element, err := elements.FromTLE(records[0])
	if err != nil {
		t.Fatal(err)
	}
	prop, err := orbit.New(element)
	if err != nil {
		t.Fatal(err)
	}
	state, err := prop.At(instant)
	if err != nil {
		t.Fatal(err)
	}
	want := output.PositionV1("25544", state)
	if result.Data != want || result.SchemaVersion != "1.0" || result.Kind != "position" || result.Provenance.CacheStatus != "fresh" {
		t.Fatalf("unexpected response: %+v", result)
	}
	r := httptest.NewRecorder()
	handler.ServeHTTP(r, httptest.NewRequest("GET", "/api/v1/position?norad_id=..%2Fescape", nil))
	if r.Code != http.StatusBadRequest {
		t.Fatalf("invalid ID returned %d", r.Code)
	}
}

func TestPositionV1RejectsOutOfRangeTimeLikeReport(t *testing.T) {
	cache := t.TempDir()
	if err := os.MkdirAll(filepath.Join(cache, "norad"), 0755); err != nil {
		t.Fatal(err)
	}
	payload, err := os.ReadFile("../../examples/tui-demo/iss.tle")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cache, "norad", "25544.tle"), payload, 0644); err != nil {
		t.Fatal(err)
	}
	handler := newHandler(catalog.NewStore(cache, 0))
	bodies := map[string]string{}
	for _, route := range []string{"/api/v1/position", "/api/v1/report"} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest("GET", route+"?norad_id=25544&time=2500-01-01T00:00:00Z", nil))
		if recorder.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400; body = %s", route, recorder.Code, recorder.Body.String())
		}
		if !strings.Contains(recorder.Body.String(), "five years") {
			t.Errorf("%s: body = %s, want the epoch-range rejection", route, recorder.Body.String())
		}
		bodies[route] = recorder.Body.String()
	}
	if bodies["/api/v1/position"] != bodies["/api/v1/report"] {
		t.Errorf("position and report reject differently:\nposition: %s\nreport: %s", bodies["/api/v1/position"], bodies["/api/v1/report"])
	}
}

func TestGPJSONHTTPPreservesNineDigitID(t *testing.T) {
	cache := t.TempDir()
	dir := filepath.Join(cache, "elements", "norad")
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile("../../internal/elements/testdata/799500001.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "799500001.json"), b, 0644); err != nil {
		t.Fatal(err)
	}
	h := newHandler(catalog.NewStore(cache, 0))
	r := httptest.NewRecorder()
	h.ServeHTTP(r, httptest.NewRequest("GET", "/api/v1/position?norad_id=799500001&time=2026-10-24T05:01:11Z", nil))
	if r.Code != 200 || !json.Valid(r.Body.Bytes()) || !strings.Contains(r.Body.String(), "799500001") || !strings.Contains(r.Body.String(), "gp-json") {
		t.Fatalf("%d %s", r.Code, r.Body.String())
	}
}

func TestAPIServerRefusesWritesAndCrossSiteCallsAndServesNoFilesByDefault(t *testing.T) {
	handler := apiHandler()
	for _, tc := range []struct {
		method, path, site string
		want               int
	}{
		{http.MethodPost, "/api/v1/position", "", http.StatusMethodNotAllowed},
		{http.MethodGet, "/api/v1/position?norad_id=x", "cross-site", http.StatusForbidden},
		{http.MethodGet, "/", "", http.StatusNotFound},
	} {
		request := httptest.NewRequest(tc.method, tc.path, nil)
		if tc.site != "" {
			request.Header.Set("Sec-Fetch-Site", tc.site)
		}
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		if recorder.Code != tc.want {
			t.Errorf("%s %s (%s) = %d, want %d", tc.method, tc.path, tc.site, recorder.Code, tc.want)
		}
	}
}
