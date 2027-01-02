package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
	"github.com/Mohammed-Ashour/khonsu/internal/elements"
	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
	"github.com/Mohammed-Ashour/khonsu/internal/output"
	"github.com/Mohammed-Ashour/khonsu/pkg/locate"
)

const (
	defaultPassesHours = 24.0
	maxPassesHours     = 720.0
	defaultTonightID   = "25544"
	toolTimeout        = 60 * time.Second
)

// toolDefinition is one entry in tools/list. InputSchema is a JSON Schema
// describing the tool's arguments.
type toolDefinition struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

func stringProp(description string) map[string]any {
	return map[string]any{"type": "string", "description": description}
}

func numberProp(description string) map[string]any {
	return map[string]any{"type": "number", "description": description}
}

func objectSchema(props map[string]any, required ...string) map[string]any {
	return map[string]any{"type": "object", "properties": props, "required": required}
}

func (s *Server) tools() []toolDefinition {
	return []toolDefinition{
		{
			Name:        "search_satellites",
			Description: "Search the CelesTrak catalog for satellites whose name or NORAD ID matches a keyword, case-insensitively.",
			InputSchema: objectSchema(map[string]any{
				"query": stringProp("Search keyword matched against satellite names and catalog IDs"),
			}, "query"),
		},
		{
			Name:        "get_passes",
			Description: "Estimate passes of one satellite above an observer's horizon over a window starting now.",
			InputSchema: objectSchema(map[string]any{
				"norad_id": stringProp("NORAD catalog ID of the satellite"),
				"lat":      numberProp("Observer latitude in degrees, -90 to 90"),
				"lon":      numberProp("Observer longitude in degrees, -180 to 180"),
				"alt":      numberProp("Observer altitude in km above the ellipsoid (default 0)"),
				"hours":    numberProp("Forecast window in hours, greater than 0 and at most 720 (default 24)"),
			}, "norad_id", "lat", "lon"),
		},
		{
			Name:        "get_satellite_report",
			Description: "Generate a report for one satellite: orbital parameters, current position and the plain-language explanation of why its orbit is shaped the way it is.",
			InputSchema: objectSchema(map[string]any{
				"norad_id": stringProp("NORAD catalog ID of the satellite"),
			}, "norad_id"),
		},
		{
			Name:        "get_tonight",
			Description: "List naked-eye viewing windows for the ISS (NORAD 25544) in the next dark period at an observer's location.",
			InputSchema: objectSchema(map[string]any{
				"lat": numberProp("Observer latitude in degrees, -90 to 90"),
				"lon": numberProp("Observer longitude in degrees, -180 to 180"),
				"alt": numberProp("Observer altitude in km above the ellipsoid (default 0)"),
			}, "lat", "lon"),
		},
	}
}

// callTool dispatches tools/call to one of the read-only tools and returns the
// MCP result object, or an *rpcError for invalid parameters or a failed tool.
func (s *Server) callTool(ctx context.Context, params json.RawMessage) (any, *rpcError) {
	var call struct {
		Name      string         `json:"name"`
		Arguments map[string]any `json:"arguments"`
	}
	if err := json.Unmarshal(params, &call); err != nil || call.Name == "" {
		return nil, &rpcError{Code: codeInvalidParams, Message: "Invalid params: name is required"}
	}
	args := call.Arguments
	if args == nil {
		args = map[string]any{}
	}
	var text string
	var err error
	switch call.Name {
	case "search_satellites":
		text, err = s.searchSatellites(ctx, args)
	case "get_passes":
		text, err = s.getPasses(ctx, args)
	case "get_satellite_report":
		text, err = s.getSatelliteReport(ctx, args)
	case "get_tonight":
		text, err = s.getTonight(ctx, args)
	default:
		return nil, &rpcError{Code: codeInvalidParams, Message: fmt.Sprintf("Invalid params: unknown tool %q", call.Name)}
	}
	if err != nil {
		if pe, ok := err.(*rpcError); ok {
			return nil, pe
		}
		// Tool execution failures are reported inside a successful tools/call
		// result with isError:true (the MCP contract), so the client can
		// inspect the failure and recover. JSON-RPC errors are reserved for
		// protocol-level problems (unknown method, invalid params).
		return map[string]any{
			"content": []any{map[string]any{"type": "text", "text": err.Error()}},
			"isError": true,
		}, nil
	}
	return map[string]any{
		"content": []any{map[string]any{"type": "text", "text": text}},
		"isError": false,
	}, nil
}

