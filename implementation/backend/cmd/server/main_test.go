package main

import "testing"

func TestListenAddress(t *testing.T) {
	for _, tc := range []struct {
		name, render, host, port, want string
	}{
		{"local defaults", "", "", "", "127.0.0.1:8080"},
		{"custom host", "false", "::1", "9000", "[::1]:9000"},
		{"Render assigned port", "true", "", "10000", "0.0.0.0:10000"},
		{"Render with local settings", "true", "127.0.0.1", "8080", "0.0.0.0:8080"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("RENDER", tc.render)
			t.Setenv("BIND_HOST", tc.host)
			t.Setenv("PORT", tc.port)
			if got := listenAddress(); got != tc.want {
				t.Fatalf("got %s, want %s", got, tc.want)
			}
		})
	}
}
