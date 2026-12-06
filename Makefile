# Freya meta helpers hosted in freya-web (Compose pins + channel manifest).
# UI build: npm ci && npm run build (see README).

COMPOSE_FILE ?= deploy/compose/compose.yaml
COMPOSE_GPU_FILE ?= deploy/compose/compose.gpu.yaml
COMPOSE_ENV ?= deploy/compose/.env
COMPOSE := docker compose -f $(COMPOSE_FILE) --env-file $(COMPOSE_ENV)

.PHONY: help compose-up compose-up-gpu compose-up-mcp compose-down compose-logs compose-ps compose-config

help: ## Show targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?##' $(MAKEFILE_LIST) | awk -F ':.*?## ' '{printf "  %-18s %s\n", $$1, $$2}'

compose-up: ## Pull Harbor pins + start api, web, worker
	@test -f $(COMPOSE_ENV) || (echo "Copy deploy/compose/.env.example → $(COMPOSE_ENV) and set keys"; exit 1)
	$(COMPOSE) pull
	$(COMPOSE) up -d
	@echo "UI http://127.0.0.1:$${FREYA_UI_PORT:-8080}  (worker on compose network)"
	@echo "Docs: docs/stack/COMPOSE.md"

compose-up-gpu: ## Compose + NVIDIA GPU worker (requires FREYA_WORKER_GPU_IMAGE)
	@test -f $(COMPOSE_ENV) || (echo "Copy deploy/compose/.env.example → $(COMPOSE_ENV) and set keys"; exit 1)
	@set -e; \
	GPU_IMG=$$(sed -n 's/^FREYA_WORKER_GPU_IMAGE=//p' $(COMPOSE_ENV) | head -1 | tr -d '"' | tr -d "'" | tr -d '\r'); \
	if [ -z "$$GPU_IMG" ]; then \
	  echo "Set FREYA_WORKER_GPU_IMAGE in $(COMPOSE_ENV) to a Diffusers/CUDA Harbor pin"; \
	  exit 1; \
	fi; \
	echo "Using GPU worker $$GPU_IMG"; \
	docker compose -f $(COMPOSE_FILE) -f $(COMPOSE_GPU_FILE) --env-file $(COMPOSE_ENV) pull && \
	docker compose -f $(COMPOSE_FILE) -f $(COMPOSE_GPU_FILE) --env-file $(COMPOSE_ENV) up -d
	@echo "UI http://127.0.0.1:$${FREYA_UI_PORT:-8080}  worker GPU overlay"

compose-up-mcp: ## Compose + optional freya-mcp (:8090)
	@test -f $(COMPOSE_ENV) || (echo "Copy deploy/compose/.env.example → $(COMPOSE_ENV) and set keys"; exit 1)
	COMPOSE_PROFILES=mcp $(COMPOSE) pull
	COMPOSE_PROFILES=mcp $(COMPOSE) up -d
	@echo "UI :8080  MCP http://127.0.0.1:$${FREYA_MCP_PORT:-8090}/mcp"

compose-down: ## Stop Compose stack
	-docker compose -f $(COMPOSE_FILE) -f $(COMPOSE_GPU_FILE) --profile mcp down

compose-logs: ## Follow Compose logs
	$(COMPOSE) logs -f

compose-ps: ## Compose service status
	$(COMPOSE) ps

compose-config: ## Validate Compose files (no pull)
	@test -f $(COMPOSE_ENV) || cp deploy/compose/.env.example $(COMPOSE_ENV)
	docker compose -f $(COMPOSE_FILE) --env-file $(COMPOSE_ENV) config >/dev/null
	docker compose -f $(COMPOSE_FILE) -f $(COMPOSE_GPU_FILE) --env-file $(COMPOSE_ENV) config >/dev/null
	COMPOSE_PROFILES=mcp docker compose -f $(COMPOSE_FILE) --env-file $(COMPOSE_ENV) config >/dev/null
	@echo "compose config OK"
