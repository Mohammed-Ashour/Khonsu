package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/Mohammed-Ashour/khonsu/internal/sources/gibs"
	"github.com/Mohammed-Ashour/khonsu/internal/sources/goes"
	"io/fs"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
	"github.com/Mohammed-Ashour/khonsu/internal/sources"
	"github.com/Mohammed-Ashour/khonsu/internal/sources/earthsearch"
)

func appHandler(t *testing.T) http.Handler {
	t.Helper()
	records, err := catalog.ReadElements("../../examples/tui-demo/iss.tle")
	if err != nil {
		t.Fatal(err)
	}
	ui := fstest.MapFS{"index.html": {Data: []byte("<html>app</html>")}}
	return newAppHandler(fileSource{records}, nil, ui)
}

func request(t *testing.T, handler http.Handler, path string) (int, map[string]any) {
	t.Helper()
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
	var body map[string]any
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("%s: %v: %q", path, err, recorder.Body.String())
	}
	return recorder.Code, body
}

const greenwich = "&lat=51.48&lon=0"

func TestPassesEndpointMatchesCLIRecord(t *testing.T) {
	status, body := request(t, appHandler(t), "/api/v1/passes?norad_id=25544&start=2026-10-24T05:01:11Z&duration=24h&step=1m"+greenwich)
	if status != http.StatusOK || body["kind"] != "passes" {
		t.Fatalf("%d %v", status, body)
	}
	data := body["data"].(map[string]any)
	passes := data["passes"].([]any)
	if len(passes) != 6 {
		t.Fatalf("got %d passes", len(passes))
	}
	first := passes[0].(map[string]any)
	if first["start"] != "2026-10-24T05:19:16Z" || first["maximum_at"] != "2026-10-24T05:24:46Z" {
		t.Fatalf("first pass = %v", first)
	}
	if provenance := body["provenance"].(map[string]any); provenance["source"] != "file" || provenance["cache_status"] != "none" || provenance["fetched_at"] != nil {
		t.Fatalf("provenance = %v", provenance)
	}
}

func TestPassesMinElevationMasksAndEstimatesBrightness(t *testing.T) {
	status, body := request(t, appHandler(t), "/api/v1/passes?norad_id=25544&start=2026-10-24T05:01:11Z&duration=24h&step=1m&min_elevation=20"+greenwich)
	if status != http.StatusOK {
		t.Fatalf("%d %v", status, body)
	}
	data := body["data"].(map[string]any)
	if data["minimum_elevation_deg"] != 20.0 {
		t.Fatalf("minimum_elevation_deg = %v", data["minimum_elevation_deg"])
	}
	passes := data["passes"].([]any)
	// Of the six passes above the horizon, four climb above 20°.
	if len(passes) != 4 {
		t.Fatalf("got %d passes above 20°", len(passes))
	}
	first := passes[0].(map[string]any)
	// The rise moves from the horizon crossing at 05:19:16 to the 20° crossing.
	if start := first["start"].(string); start <= "2026-10-24T05:19:16Z" || start >= "2026-10-24T05:24:46Z" {
		t.Fatalf("first pass starts at %s", start)
	}
	brightness, ok := first["brightness"].(map[string]any)
	if !ok || brightness["basis"] != "estimate" || brightness["label"] != "very bright" || brightness["standard_magnitude"] != -1.8 {
		t.Fatalf("brightness = %v", first["brightness"])
	}
	// The default keeps the horizon, as before.
	_, body = request(t, appHandler(t), "/api/v1/passes?norad_id=25544&start=2026-10-24T05:01:11Z&duration=24h&step=1m"+greenwich)
	if got := body["data"].(map[string]any)["minimum_elevation_deg"]; got != 0.0 {
		t.Fatalf("default minimum_elevation_deg = %v", got)
	}
}

