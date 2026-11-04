import GLib from 'gi://GLib';
import St from 'gi://St';
import {TimerModel, StopwatchModel, formatDuration} from './timer-model.js';
import {verticalBox} from './shell-compat.js';

export class Timers {
    constructor(onFinished, onTimerChanged = () => {}, onStopwatchChanged = () => {}, settings = null) {
        this._onFinished = onFinished;
        this._settings = settings;
        this._onTimerChanged = onTimerChanged;
        this._onStopwatchChanged = onStopwatchChanged;
        this._timer = new TimerModel();
        this._stopwatch = new StopwatchModel();
        this._focus = null;
        this.actor = verticalBox({style_class: 'reminder-timers'});
        this._toggle = this._button(this.actor, 'Timer & stopwatch ▸', () => {
            this._body.visible = !this._body.visible;
            this._toggle.label = this._body.visible ? 'Timer & stopwatch ▾' : 'Timer & stopwatch ▸';
        });
        this._body = verticalBox({visible: false, style_class: 'reminder-timers'});
        this.actor.add_child(this._body);
        const timerRow = new St.BoxLayout({style_class: 'reminder-actions'});
        this._body.add_child(timerRow);
        this._minutes = new St.Entry({hint_text: 'Minutes', accessible_name: 'Timer minutes', can_focus: true, style_class: 'reminder-time'});
        timerRow.add_child(this._minutes);
        this._timerLabel = new St.Label({text: '00:00:00', y_align: 2});
        timerRow.add_child(this._timerLabel);
        this._timerButton = this._button(timerRow, 'Start timer', () => this._toggleTimer());
        this._button(timerRow, 'Reset', () => { this._timer.reset(); this._focus = null; this._render(); });
        const presets = new St.BoxLayout({style_class: 'reminder-actions'});
        this._body.add_child(presets);
        for (const [label, key, fallback] of [['Focus', 'focus-minutes', 25], ['Short break', 'short-break-minutes', 5], ['Long break', 'long-break-minutes', 15]]) {
            this._button(presets, label, () => {
                if (this._timer.running || this._timer.remaining > 0) {
                    this._status.text = 'Reset the current timer before starting a preset.';
                    return;
                }
                this._minutes.set_text(String(this._settings?.get_int(key) ?? fallback));
                this._toggleTimer();
            });
        }
        const stopwatchRow = new St.BoxLayout({style_class: 'reminder-actions'});
        this._body.add_child(stopwatchRow);
        stopwatchRow.add_child(new St.Label({text: 'Stopwatch', y_align: 2}));
        this._stopwatchLabel = new St.Label({text: '00:00:00', y_align: 2});
        stopwatchRow.add_child(this._stopwatchLabel);
        this._stopwatchButton = this._button(stopwatchRow, 'Start', () => {
            if (this._stopwatch.running) this._stopwatch.pause(); else this._stopwatch.start();
            this._render();
        });
        this._button(stopwatchRow, 'Reset', () => { this._stopwatch.reset(); this._render(); });
        this._status = new St.Label({text: '', style_class: 'reminder-status'});
        this._body.add_child(this._status);
        this._ticker = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            if (this._timer.tick()) {
                const focus = this._focus;
                this._focus = null;
                this._status.text = focus ? 'Focus session finished.' : 'Timer finished.';
                this._onFinished(focus);
            }
            this._render();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _button(parent, label, callback) {
        const button = new St.Button({label, reactive: true, can_focus: true, style_class: 'button'});
        button.connect('clicked', callback);
        parent.add_child(button);
        return button;
    }

    startFocus(item) {
        if (this._timer.running || this._timer.remaining > 0) return false;
        const minutes = this._settings?.get_int('focus-minutes') ?? 25;
        this._minutes.set_text(String(minutes));
        this._focus = {id: item.id, due: item.due, title: item.title, repeat: item.repeat ?? 'none',
            repeatInterval: item.repeatInterval ?? 1, repeatUntil: item.repeatUntil ?? '',
            repeatAnchor: item.repeatAnchor ?? 0, snoozeUntil: item.snoozeUntil ?? 0};
        this._timer.start(minutes * 60000);
        this._status.text = '';
        this._render();
        return true;
    }

    _toggleTimer() {
        if (this._timer.running) this._timer.pause();
        else if (this._timer.remaining > 0) this._timer.resume();
        else {
            const value = this._minutes.get_text().trim();
            const minutes = Number(value);
            if (!/^\d+$/.test(value) || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 10080) {
                this._status.text = 'Enter a whole number of minutes from 1 to 10080.';
                return;
            }
            this._focus = null;
            this._timer.start(minutes * 60000);
        }
        this._status.text = '';
        this._render();
    }

    _render() {
        this._timerLabel.text = formatDuration(Math.ceil(this._timer.remaining / 1000) * 1000);
        this._onTimerChanged({remaining: this._timer.remaining, running: this._timer.running, text: this._timerLabel.text, focus: this._focus});
        this._timerButton.label = this._timer.running ? 'Pause' : this._timer.remaining > 0 ? 'Resume' : 'Start timer';
        this._stopwatchLabel.text = formatDuration(this._stopwatch.value());
        this._onStopwatchChanged({visible: this._stopwatch.hasStarted, running: this._stopwatch.running, text: this._stopwatchLabel.text});
        this._stopwatchButton.label = this._stopwatch.running ? 'Pause' : this._stopwatch.value() > 0 ? 'Resume' : 'Start';
    }

    destroy() {
        if (this._ticker) GLib.source_remove(this._ticker);
        this._ticker = 0;
    }
}
