package watch

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
	"github.com/Mohammed-Ashour/khonsu/internal/output"
)

// Sink delivers alerts. Name identifies it in the state file, so each sink
// receives each alert once even when another sink fails.
type Sink interface {
	Name() string
	Send(ctx context.Context, a Alert) error
}

// sinkTimeout bounds one delivery, so a stalled endpoint cannot hold the watcher.
const sinkTimeout = 15 * time.Second

// DefaultHTTPClient is shared by the HTTP sinks.
var DefaultHTTPClient = &http.Client{Timeout: sinkTimeout}

// TextSink writes a readable alert.
type TextSink struct {
	W        io.Writer
	Location *time.Location
}

func (TextSink) Name() string { return "stdout" }

func (s TextSink) Send(_ context.Context, a Alert) error {
	_, err := fmt.Fprintf(s.W, "%s\n  %s\n", a.Title(), a.Body(s.Location))
	return err
}

// JSONSink writes each alert as one compact v1 envelope per line.
type JSONSink struct{ W io.Writer }

func (JSONSink) Name() string { return "stdout" }

func (s JSONSink) Send(_ context.Context, a Alert) error {
	b, err := a.Envelope()
	if err != nil {
		return err
	}
	var compact bytes.Buffer
	if err := json.Compact(&compact, b); err != nil {
		return err
	}
	compact.WriteByte('\n')
	_, err = s.W.Write(compact.Bytes())
	return err
}

// NtfySink posts the alert text to an ntfy topic, with a title and a tag.
type NtfySink struct {
	URL      string
	Client   *http.Client
	Location *time.Location
}

func (NtfySink) Name() string { return "ntfy" }

func (s NtfySink) Send(ctx context.Context, a Alert) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.URL, strings.NewReader(a.Body(s.Location)))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "text/plain; charset=utf-8")
	// RFC 2047 keeps non-ASCII titles intact in a header; ntfy decodes it.
	req.Header.Set("Title", mime.BEncoding.Encode("utf-8", a.Title()))
	req.Header.Set("Tags", "artificial_satellite")
	return post(s.Client, req)
}

// WebhookSink posts the v1 envelope as JSON.
type WebhookSink struct {
	URL    string
	Client *http.Client
}

func (WebhookSink) Name() string { return "webhook" }

func (s WebhookSink) Send(ctx context.Context, a Alert) error {
	b, err := a.Envelope()
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.URL, bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	return post(s.Client, req)
}

func post(client *http.Client, req *http.Request) error {
	if client == nil {
		client = DefaultHTTPClient
	}
	req.Header.Set("User-Agent", catalog.UserAgent)
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return fmt.Errorf("%s answered %s", req.URL.Host, resp.Status)
	}
	return nil
}

var ntfyTopic = regexp.MustCompile(`^[-_A-Za-z0-9]{1,64}$`)

// NtfyURL accepts a full topic URL, or a bare topic name on the public
// ntfy.sh server.
func NtfyURL(value string) (string, error) {
	if ntfyTopic.MatchString(value) {
		return "https://ntfy.sh/" + value, nil
	}
	return HTTPURL("ntfy", value)
}

// HTTPURL checks that value is an absolute http or https URL.
func HTTPURL(flag, value string) (string, error) {
	u, err := url.Parse(value)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return "", fmt.Errorf("--%s must be an http or https URL", flag)
	}
	return u.String(), nil
}

// Envelope is the v1 document sent to webhooks and written by JSONSink.
func (a Alert) Envelope() ([]byte, error) {
	record := output.WatchAlertV1(a.Name, a.CatalogID, a.Summary(), a.At, a.Lead, a.Criteria, a.Pass)
	return output.MarshalResult(output.WatchAlertKind, record, a.Provenance, a.Warnings)
}