func TestEndpointsRejectBadInput(t *testing.T) {
	handler := appHandler(t)
	for _, path := range []string{
		"/api/v1/passes?norad_id=abc" + greenwich,
		"/api/v1/passes?norad_id=25544",
		"/api/v1/passes?norad_id=25544&lat=91&lon=0",
		"/api/v1/passes?norad_id=25544&lat=x&lon=0",
		"/api/v1/passes?norad_id=25544&start=yesterday" + greenwich,
		"/api/v1/passes?norad_id=25544&duration=720h" + greenwich,
		"/api/v1/passes?norad_id=25544&step=500ms" + greenwich,
		"/api/v1/passes?norad_id=25544&duration=168h&step=1s" + greenwich,
		"/api/v1/tonight?norad_id=25544&min_elevation=95" + greenwich,
		"/api/v1/passes?norad_id=25544&min_elevation=90" + greenwich,
		"/api/v1/passes?norad_id=25544&min_elevation=-1" + greenwich,
		"/api/v1/passes?norad_id=25544&min_elevation=high" + greenwich,
		"/api/v1/tonight?norad_id=25544&max_sun_elevation=5" + greenwich,
		"/api/v1/track?norad_id=25544&duration=168h&step=1s",
		"/api/v1/track?norad_id=25544&lat=51",
		"/api/v1/look?norad_id=25544&start=2026-10-24T05:00:00Z&end=2026-10-24T04:00:00Z" + greenwich,
		"/api/v1/look?norad_id=25544&start=2026-10-24T05:00:00Z&end=2026-10-24T06:00:00Z&samples=1" + greenwich,
		"/api/v1/look?norad_id=25544&start=2026-10-24T05:00:00Z&end=2026-10-24T06:00:00Z&samples=5000" + greenwich,
		"/api/v1/search",
		"/api/v1/report?norad_id=25544&time=soon",
	} {
		status, body := request(t, handler, path)
		if status != http.StatusBadRequest || body["kind"] != "error" {
			t.Errorf("%s: %d %v", path, status, body)
		}
	}
}

func TestUnknownLocalSatelliteIsNotFound(t *testing.T) {
	if status, _ := request(t, appHandler(t), "/api/v1/report?norad_id=999"); status != http.StatusNotFound {
		t.Fatalf("status = %d", status)
	}
}

func TestTonightEndpoint(t *testing.T) {
	status, body := request(t, appHandler(t), "/api/v1/tonight?norad_id=25544&time=2026-10-24T12:00:00Z"+greenwich)
	if status != http.StatusOK || body["kind"] != "tonight" {
		t.Fatalf("%d %v", status, body)
	}
	data := body["data"].(map[string]any)
	if len(data["passes"].([]any)) != 1 || data["dark_start"] == nil {
		t.Fatalf("data = %v", data)
	}
	brightness, ok := data["passes"].([]any)[0].(map[string]any)["brightness"].(map[string]any)
	if !ok || brightness["source_url"] != "https://www.heavens-above.com/SatInfo.aspx?satid=25544" {
		t.Fatalf("tonight brightness = %v", brightness)
	}
	status, body = request(t, appHandler(t), "/api/v1/tonight?norad_id=25544&time=2026-06-21T00:00:00Z&lat=78&lon=15")
	if status != http.StatusOK || body["data"].(map[string]any)["dark_start"] != nil {
		t.Fatalf("midnight sun: %d %v", status, body)
	}
}

