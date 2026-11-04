export const MAX_CAPTURE_BYTES = 16_384;

const TEXT_FORMATS = ['text/plain;charset=utf-8', 'UTF8_STRING', 'text/plain'];

export function emptyDiagnostics() {
    return {
        state: 'disabled',
        eventsSeen: 0,
        capturesAccepted: 0,
        retainedBytes: 0,
        pendingReads: 0,
        observationConnections: 0,
        lastOutcome: 'disabled',
        lastErrorCategory: null,
    };
}

// This module contains no GNOME imports so its asynchronous rules can be tested
// independently of a desktop. The backend owns native signals and transfers.
export class ClipboardMonitor {
    #sample = null;

    constructor(backend, {onIdle = () => {}, onCaptured = () => {}, onChanged = () => {}} = {}) {
        this._backend = backend;
        this._onIdle = onIdle;
        this._onCaptured = onCaptured;
        this._onChanged = onChanged;
        this._enabled = false;
        this._activation = 0;
        this._sequence = 0;
        this._disconnect = null;
        this._active = null;
        this._pending = null;
        this._diagnostics = emptyDiagnostics();
    }

    start() {
        if (this._enabled)
            return;

        this._enabled = true;
        this._activation++;
        this.#sample = null;
        this._pending = null;
        this._diagnostics = {...emptyDiagnostics(), state: 'recording', lastOutcome: 'waiting'};

        try {
            const activation = this._activation;
            this._disconnect = this._backend.subscribe((type, hasOwner) => {
                if (activation === this._activation)
                    this._changed(type, hasOwner);
            });
        } catch {
            this._enabled = false;
            this._activation++;
            this._diagnostics.state = 'disabled';
            this._diagnostics.lastOutcome = 'read-error';
            this._diagnostics.lastErrorCategory = 'subscribe-error';
            if (!this._active)
                this._onIdle();
            throw new Error('Clipboard observation could not start');
        }
    }

    stop() {
        if (!this._enabled)
            return;

        this._enabled = false;
        this._activation++;
        this._sequence++;
        this._pending = null;
        this.#sample = null;
        this._diagnostics = emptyDiagnostics();
        const disconnect = this._disconnect;
        this._disconnect = null;
        try {
            disconnect?.();
        } finally {
            this._cancelActive();
            if (!this._active)
                this._onIdle();
        }
    }

    getDiagnostics() {
        return Object.freeze({
            ...this._diagnostics,
            pendingReads: this._active ? 1 : 0,
            observationConnections: this._disconnect ? 1 : 0,
        });
    }

    matchesCapturedText(expected) {
        return typeof expected === 'string' && this.#sample !== null && this.#sample === expected;
    }

    invalidatePending() {
        this._sequence++;
        this._pending = null;
        this._cancelActive();
    }

    forget(text = null, outcome = 'cleared') {
        this.invalidatePending();
        if (text === null || this.#sample === text) {
            this.#sample = null;
            this._diagnostics.retainedBytes = 0;
        }
        this._diagnostics.lastOutcome = outcome;
        this._diagnostics.lastErrorCategory = null;
        this._onChanged();
    }

    _changed(type, hasOwner) {
        if (!this._enabled || type !== this._backend.clipboardType)
            return;

        this._sequence++;
        this._diagnostics.eventsSeen++;
        this._diagnostics.lastOutcome = 'pending';
        this._diagnostics.lastErrorCategory = null;
        this._pending = {sequence: this._sequence, hasOwner};
        this._cancelActive();
        this._pump();
        this._onChanged();
    }

    _cancelActive() {
        try {
            this._active?.cancel?.();
        } catch {
            // Never expose a backend error payload, which could contain text.
            if (this._enabled) {
                this._diagnostics.lastOutcome = 'read-error';
                this._diagnostics.lastErrorCategory = 'read-error';
            }
        }
    }

    _pump() {
        if (!this._enabled || this._active || !this._pending)
            return;

        const pending = this._pending;
        this._pending = null;
        if (!pending.hasOwner) {
            this._diagnostics.lastOutcome = 'empty';
            return;
        }

        let format;
        try {
            const offered = this._backend.getMimeTypes();
            format = TEXT_FORMATS.find(candidate => offered.includes(candidate));
        } catch {
            this._diagnostics.lastOutcome = 'read-error';
            this._diagnostics.lastErrorCategory = 'read-error';
            return;
        }
        if (!format) {
            this._diagnostics.lastOutcome = 'unsupported';
            return;
        }

        const request = {activation: this._activation, sequence: pending.sequence, cancel: null};
        this._active = request;
        this._read(request, format);
    }

    _isCurrent(request) {
        return this._enabled && request.activation === this._activation &&
            request.sequence === this._sequence;
    }

    async _read(request, format) {
        try {
            const operation = this._backend.read(format, MAX_CAPTURE_BYTES + 1);
            request.cancel = () => operation.cancel();
            if (!this._isCurrent(request))
                request.cancel();
            const bytes = await operation.promise;
            if (!this._isCurrent(request))
                return;
            if (!(bytes instanceof Uint8Array))
                throw new Error('Invalid transfer result');
            if (bytes.byteLength > MAX_CAPTURE_BYTES) {
                this._diagnostics.lastOutcome = 'oversize';
                return;
            }
            if (bytes.byteLength === 0) {
                this._diagnostics.lastOutcome = 'empty';
                return;
            }

            let text;
            try {
                // A sentinel keeps a leading BOM inside the text, preserving it
                // consistently across the GJS and Node TextDecoder implementations.
                const input = new Uint8Array(bytes.byteLength + 1);
                input[0] = 0x20;
                input.set(bytes, 1);
                text = new TextDecoder('utf-8', {fatal: true}).decode(input).slice(1);
            } catch {
                this._diagnostics.lastOutcome = 'invalid-utf8';
                return;
            }
            this.#sample = null;
            this._diagnostics.retainedBytes = 0;
            this._diagnostics.capturesAccepted++;
            this._diagnostics.lastOutcome = 'accepted';
            this._diagnostics.lastErrorCategory = null;
            this._onCaptured(text);
        } catch {
            if (this._isCurrent(request)) {
                this._diagnostics.lastOutcome = 'read-error';
                this._diagnostics.lastErrorCategory = 'read-error';
            }
        } finally {
            this._active = null;
            this._pump();
            this._onChanged();
            if (!this._enabled && !this._active)
                this._onIdle();
        }
    }
}