// paramsError reports a malformed argument set as an invalid-params RPC error.
func paramsError(format string, a ...any) error {
	return &rpcError{Code: codeInvalidParams, Message: "Invalid params: " + fmt.Sprintf(format, a...)}
}

// requiredString reads a required string argument. Numbers are coerced to
// their decimal form; a missing key, an empty string, or any other type is an
// invalid-params error.
func requiredString(args map[string]any, key string) (string, error) {
	v, present := args[key]
	if !present {
		return "", paramsError("%s is required", key)
	}
	switch t := v.(type) {
	case string:
		if strings.TrimSpace(t) == "" {
			return "", paramsError("%s is required", key)
		}
		return strings.TrimSpace(t), nil
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64), nil
	}
	return "", paramsError("%s must be a string", key)
}

// requiredFloat reads a required numeric argument.
func requiredFloat(args map[string]any, key string) (float64, error) {
	v, present := args[key]
	if !present {
		return 0, paramsError("%s is required", key)
	}
	f, ok := v.(float64)
	if !ok {
		return 0, paramsError("%s must be a number", key)
	}
	return f, nil
}

// optionalFloat reads an optional numeric argument: an absent key yields the
// default, a present key of the wrong type is an invalid-params error rather
// than a silent fallback to the default.
func optionalFloat(args map[string]any, key string, def float64) (float64, error) {
	v, present := args[key]
	if !present {
		return def, nil
	}
	f, ok := v.(float64)
	if !ok {
		return 0, paramsError("%s must be a number", key)
	}
	return f, nil
}

type searchHit struct {
	Name      string `json:"name"`
	CatalogID string `json:"catalog_id"`
}

