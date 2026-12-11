package main

import (
	"context"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"

	"quizzability-backend/internal/api"
	"quizzability-backend/internal/db"
	"quizzability-backend/internal/help"
)

func listenAddress() string {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	host := strings.TrimSpace(os.Getenv("BIND_HOST"))
	if os.Getenv("RENDER") == "true" {
		// Render's proxy must reach the listener even if local defaults were copied.
		host = "0.0.0.0"
	} else if host == "" {
		host = "127.0.0.1"
	}
	return net.JoinHostPort(host, port)
}

func main() {
	_ = godotenv.Load()

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		log.Fatal("DATABASE_URL environment variable is required")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()

	pool, err := db.Connect(ctx, dsn)
	if err != nil {
		log.Fatal("database connection failed")
	}
	defer pool.Close()

	log.Println("Connected to PostgreSQL. Running migrations...")
	if err := db.Migrate(ctx, pool); err != nil {
		log.Fatal("migrations failed")
	}

	log.Println("Ensuring initial seed data...")
	if err := db.Seed(ctx, pool); err != nil {
		log.Fatal("seeding failed")
	}

	helpEnabled := strings.EqualFold(strings.TrimSpace(os.Getenv("HELP_ASSISTANT_ENABLED")), "true")
	pilotCompany := strings.TrimSpace(os.Getenv("HELP_PILOT_COMPANY_ID"))
	demoRoleSwitch := strings.EqualFold(strings.TrimSpace(os.Getenv("DEMO_ROLE_SWITCH_ENABLED")), "true")
	demoAdminEmail := strings.TrimSpace(os.Getenv("DEMO_ADMIN_EMAIL"))

	srv := api.NewServerWithConfig(pool, api.ServerConfig{
		DemoRoleSwitchEnabled: demoRoleSwitch,
		DemoAdminEmail:        demoAdminEmail,
		Help: api.HelpConfig{
			Enabled:        helpEnabled,
			PilotCompanyID: pilotCompany,
		},
	})

	// Construct and wire Sustainability Quiz Help dependencies once at startup
	corpus := help.NewStaticCorpus()
	var helpModel help.Model = &help.FakeModel{}
	if apiKey := strings.TrimSpace(os.Getenv("GEMINI_API_KEY")); helpEnabled && pilotCompany != "" && os.Getenv("ALLOW_EXTERNAL_HELP") == "true" && apiKey != "" {
		modelName := strings.TrimSpace(os.Getenv("GEMINI_MODEL"))
		adapter, err := help.NewGeminiAdapter(ctx, apiKey, modelName)
		if err != nil {
			log.Print("Gemini unavailable, using local help")
		} else {
			helpModel = adapter
			log.Print("Sustainability Quiz Help wired with Gemini adapter")
		}
	} else {
		log.Print("Sustainability Quiz Help wired with local FakeModel adapter")
	}

	helpAgent := help.NewAgent(help.Toolset{
		Search:    corpus,
		Rules:     srv.RulesReader(),
		Resources: corpus,
	}, helpModel)
	srv.SetHelpAgent(helpAgent)

	addr := listenAddress()
	httpSrv := &http.Server{
		Addr:              addr,
		Handler:           srv,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Printf("Sustainability Quiz Go API listening on %s", addr)
	if err := httpSrv.ListenAndServe(); err != nil {
		log.Fatal("server error")
	}
}
