package elements

import (
	"strconv"
	"strings"
	"testing"
	"time"
)

const (
	starlinkLine1 = "1 44744U 19074AH  25018.17797797  .00031028  00000+0  20924-2 0  9996"
	starlinkLine2 = "2 44744  53.0542 291.9231 0001291  91.3884 268.7253 15.06407194285563"
)

// withChecksum replaces columns start:end and recomputes the final checksum digit.
func withChecksum(line string, start, end int, value string) string {
	line = line[:start] + value + line[end:]
	return line[:68] + strconv.Itoa(TLEChecksum(line))
}

func TestTLEChecksumIsValidatedOnIngestion(t *testing.T) {
	if TLEChecksum(starlinkLine1) != 6 || TLEChecksum(starlinkLine2) != 3 {
		t.Fatalf("checksums = %d, %d", TLEChecksum(starlinkLine1), TLEChecksum(starlinkLine2))
	}
	bad1 := starlinkLine1[:68] + "5"
	bad2 := starlinkLine2[:68] + "4"
	nonDigit := starlinkLine1[:68] + "X"
	for name, pair := range map[string][2]string{
		"line 1 checksum":     {bad1, starlinkLine2},
		"line 2 checksum":     {starlinkLine1, bad2},
		"non-digit checksum":  {nonDigit, starlinkLine2},
		"swapped lines":       {starlinkLine2, starlinkLine1},
		"wrong line prefixes": {"3" + starlinkLine1[1:], "4" + starlinkLine2[1:]},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := ParseTLE([]byte(pair[0]+"\n"+pair[1]), ""); err == nil {
				t.Fatal("accepted an invalid pair")
			}
		})
	}
	// Minus signs count as one: changing "+" to "-" must change the checksum.
	if TLEChecksum(strings.Replace(starlinkLine1, "00000+0", "00000-0", 1)) == TLEChecksum(starlinkLine1) {
		t.Fatal("minus sign did not contribute to the checksum")
	}
}

func TestTLEEpochCenturyAndTopLevelID(t *testing.T) {
	for _, tc := range []struct {
		yy   string
		want int
	}{{"98", 1998}, {"57", 1957}, {"56", 2056}, {"00", 2000}} {
		t.Run(tc.yy, func(t *testing.T) {
			line1 := withChecksum(starlinkLine1, 18, 20, tc.yy)
			parsed, err := ParseTLE([]byte("STARLINK-1039\n"+line1+"\n"+starlinkLine2), "")
			if err != nil {
				t.Fatal(err)
			}
			if parsed[0].NoradID != "44744" {
				t.Fatalf("top-level NoradID = %q", parsed[0].NoradID)
			}
			record, err := FromTLE(parsed[0])
			if err != nil {
				t.Fatal(err)
			}
			want := time.Date(tc.want, 1, 18, 4, 16, 17, 0, time.UTC)
			if record.CatalogID != "44744" || record.Epoch.Year() != tc.want || record.Epoch.Sub(want).Abs() > time.Second {
				t.Fatalf("record = %s epoch %s, want %s", record.CatalogID, record.Epoch, want)
			}
		})
	}
}
