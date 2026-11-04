PYTHON ?= python3
.DEFAULT_GOAL := help
.PHONY: help build deb install uninstall uninstall-all test test-shell

help:
	@printf '%s\n' 'make build    Build and verify the extension ZIP' 'make deb      Build the Ubuntu 24.04 Debian package' 'make install  Build and install the extension for your user' 'make uninstall  Uninstall the extension; keep saved reminders' 'make uninstall-all  Uninstall and delete reminder data and settings' 'make test     Run reminder and storage checks' 'make test-shell  Test in an isolated GNOME Shell session'

build:
	@$(PYTHON) scripts/build.py

deb:
	@$(PYTHON) scripts/build-deb.py

install:
	@$(PYTHON) scripts/build.py --install

uninstall:
	@$(PYTHON) scripts/uninstall.py

uninstall-all:
	@$(PYTHON) scripts/uninstall.py --all

test:
	gjs -m tests/model.test.js
	gjs -m tests/schedule.test.js
	gjs -m tests/storage.test.js
	gjs -m tests/timer.test.js
	gjs -m tests/time-selection.test.js
	gjs -m tests/quick-parse.test.js
	gjs -m tests/clipboard-parse.test.js
	gjs -m tests/today.test.js

test-shell: build
	@$(PYTHON) tests/shell.test.py