func TestTrackEndpointIncludesObserverOnlyWhenAsked(t *testing.T) {
	handler := appHandler(t)
	path := "/api/v1/track?norad_id=25544&start=2026-10-24T05:00:00Z&duration=1h&step=60s"
	status, body := request(t, handler, path)
	if status != http.StatusOK || body["kind"] != "track" {
		t.Fatalf("%d %v", status, body)
	}
	data := body["data"].(map[string]any)
	samples := data["samples"].([]any)
	if data["step_seconds"] != 60.0 {
		t.Fatalf("step_seconds = %v", data["step_seconds"])
	}
	if len(samples) != 61 || data["frame"] != "TEME" || data["period_minutes"].(float64) < 90 {
		t.Fatalf("samples=%d data frame=%v period=%v", len(samples), data["frame"], data["period_minutes"])
	}
	if _, present := samples[0].(map[string]any)["elevation_deg"]; present {
		t.Fatal("elevation present without an observer")
	}
	if data["sun_km"].(map[string]any)["x"] == 0.0 {
		t.Fatal("missing Sun vector")
	}
	_, body = request(t, handler, path+greenwich)
	sample := body["data"].(map[string]any)["samples"].([]any)[0].(map[string]any)
	if _, present := sample["elevation_deg"]; !present {
		t.Fatalf("sample = %v", sample)
	}
}

func TestLookEndpointSpansWindow(t *testing.T) {
	status, body := request(t, appHandler(t), "/api/v1/look?norad_id=25544&start=2026-10-24T05:19:16Z&end=2026-10-24T05:30:17Z&samples=8"+greenwich)
	if status != http.StatusOK {
		t.Fatalf("%d %v", status, body)
	}
	points := body["data"].(map[string]any)["points"].([]any)
	if len(points) != 8 || points[0].(map[string]any)["at"] != "2026-10-24T05:19:16Z" || points[7].(map[string]any)["at"] != "2026-10-24T05:30:17Z" {
		t.Fatalf("points = %v", points)
	}
}

func TestSearchEndpointReportsCoverage(t *testing.T) {
	status, body := request(t, appHandler(t), "/api/v1/search?q=zarya")
	if status != http.StatusOK || len(body["satellites"].([]any)) != 1 || body["groups_total"].(float64) != 1 {
		t.Fatalf("%d %v", status, body)
	}
	_, body = request(t, appHandler(t), "/api/v1/search?q=nothing")
	if satellites := body["satellites"].([]any); len(satellites) != 0 {
		t.Fatalf("satellites = %v", satellites)
	}
}

func TestLocalSourceListsItsGroup(t *testing.T) {
	handler := appHandler(t)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/satellites?group=Local+file", nil))
	if recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), "25544") {
		t.Fatalf("%d %s", recorder.Code, recorder.Body.String())
	}
}

func TestAppServesUIWithSecurityHeaders(t *testing.T) {
	recorder := httptest.NewRecorder()
	appHandler(t).ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/", nil))
	if recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), "app") {
		t.Fatalf("%d %q", recorder.Code, recorder.Body.String())
	}
	if recorder.Header().Get("X-Content-Type-Options") != "nosniff" || !strings.Contains(recorder.Header().Get("Content-Security-Policy"), "default-src 'self'") {
		t.Fatalf("headers = %v", recorder.Header())
	}
}

func TestPassesStopWhenRequestIsCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	recorder := httptest.NewRecorder()
	appHandler(t).ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/passes?norad_id=25544"+greenwich, nil).WithContext(ctx))
	if recorder.Code == http.StatusOK {
		t.Fatalf("status = %d", recorder.Code)
	}
}

func TestServerRejectsOtherMethodsAndCrossSiteCalls(t *testing.T) {
	handler := appHandler(t)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/search?q=iss", nil))
	if recorder.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST status = %d", recorder.Code)
	}
	crossSite := httptest.NewRequest(http.MethodGet, "/api/v1/search?q=iss", nil)
	crossSite.Header.Set("Sec-Fetch-Site", "cross-site")
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, crossSite)
	if recorder.Code != http.StatusForbidden {
		t.Fatalf("cross-site status = %d", recorder.Code)
	}
	sameOrigin := httptest.NewRequest(http.MethodGet, "/api/v1/search?q=iss", nil)
	sameOrigin.Header.Set("Sec-Fetch-Site", "same-origin")
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, sameOrigin)
	if recorder.Code != http.StatusOK {
		t.Fatalf("same-origin status = %d", recorder.Code)
	}
}

