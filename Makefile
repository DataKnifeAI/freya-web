# Freya meta helpers hosted in freya-web (Compose pins + channel manifest).
# UI build: npm ci && npm run build (see README).
# Channel tips / compat: channels/manifest.json

COMPOSE_FILE ?= deploy/compose/compose.yaml
COMPOSE_GPU_FILE ?= deploy/compose/compose.gpu.yaml
COMPOSE_ENV ?= deploy/compose/.env
COMPOSE := docker compose -f $(COMPOSE_FILE) --env-file $(COMPOSE_ENV)
COMPOSE_FULL := docker compose -f $(COMPOSE_FILE) -f $(COMPOSE_GPU_FILE) --env-file $(COMPOSE_ENV)

.PHONY: help compose-up compose-up-gpu compose-up-mcp compose-down compose-logs compose-ps compose-config compose-print-urls compose-require-env compose-require-auth

help: ## Show targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?##' $(MAKEFILE_LIST) | awk -F ':.*?## ' '{printf "  %-18s %s\n", $$1, $$2}'

# Read a KEY=value from COMPOSE_ENV (ports/messages only — auth uses Compose-resolved config).
compose-env-get = $$(sed -n 's/^$(1)=//p' $(COMPOSE_ENV) 2>/dev/null | head -1 | tr -d '"' | tr -d "'" | tr -d '\r')

compose-require-env: ## Fail if deploy/compose/.env is missing
	@test -f $(COMPOSE_ENV) || (echo "Copy deploy/compose/.env.example → $(COMPOSE_ENV) and set keys"; exit 1)

# Gate on the password Compose actually passes to freya-api (shell exports win over --env-file).
# Never prints the secret — only pass/fail.
compose-require-auth: compose-require-env
	@set -e; \
	$(COMPOSE) config --format json | python3 -c 'import json,sys; \
env=json.load(sys.stdin)["services"]["freya-api"].get("environment") or {}; \
pw=env.get("FREYA_ADMIN_PASSWORD") or ""; \
sys.exit(0 if pw and pw != "changeme" else 1)' \
	|| { echo "Set a non-sample FREYA_ADMIN_PASSWORD (Compose-resolved for freya-api) before compose-up"; exit 1; }

compose-print-urls: compose-require-env
	@set -e; \
	UI_PORT="$(call compose-env-get,FREYA_UI_PORT)"; \
	UI_PORT=$${UI_PORT:-8080}; \
	UI_BIND="$(call compose-env-get,FREYA_UI_BIND)"; \
	UI_BIND=$${UI_BIND:-127.0.0.1}; \
	MCP_PORT="$(call compose-env-get,FREYA_MCP_PORT)"; \
	MCP_PORT=$${MCP_PORT:-8090}; \
	echo "UI http://$$UI_BIND:$$UI_PORT  (worker on compose network)"; \
	echo "Docs: docs/stack/COMPOSE.md"; \
	if [ "$${PRINT_MCP:-0}" = "1" ]; then \
	  echo "MCP http://127.0.0.1:$$MCP_PORT/mcp"; \
	fi

compose-up: compose-require-auth ## Pull Harbor pins + start api, web, worker
	@echo "Recording current images (if any) for rollback notes:"
	@$(COMPOSE) ps --format '{{.Service}} {{.Image}}' 2>/dev/null || true
	$(COMPOSE) pull
	$(COMPOSE) up -d
	@$(MAKE) --no-print-directory compose-print-urls

compose-up-gpu: compose-require-auth ## Compose + NVIDIA GPU worker (requires FREYA_WORKER_GPU_IMAGE)
	@set -e; \
	GPU_IMG="$(call compose-env-get,FREYA_WORKER_GPU_IMAGE)"; \
	if [ -z "$$GPU_IMG" ]; then \
	  echo "Set FREYA_WORKER_GPU_IMAGE in $(COMPOSE_ENV) to a Diffusers/CUDA Harbor pin"; \
	  exit 1; \
	fi; \
	echo "Using GPU worker $$GPU_IMG"; \
	echo "Recording current images (if any) for rollback notes:"; \
	$(COMPOSE_FULL) ps --format '{{.Service}} {{.Image}}' 2>/dev/null || true; \
	$(COMPOSE_FULL) pull && \
	$(COMPOSE_FULL) up -d
	@$(MAKE) --no-print-directory compose-print-urls

compose-up-mcp: compose-require-auth ## Compose + freya-mcp; keep GPU worker, recreate MCP
	@# 1) --no-recreate: bring deps without replacing an existing GPU-overlay worker
	@# 2) --no-deps freya-mcp: allow MCP image/port/env updates without touching the worker
	COMPOSE_PROFILES=mcp $(COMPOSE) pull freya-mcp
	COMPOSE_PROFILES=mcp $(COMPOSE) up -d --no-recreate
	COMPOSE_PROFILES=mcp $(COMPOSE) up -d --no-deps freya-mcp
	@echo "Running freya-mcp image:"
	@$(COMPOSE) ps freya-mcp --format '{{.Service}} {{.Image}}' 2>/dev/null || COMPOSE_PROFILES=mcp $(COMPOSE) ps --format '{{.Service}} {{.Image}}' | grep '^freya-mcp ' || true
	@PRINT_MCP=1 $(MAKE) --no-print-directory compose-print-urls

compose-down: ## Stop Compose stack (GPU overlay + mcp profile)
	$(COMPOSE_FULL) --profile mcp down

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
