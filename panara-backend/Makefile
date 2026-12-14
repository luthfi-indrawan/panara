.PHONY: run test fmt tidy migrate

run:
	go run ./cmd/api

test:
	go test ./...

fmt:
	gofmt -w $$(find . -name '*.go' -type f)

tidy:
	go mod tidy

migrate:
	psql "$$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/001_init.sql
