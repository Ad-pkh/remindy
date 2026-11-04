export const SHORTCUT_KEY = 'remindy-toggle';

export function validShortcut(values) {
    if (!Array.isArray(values) || values.length !== 1 || typeof values[0] !== 'string')
        return false;
    const accelerator = values[0];
    const key = accelerator.replace(/<[^>]*>/g, '');
    return /<(?:Control|Ctrl|Primary|Alt|Super|Meta|Hyper)>/i.test(accelerator) &&
        key.length > 0 && !/^(?:Shift|Control|Alt|Super|Meta|Hyper)_[LR]$/i.test(key);
}

export class ShortcutManager {
    constructor(settings, backend, activate, onChanged = () => {}) {
        this._settings = settings;
        this._backend = backend;
        this._activate = activate;
        this._onChanged = onChanged;
        this._active = false;
        this._registered = false;
        this._signal = 0;
        this._serial = 0;
        this._state = 'disabled';
        this._error = null;
    }

    start() {
        if (this._active)
            return;
        this._active = true;
        try {
            if (!this._signal)
                this._signal = this._settings.connect(`changed::${SHORTCUT_KEY}`, () => this._apply());
            this._apply();
        } catch {
            this._state = 'unavailable';
            this._error = 'shortcut-read-error';
            this._onChanged();
        }
    }

    _remove() {
        this._serial++;
        try {
            if (this._registered)
                this._backend.remove();
            return true;
        } catch {
            this._error = 'shortcut-remove-error';
            return false;
        } finally {
            this._registered = false;
        }
    }

    _apply() {
        if (!this._remove()) {
            this._state = 'unavailable';
            this._onChanged();
            return;
        }
        this._error = null;
        if (!this._active) {
            this._state = 'disabled';
            return;
        }
        let keys;
        try {
            keys = this._settings.get_strv(SHORTCUT_KEY);
        } catch {
            this._state = 'unavailable';
            this._error = 'shortcut-read-error';
            this._onChanged();
            return;
        }
        try {
            if (Array.isArray(keys) && keys.length === 0) {
                this._state = 'unset';
            } else if (!validShortcut(keys)) {
                this._state = 'unavailable';
                this._error = 'shortcut-invalid';
            } else {
                const serial = this._serial;
                this._registered = this._backend.add(() => {
                    if (this._active && this._registered && this._serial === serial)
                        this._activate();
                });
                this._state = this._registered ? 'enabled' : 'unavailable';
                this._error = this._registered ? null : 'shortcut-register-error';
            }
        } catch {
            this._state = 'unavailable';
            this._error = 'shortcut-register-error';
        }
        this._onChanged();
    }

    suspend() {
        this._active = false;
        this._remove();
        this._state = 'disabled';
        this._error = null;
    }

    destroy() {
        this.suspend();
        if (this._signal)
            this._settings.disconnect(this._signal);
        this._signal = 0;
        this._settings = this._activate = this._onChanged = null;
    }

    getDiagnostics() {
        return Object.freeze({state: this._state, lastErrorCategory: this._error});
    }
}