type stubListener struct{ addr net.Addr }

func (l stubListener) Addr() net.Addr            { return l.addr }
func (l stubListener) Accept() (net.Conn, error) { return nil, errors.New("stub listener") }
func (l stubListener) Close() error              { return nil }

// hostGuard wraps handler with the Host allowlist of a listener bound to bindIP.
func hostGuard(handler http.Handler, bindIP string, extra ...string) http.Handler {
	return guardHosts(stubListener{&net.TCPAddr{IP: net.ParseIP(bindIP), Port: 8080}}, handler, extra)
}

func hostStatus(handler http.Handler, host string) int {
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	request.Host = host
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder.Code
}

func TestHostAllowlistBlocksRebindingOnWildcardListener(t *testing.T) {
	ok := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	// A wildcard bind has no address of its own, so only localhost names and
	// loopback IP literals pass; an attacker-controlled Host is rejected.
	handler := hostGuard(ok, "0.0.0.0")
	for host, want := range map[string]int{
		"127.0.0.1:8080":    http.StatusOK,
		"localhost:8080":    http.StatusOK,
		"LOCALHOST":         http.StatusOK,
		"[::1]:8080":        http.StatusOK,
		"evil.example":      http.StatusForbidden,
		"evil.example:8080": http.StatusForbidden,
		"192.168.1.5:8080":  http.StatusForbidden,
	} {
		if got := hostStatus(handler, host); got != want {
			t.Errorf("Host %q: status %d, want %d", host, got, want)
		}
	}
}

func TestHostAllowlistIncludesBindIPsAndOptInHosts(t *testing.T) {
	ok := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	// Bound to a Tailscale IP: direct IP access passes, the proxy hostname does not.
	handler := hostGuard(ok, "100.64.0.1")
	for host, want := range map[string]int{
		"100.64.0.1:8080":      http.StatusOK,
		"127.0.0.1:8080":       http.StatusOK,
		"mo.tail7d8dbe.ts.net": http.StatusForbidden,
		"evil.example":         http.StatusForbidden,
	} {
		if got := hostStatus(handler, host); got != want {
			t.Errorf("Host %q: status %d, want %d", host, got, want)
		}
	}
	// The reverse-proxy hostname is allowed explicitly, by option or by env.
	if got := hostStatus(hostGuard(ok, "100.64.0.1", "mo.tail7d8dbe.ts.net"), "mo.tail7d8dbe.ts.net"); got != http.StatusOK {
		t.Errorf("opt-in host: status %d, want %d", got, http.StatusOK)
	}
	t.Setenv(allowedHostsEnv, "mo.tail7d8dbe.ts.net, proxy.internal:8443")
	withEnv := hostGuard(ok, "100.64.0.1")
	for _, host := range []string{"mo.tail7d8dbe.ts.net", "proxy.internal:8443"} {
		if got := hostStatus(withEnv, host); got != http.StatusOK {
			t.Errorf("env host %q: status %d, want %d", host, got, http.StatusOK)
		}
	}
	if got := hostStatus(withEnv, "evil.example"); got != http.StatusForbidden {
		t.Errorf("env must not allow other hosts: status %d", got)
	}
}

func TestRetryableRejectionCarriesRetryAfter(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeFailure(recorder, retryLater{requestError: requestError{http.StatusTooManyRequests, errors.New("too many element loads are already pending")}, retryAfter: 30})
	if recorder.Code != http.StatusTooManyRequests || recorder.Header().Get("Retry-After") != "30" {
		t.Fatalf("status = %d, headers = %v", recorder.Code, recorder.Header())
	}
	// A plain requestError keeps its status and gains no Retry-After.
	recorder = httptest.NewRecorder()
	writeFailure(recorder, requestError{http.StatusBadGateway, errors.New("provider down")})
	if recorder.Code != http.StatusBadGateway || recorder.Header().Get("Retry-After") != "" {
		t.Fatalf("status = %d, headers = %v", recorder.Code, recorder.Header())
	}
}

