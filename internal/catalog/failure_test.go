package catalog

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// TestProviderFailuresKeepLastValidCache covers the response shapes listed in
// issue #19. Each failure must leave a known-good stale cache untouched and
// report it as stale; without a cache, each must fail without writing a file.
func TestProviderFailuresKeepLastValidCache(t *testing.T) {
	cases := map[string]http.HandlerFunc{
		"empty 200":     func(w http.ResponseWriter, r *http.Request) {},
		"malformed 200": func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte(`[{"OBJECT_NAME":`)) },
		"404":           func(w http.ResponseWriter, r *http.Request) { http.NotFound(w, r) },
		"429":           func(w http.ResponseWriter, r *http.Request) { http.Error(w, "slow down", http.StatusTooManyRequests) },
		"500":           func(w http.ResponseWriter, r *http.Request) { http.Error(w, "broken", http.StatusInternalServerError) },
		"interrupted body": func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Length", "4096")
			_, _ = w.Write([]byte(`[{"OBJECT_NAME":"ISS","NORAD_CAT_ID":25544`))
			if conn, _, err := w.(http.Hijacker).Hijack(); err == nil {
				_ = conn.Close()
			}
		},
		"stalled": func(w http.ResponseWriter, r *http.Request) { <-r.Context().Done() },
	}
	for name, handler := range cases {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(handler)
			defer server.Close()
			client := server.Client()
			client.Timeout = 200 * time.Millisecond

			t.Run("with stale cache", func(t *testing.T) {
				store := NewStoreWithClient(t.TempDir(), time.Second, client)
				path := filepath.Join(store.cacheDir, "elements", "norad", "25544.json")
				if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
					t.Fatal(err)
				}
				known := []byte(gpJSON("25544", "known"))
				if err := os.WriteFile(path, known, 0o600); err != nil {
					t.Fatal(err)
				}
				old := time.Now().Add(-time.Hour)
				if err := os.Chtimes(path, old, old); err != nil {
					t.Fatal(err)
				}
				records, meta, err := store.fetchElements(context.Background(), server.URL, path, "25544")
				if err != nil || len(records) != 1 || records[0].Name != "known" {
					t.Fatalf("fallback = (%+v, %v)", records, err)
				}
				if !meta.Stale || !meta.FromCache || meta.Warning == "" || meta.FetchedAt.IsZero() {
					t.Fatalf("fallback metadata does not expose staleness: %+v", meta)
				}
				after, _ := os.ReadFile(path)
				if string(after) != string(known) {
					t.Fatal("a failed refresh replaced the known-good cache")
				}
			})

			t.Run("without cache", func(t *testing.T) {
				store := NewStoreWithClient(t.TempDir(), time.Second, client)
				path := filepath.Join(store.cacheDir, "elements", "norad", "25544.json")
				if _, _, err := store.fetchElements(context.Background(), server.URL, path, "25544"); err == nil {
					t.Fatal("expected an error")
				}
				if _, err := os.Stat(path); !os.IsNotExist(err) {
					t.Fatalf("a failed download left a cache file: %v", err)
				}
			})
		})
	}
}