func (s *Server) searchSatellites(ctx context.Context, args map[string]any) (string, error) {
	query, err := requiredString(args, "query")
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, toolTimeout)
	defer cancel()
	result, err := s.store().SearchElements(ctx, query)
	if err != nil {
		return "", err
	}
	warnings := make([]output.Warning, 0, len(result.Warnings))
	for _, w := range result.Warnings {
		warnings = append(warnings, output.Warning{Code: "search_partial", Message: w})
	}
	hits := make([]searchHit, 0, len(result.Records))
	for _, r := range result.Records {
		hits = append(hits, searchHit{Name: r.Name, CatalogID: r.CatalogID})
	}
	b, err := output.MarshalResult("search", hits, output.Provenance{Source: "celestrak"}, warnings)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func (s *Server) getPasses(ctx context.Context, args map[string]any) (string, error) {
	noradID, err := requiredString(args, "norad_id")
	if err != nil {
		return "", err
	}
	if err := catalog.ValidateNoradID(noradID); err != nil {
		return "", paramsError("norad_id: %v", err)
	}
	lat, err := requiredFloat(args, "lat")
	if err != nil {
		return "", err
	}
	lon, err := requiredFloat(args, "lon")
	if err != nil {
		return "", err
	}
	alt, err := optionalFloat(args, "alt", 0)
	if err != nil {
		return "", err
	}
	hours, err := optionalFloat(args, "hours", defaultPassesHours)
	if err != nil {
		return "", err
	}
	if hours <= 0 || hours > maxPassesHours {
		return "", paramsError("hours must be greater than 0 and at most 720")
	}
	obs := orbit.Observer{Lat: lat, Lon: lon, Alt: alt}
	if err := obs.Validate(); err != nil {
		return "", paramsError("%v", err)
	}
	ctx, cancel := context.WithTimeout(ctx, toolTimeout)
	defer cancel()
	record, meta, err := s.store().FetchElementByNorad(ctx, noradID)
	if err != nil {
		return "", err
	}
	sat, err := orbit.New(record)
	if err != nil {
		return "", err
	}
	now := s.now().UTC().Truncate(time.Second)
	duration := time.Duration(hours * float64(time.Hour))
	step := time.Minute
	passes, err := orbit.PlanPassesAboveContext(ctx, sat, obs, now, duration, step, 0)
	if err != nil {
		return "", err
	}
	if err := output.AddPassBrightness(ctx, sat, obs, record.CatalogID, passes, 0); err != nil {
		return "", err
	}
	result := output.PassPlanV1(record.CatalogID, obs, now, duration, step, 0, passes)
	warnings := ageWarnings(record, now)
	warnings = append(warnings, output.Warning{Code: "sampled_passes", Message: "Pass events are estimates, and a pass shorter than the sampling step can be missed."})
	b, err := output.MarshalResult("passes", result, provenance(record, meta), warnings)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func (s *Server) getSatelliteReport(ctx context.Context, args map[string]any) (string, error) {
	noradID, err := requiredString(args, "norad_id")
	if err != nil {
		return "", err
	}
	if err := catalog.ValidateNoradID(noradID); err != nil {
		return "", paramsError("norad_id: %v", err)
	}
	ctx, cancel := context.WithTimeout(ctx, toolTimeout)
	defer cancel()
	record, meta, err := s.store().FetchElementByNorad(ctx, noradID)
	if err != nil {
		return "", err
	}
	sat, err := orbit.New(record)
	if err != nil {
		return "", err
	}
	now := s.now().UTC().Truncate(time.Second)
	state, err := sat.At(now)
	if err != nil {
		return "", err
	}
	if err := orbit.ValidateState(state); err != nil {
		return "", err
	}
	info, err := orbit.OrbitInfoFromElements(record)
	if err != nil {
		return "", err
	}
	position := orbit.Position{Time: state.Time, LatDeg: state.LatDeg, LonDeg: state.LonDeg, AltKm: state.AltKm, VelocityKm: state.SpeedKmS}
	report, err := output.BuildElementReportAt(record, position, info, locate.GetGoogleMapsURL(state.LatDeg, state.LonDeg), now)
	if err != nil {
		return "", err
	}
	b, err := output.MarshalResult("report", output.ReportV1(report), provenance(record, meta), ageWarnings(record, now))
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func (s *Server) getTonight(ctx context.Context, args map[string]any) (string, error) {
	lat, err := requiredFloat(args, "lat")
	if err != nil {
		return "", err
	}
	lon, err := requiredFloat(args, "lon")
	if err != nil {
		return "", err
	}
	alt, err := optionalFloat(args, "alt", 0)
	if err != nil {
		return "", err
	}
	obs := orbit.Observer{Lat: lat, Lon: lon, Alt: alt}
	if err := obs.Validate(); err != nil {
		return "", paramsError("%v", err)
	}
	ctx, cancel := context.WithTimeout(ctx, toolTimeout)
	defer cancel()
	record, meta, err := s.store().FetchElementByNorad(ctx, defaultTonightID)
	if err != nil {
		return "", err
	}
	prop, err := orbit.New(record)
	if err != nil {
		return "", err
	}
	now := s.now().UTC().Truncate(time.Second)
	criteria := orbit.DefaultVisibility()
	plan, err := orbit.PlanTonight(ctx, prop, obs, now, criteria)
	if err != nil {
		return "", err
	}
	if err := orbit.AddVisibleBrightness(ctx, prop, obs, record.CatalogID, plan.Passes); err != nil {
		return "", err
	}
	warnings := ageWarnings(record, now)
	warnings = append(warnings, output.Warning{Code: "estimated_visibility", Message: "Visibility is a geometric estimate and brightness a rough one. Weather and local obstructions are not considered."})
	b, err := output.MarshalResult("tonight", output.TonightV1(record.Name, record.CatalogID, obs, plan.Window, criteria, plan.Passes), provenance(record, meta), warnings)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// provenance mirrors the provenance the CLI records for a CelesTrak fetch.
func provenance(record elements.Record, meta catalog.FetchMeta) output.Provenance {
	p := output.Provenance{Source: "celestrak", SourceFormat: record.SourceFormat, CacheStatus: "fetched"}
	if !meta.FetchedAt.IsZero() {
		t := meta.FetchedAt.UTC()
		p.FetchedAt = &t
	}
	if meta.FromCache {
		p.CacheStatus = "fresh"
	}
	if meta.Stale {
		p.CacheStatus = "stale"
	}
	if epoch, err := record.Time(); err == nil {
		p.ElementEpoch = epoch.UTC()
	}
	return p
}

func ageWarnings(record elements.Record, at time.Time) []output.Warning {
	epoch, err := record.Time()
	if err != nil {
		return nil
	}
	return output.DistantEpochWarning(epoch, at)
}
