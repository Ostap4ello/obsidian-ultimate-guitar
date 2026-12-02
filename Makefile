SHELL := /bin/sh

VAULT ?= $(HOME)/Workspace/Obsidian Vault

.PHONY: help all format format-check typecheck test build release-check check verify sync clean

help:
	@printf 'Targets:\n'
	@printf '  format         Format source and config files\n'
	@printf '  format-check   Check formatting\n'
	@printf '  typecheck      Run TypeScript type checking\n'
	@printf '  test           Run tests\n'
	@printf '  build          Create production release assets\n'
	@printf '  release-check  Verify release metadata and dist assets\n'
	@printf '  check          Run format, type, and test checks\n'
	@printf '  verify         Run checks and production release validation\n'
	@printf '  sync           Build and sync to a local Obsidian vault\n'
	@printf '  clean          Remove dist output\n'
	@printf '\n'
	@printf 'VAULT=/path/to/vault make sync\n'

all: verify sync

format:
	npm run format

format-check:
	npm run format:check

typecheck:
	npx tsc --noEmit

test:
	npm test

build:
	npm run build

release-check: build
	npm run release:check

check: format-check typecheck test

verify: check build release-check

sync: build
	npm run install:vault -- "$(VAULT)"

clean:
	rm -rf dist
