package server

import (
	"mime"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCalendarFormats(t *testing.T) {
	handler := appHandler(t)
	for _, tc := range []struct {
		path, filename string
		events         int
	}{
		{"/api/v1/passes?norad_id=25544&start=2026-10-24T05:01:11Z&format=ics" + greenwich, "khonsu-25544-passes-20261024.ics", 6},
		{"/api/v1/tonight?norad_id=25544&time=2026-10-24T05:01:11Z&format=ics" + greenwich, "khonsu-25544-tonight-20261024.ics", 1},
	} {
		t.Run(tc.filename, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, tc.path, nil))
			if recorder.Code != http.StatusOK {
				t.Fatalf("status %d: %s", recorder.Code, recorder.Body.String())
			}
			if got := recorder.Header().Get("Content-Type"); got != "text/calendar; charset=utf-8" {
				t.Fatalf("Content-Type = %q", got)
			}
			disposition, params, err := mime.ParseMediaType(recorder.Header().Get("Content-Disposition"))
			if err != nil || disposition != "attachment" || params["filename"] != tc.filename {
				t.Fatalf("Content-Disposition = %q", recorder.Header().Get("Content-Disposition"))
			}
			body := recorder.Body.String()
			if !strings.HasPrefix(body, "BEGIN:VCALENDAR\r\n") || strings.Count(body, "BEGIN:VEVENT") != tc.events {
				t.Fatalf("body:\n%s", body)
			}
			if strings.Contains(body, "51.48") {
				t.Fatal("calendar contains the observer's latitude")
			}
		})
	}
}

func TestCalendarFormatErrorsStayJSON(t *testing.T) {
	handler := appHandler(t)
	for _, path := range []string{
		"/api/v1/passes?norad_id=25544&format=xml" + greenwich,
		"/api/v1/tonight?norad_id=25544&format=ics", // no observer
	} {
		status, body := request(t, handler, path)
		if status != http.StatusBadRequest || body["kind"] != "error" {
			t.Errorf("%s: %d %v", path, status, body)
		}
	}
	// format=json is the explicit default.
	if status, body := request(t, handler, "/api/v1/tonight?norad_id=25544&time=2026-10-24T05:01:11Z&format=json"+greenwich); status != http.StatusOK || body["kind"] != "tonight" {
		t.Errorf("format=json: %d %v", status, body)
	}
}