func TestAppURLOpensLoopbackForWildcardBinds(t *testing.T) {
	for ip, want := range map[string]string{"0.0.0.0": "http://127.0.0.1:80", "::": "http://127.0.0.1:80", "127.0.0.1": "http://127.0.0.1:80", "::1": "http://[::1]:80"} {
		if got := appURL(&net.TCPAddr{IP: net.ParseIP(ip), Port: 80}); got != want {
			t.Errorf("%s: %s, want %s", ip, got, want)
		}
	}
}

func TestFarFutureTimesAreRejected(t *testing.T) {
	handler := appHandler(t)
	for _, path := range []string{
		"/api/v1/report?norad_id=25544&time=9000-01-01T00:00:00Z",
		"/api/v1/passes?norad_id=25544&start=9000-01-01T00:00:00Z" + greenwich,
		"/api/v1/tonight?norad_id=25544&time=9000-01-01T00:00:00Z" + greenwich,
		"/api/v1/track?norad_id=25544&start=9999-12-31T23:59:00Z&duration=168h",
		"/api/v1/look?norad_id=25544&start=9000-01-01T00:00:00Z&end=9000-01-01T01:00:00Z" + greenwich,
	} {
		if status, body := request(t, handler, path); status != http.StatusBadRequest || !strings.Contains(body["error"].(map[string]any)["message"].(string), "five years") {
			t.Errorf("%s: %d %v", path, status, body)
		}
	}
}

