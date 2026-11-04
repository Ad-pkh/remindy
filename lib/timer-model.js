export class TimerModel {
    constructor(now = () => Date.now()) {
        this._now = now;
        this.reset();
    }

    start(durationMs) {
        if (!Number.isFinite(durationMs) || durationMs <= 0) return false;
        this.remaining = durationMs;
        this.deadline = this._now() + durationMs;
        this.running = true;
        return true;
    }

    pause() {
        if (!this.running) return;
        this.remaining = Math.max(0, this.deadline - this._now());
        this.running = false;
    }

    resume() {
        if (this.running || this.remaining <= 0) return false;
        this.deadline = this._now() + this.remaining;
        this.running = true;
        return true;
    }

    tick() {
        if (!this.running) return false;
        this.remaining = Math.max(0, this.deadline - this._now());
        if (this.remaining > 0) return false;
        this.running = false;
        return true;
    }

    reset() { this.running = false; this.remaining = 0; this.deadline = 0; }
}

export class StopwatchModel {
    constructor(now = () => Date.now()) { this._now = now; this.reset(); }
    start() {
        if (this.running) return;
        this.started = this._now();
        this.hasStarted = true;
        this.running = true;
    }
    pause() {
        if (!this.running) return;
        this.elapsed = this.value();
        this.running = false;
    }
    value() { return this.elapsed + (this.running ? Math.max(0, this._now() - this.started) : 0); }
    reset() { this.running = false; this.elapsed = 0; this.started = 0; this.hasStarted = false; }
}

export function formatDuration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const seconds = total % 60;
    const pad = value => String(value).padStart(2, '0');
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}
