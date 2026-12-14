package controller

import (
	"crypto/sha256"
	"fmt"
	"net/url"
	"testing"
)

func TestInRegionScope(t *testing.T) {
	cases := []struct {
		own, target string
		want        bool
	}{
		{"00", "32.75", true},
		{"32", "32.75", true},
		{"32", "32", true},
		{"32", "33.74", false},
		{"32.75", "32.75", true},
		{"32.75", "32.76", false},
	}
	for _, tc := range cases {
		if got := inRegionScope(tc.own, tc.target); got != tc.want {
			t.Fatalf("inRegionScope(%q,%q)=%v want %v", tc.own, tc.target, got, tc.want)
		}
	}
}

func TestPaginationDefaultsAndCaps(t *testing.T) {
	page, limit, offset := pagination(url.Values{})
	if page != 1 || limit != 20 || offset != 0 {
		t.Fatalf("unexpected defaults: %d %d %d", page, limit, offset)
	}
	page, limit, offset = pagination(url.Values{"page": {"3"}, "limit": {"500"}})
	if page != 3 || limit != 100 || offset != 200 {
		t.Fatalf("unexpected pagination: %d %d %d", page, limit, offset)
	}
}

func TestSlugify(t *testing.T) {
	if got := slugify("Modernisasi Perangkat Digital & Server"); got != "modernisasi-perangkat-digital-server" {
		t.Fatalf("unexpected slug: %s", got)
	}
}

func TestHashVendorNormalizesAndUsesPepper(t *testing.T) {
	got, err := hashVendor("01.001.620.2-093.000", "pepper-value")
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256([]byte("010016202093000" + "pepper-value"))
	want := fmt.Sprintf("%x", sum[:])
	if got != want {
		t.Fatalf("hashVendor()=%s want %s", got, want)
	}
}

func TestHashVendorRequiresPepper(t *testing.T) {
	if _, err := hashVendor("01.001.620.2-093.000", ""); err == nil {
		t.Fatal("expected missing pepper error")
	}
}

func TestValidBudgetAmounts(t *testing.T) {
	if !validBudgetAmounts("100.00", "99.99") {
		t.Fatal("expected valid spent amount")
	}
	if validBudgetAmounts("100.00", "100.01") {
		t.Fatal("spent amount must not exceed allocation")
	}
	if validBudgetAmounts("invalid", "1.00") {
		t.Fatal("invalid decimal must fail validation")
	}
}