func TestOtherInputLimits(t *testing.T) {
	handler := appHandler(t)
	if status, _ := request(t, handler, "/api/v1/passes?norad_id=25544&alt=1e308"+greenwich); status != http.StatusBadRequest {
		t.Errorf("huge altitude: %d", status)
	}
	if status, _ := request(t, handler, "/api/v1/search?q=%20"); status != http.StatusBadRequest {
		t.Errorf("blank search: %d", status)
	}
	if status, _ := request(t, handler, "/api/v1/position?norad_id=999"); status != http.StatusNotFound {
		t.Errorf("unknown local position: %d", status)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/satellites?group=local+FILE", nil))
	if recorder.Code != http.StatusOK {
		t.Errorf("local group case: %d", recorder.Code)
	}
}

func TestDistantEpochWarningOnPlanningRoutes(t *testing.T) {
	_, body := request(t, appHandler(t), "/api/v1/tonight?norad_id=25544&time=2026-11-24T12:00:00Z"+greenwich)
	warnings, _ := json.Marshal(body["warnings"])
	if !strings.Contains(string(warnings), "distant_epoch") {
		t.Fatalf("warnings = %s", warnings)
	}
}

func TestFilesystemErrorsHideServerPaths(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeFailure(recorder, fmt.Errorf("saving: %w", &fs.PathError{Op: "mkdir", Path: "/secret/cache", Err: fs.ErrPermission}))
	if strings.Contains(recorder.Body.String(), "/secret") {
		t.Fatalf("body = %s", recorder.Body.String())
	}
}

func TestRequestErrorsHidePathsAndKeepStatus(t *testing.T) {
	for name, cause := range map[string]error{
		"path": &fs.PathError{Op: "mkdir", Path: "/secret/path", Err: fs.ErrPermission},
		"link": &os.LinkError{Op: "rename", Old: "/secret/path", New: "/secret/other", Err: fs.ErrPermission},
	} {
		recorder := httptest.NewRecorder()
		writeFailure(recorder, requestError{http.StatusBadGateway, fmt.Errorf("could not get data: %w", cause)})
		if recorder.Code != http.StatusBadGateway || strings.Contains(recorder.Body.String(), "/secret/path") {
			t.Errorf("%s: status %d, body = %s", name, recorder.Code, recorder.Body.String())
		}
	}
}

func TestDeadlineMapsToGatewayTimeout(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeFailure(recorder, context.DeadlineExceeded)
	if recorder.Code != http.StatusGatewayTimeout {
		t.Fatalf("status = %d", recorder.Code)
	}
}

func TestDataRoutesListSourcesButStayOfflineForLocalFiles(t *testing.T) {
	handler := appHandler(t)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/sources", nil))
	if recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"live_data":false`) || !strings.Contains(recorder.Body.String(), `"space-weather"`) {
		t.Fatalf("sources: %d %s", recorder.Code, recorder.Body)
	}
	for _, path := range []string{"/api/v1/space-weather", "/api/v1/launches", "/api/v1/satellite-details?norad_id=25544", "/api/v1/transmitters?norad_id=25544"} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		if recorder.Code != http.StatusServiceUnavailable {
			t.Errorf("%s: status %d, want 503", path, recorder.Code)
		}
	}
}

func TestSourcesListSatellitesWithScenes(t *testing.T) {
	status, body := request(t, appHandler(t), "/api/v1/sources")
	if status != http.StatusOK {
		t.Fatalf("status = %d", status)
	}
	raw, _ := body["imaging_satellites"].([]any)
	var got []string
	for _, id := range raw {
		got = append(got, fmt.Sprint(id))
	}
	if want := earthsearch.ImagingIDs(); !slices.Equal(got, want) {
		t.Fatalf("imaging_satellites = %v, want %v", got, want)
	}
	if !slices.Contains(got, "40697") || !slices.IsSorted(got) {
		t.Fatalf("imaging_satellites = %v, want sorted IDs including 40697", got)
	}
}

func TestDataRoutesRejectBadInputBeforeReachingAProvider(t *testing.T) {
	records, err := catalog.ReadElements("../../examples/tui-demo/iss.tle")
	if err != nil {
		t.Fatal(err)
	}
	handler := newAppHandler(fileSource{records}, sources.NewHub(t.TempDir()), fstest.MapFS{"index.html": {Data: []byte("app")}})
	for _, path := range []string{"/api/v1/transmitters?norad_id=abc", "/api/v1/satellite-details?norad_id=", "/api/v1/cloud-cover?lat=95&lon=0", "/api/v1/cloud-cover?lat=NaN&lon=0", "/api/v1/imagery?layer=nope"} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		if recorder.Code != http.StatusBadRequest {
			t.Errorf("%s: status %d, want 400", path, recorder.Code)
		}
	}
}

func TestSatelliteDataDescribesKnownSatellitesWithoutLiveData(t *testing.T) {
	handler := newAppHandler(fileSource{nil}, nil, fstest.MapFS{"index.html": {Data: []byte("app")}})
	get := func(id string) (int, map[string]any) {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/satellite-data?norad_id="+id, nil))
		var body map[string]any
		_ = json.Unmarshal(recorder.Body.Bytes(), &body)
		return recorder.Code, body
	}
	code, body := get("0040697")
	profile, _ := body["profile"].(map[string]any)
	if code != http.StatusOK || body["described"] != true || profile["name"] != "Sentinel-2A" || len(profile["kinds"].([]any)) == 0 {
		t.Fatalf("Sentinel-2A = %d %v", code, body)
	}
	if code, body = get("99999"); code != http.StatusOK || body["described"] != false || body["profile"] != nil {
		t.Fatalf("undescribed = %d %v", code, body)
	}
	if code, _ = get("abc"); code != http.StatusBadRequest {
		t.Fatalf("invalid ID status = %d", code)
	}
}

func TestLessonsAreServedWithoutLiveData(t *testing.T) {
	handler := newAppHandler(fileSource{nil}, nil, fstest.MapFS{"index.html": {Data: []byte("app")}})
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/lessons", nil))
	var body struct {
		Lessons []struct {
			ID    string `json:"id"`
			Steps []struct {
				Text []struct {
					Sources []struct {
						URL string `json:"url"`
					} `json:"sources"`
				} `json:"text"`
			} `json:"steps"`
		} `json:"lessons"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil || recorder.Code != http.StatusOK || len(body.Lessons) == 0 {
		t.Fatalf("status %d, err %v, body %s", recorder.Code, err, recorder.Body.String())
	}
	if body.Lessons[0].ID != "what-is-an-orbit" || body.Lessons[0].Steps[0].Text[0].Sources[0].URL == "" {
		t.Fatalf("first lesson = %+v", body.Lessons[0])
	}
}

func TestImageryDateRules(t *testing.T) {
	now := time.Date(2026, 11, 14, 12, 0, 0, 0, time.UTC)
	daily := gibs.NightLights
	story := gibs.NightLights.AsStory()
	live := goes.EastInfrared
	for _, tc := range []struct {
		value string
		layer gibs.Layer
		dated bool
		fails bool
	}{
		{"", daily, false, false},
		{"2017-09-20", daily, true, false},
		{"2017-09-20", story, true, false},
		{"", story, false, true},
		{"2026-11-14", daily, false, true},
		{"1999-12-31", daily, false, true},
		{"20170920", daily, false, true},
		{"2017-09-20", live, false, true},
	} {
		_, dated, err := imageryDate(tc.value, tc.layer, now)
		if dated != tc.dated || (err != nil) != tc.fails {
			t.Errorf("%q %s: dated=%v err=%v", tc.value, tc.layer.ID, dated, err)
		}
	}
}

func TestImageryBoxIsForStoryLayersOnly(t *testing.T) {
	story := gibs.NightLights.AsStory()
	if box, err := imageryBox("17.6,-67.6,18.8,-65.2", story); err != nil || box != (gibs.Box{MinLat: 17.6, MinLon: -67.6, MaxLat: 18.8, MaxLon: -65.2}) {
		t.Fatalf("box = %+v, err = %v", box, err)
	}
	if box, err := imageryBox("", gibs.NightLights); err != nil || box != gibs.World {
		t.Fatalf("no bbox = %+v, %v", box, err)
	}
	for _, bad := range []string{"1,2,3", "a,b,c,d", "18,-65,17,-67", "-95,0,10,10"} {
		if _, err := imageryBox(bad, story); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
	if _, err := imageryBox("17,-67,18,-65", gibs.NightLights); err == nil {
		t.Error("a panel layer accepted an area")
	}
}

func TestNormalizeHostStripsTrailingDot(t *testing.T) {
	// A fully qualified name ends in the DNS root dot and names the same
	// host as its canonical form, so the allowlist must treat them alike.
	for in, want := range map[string]string{
		"localhost.":      "localhost",
		"localhost.:8080": "localhost",
		"EXAMPLE.com.":    "example.com",
		"localhost":       "localhost",
		"127.0.0.1":       "127.0.0.1",
		"[::1]:8080":      "::1",
	} {
		if got := normalizeHost(in); got != want {
			t.Errorf("normalizeHost(%q) = %q, want %q", in, got, want)
		}
	}
	ok := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	handler := hostGuard(ok, "0.0.0.0")
	for _, host := range []string{"localhost.", "localhost.:8080"} {
		if got := hostStatus(handler, host); got != http.StatusOK {
			t.Errorf("Host %q: status %d, want %d", host, got, http.StatusOK)
		}
	}
	// An opt-in hostname matches with or without its trailing dot.
	if got := hostStatus(hostGuard(ok, "0.0.0.0", "proxy.internal."), "proxy.internal"); got != http.StatusOK {
		t.Errorf("opt-in host written with a trailing dot: status %d, want %d", got, http.StatusOK)
	}
	if got := hostStatus(hostGuard(ok, "0.0.0.0", "proxy.internal"), "proxy.internal."); got != http.StatusOK {
		t.Errorf("Host with a trailing dot against a plain opt-in: status %d, want %d", got, http.StatusOK)
	}
}
