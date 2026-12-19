package classic

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func TestGeometryMatchesFixture(t *testing.T) {
	raw, err := os.ReadFile("../../../../../packages/contracts/fixtures/board/classic.json")
	if err != nil {
		t.Fatal(err)
	}
	got, _ := json.Marshal(Geometry())
	var a, b any
	_ = json.Unmarshal(raw, &a)
	_ = json.Unmarshal(got, &b)
	if !reflect.DeepEqual(a, b) {
		t.Fatalf("classic geometry differs from fixture:\n%s", got)
	}
}
