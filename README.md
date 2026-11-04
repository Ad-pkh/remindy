# Remindy

A lightweight GNOME Shell extension for Linux. Keep reminders on your laptop, see them in the top-panel calendar, and use a countdown timer or stopwatch while you work.

Remindy is currently verified on GNOME Shell 46. It can be used on distributions that provide that GNOME Shell version; it requires a GNOME Shell session.

- Create and organize local reminders, including repeating schedules and persistent due notifications.
- Capture reminders with keyboard shortcuts or opt-in-per-message clipboard suggestions.
- See scheduled reminders in GNOME’s calendar panel.
- Use a countdown, stopwatch, focus sessions, and a Today view from the top panel.

## Install or update

Check your GNOME Shell version with `gnome-shell --version`. From the project directory, run:

```sh
make install
```

Log out and back in to load the installed code. If necessary, enable **Remindy** in the Extensions app. The build requires Python 3, `gnome-extensions`, and `glib-compile-schemas`.

To build the extension ZIP without installing it, run `make build`. The ZIP is created in `dist/`.

To uninstall the extension for your user, run:

```sh
make uninstall
```

This removes the installed extension but keeps your saved reminders, settings, and project directory.

To also permanently delete the saved reminder file and reset Remindy settings, run:

```sh
make uninstall-all
```

The project directory and any unrelated files in the reminder data directory are kept. Log out and back in if the panel icon still appears.

## Create and manage reminders

Click the Remindy icon in the top panel. Enter a title and, optionally, a note. Choose **Today**, **Tomorrow**, or **Choose date…**, then type the hour and minute and select AM or PM. In the calendar, click a day or select **Use highlighted date**. A reminder without a date is a to-do and does not send a notification.

Use **Complete**, **Edit**, or **Delete** on a reminder. Completed one-time reminders can be restored. **Pin** keeps an active reminder at the top. If a title or note contains an HTTP(S) address, **Open link** opens the first link.

The list groups reminders by pinned, overdue, today, upcoming, no date, and completed. Use **Search titles and notes** to filter the list without changing your saved reminders; **Clear** shows the full list again. Search ignores capitalization. The panel shows the number of overdue reminders, including items hidden by search.

## Today and focus

The Today view at the top shows the next future scheduled reminder, the overdue count, the current focus session, and the number of reminders completed today. Snoozed reminders use their snoozed time for these counts. The completed count is based on the most recent completion recorded for each reminder, including a repeating reminder; old completions made before this feature are not available, and deleted reminders are not counted.

Choose **Start focus** on an active reminder to start the configured Focus preset. The title and remaining time appear in Today, and the countdown appears in the panel. Pause or reset it under **Timer & stopwatch**. A current running or paused timer must be reset before starting another focus session. When it ends, choose **Complete** or **Keep working** on the notification. Keep working closes the notification and leaves the reminder active. If the reminder's schedule changed or it was completed while the timer ran, the notification will not complete a different occurrence.

## Quick add

Set a shortcut under **Settings → Keyboard shortcut**. It opens the popup and focuses the title field. You can type a title with a supported time phrase, for example:

- `Review PR in 30 min`
- `Take a break in 2 hours`
- `Standup tomorrow 9am`
- `Call Alex today at 4:30pm`
- `Meeting 30 Dec at 2pm`
- `Meeting 2pm on 30 Dec`

Press **Enter** or **Add reminder** to fill the detected title and time. Review them, then choose **Add reminder** again to save. A `remind` trigger is not required when typing directly into the app.

Quick add uses a limited set of English patterns rather than general language understanding. Relative minutes and hours use `in`; calendar-day phrases such as `after 20 days at 12 pm` are also supported. Clock times require AM or PM. You can always choose a date and time manually.

## Clipboard suggestions

Clipboard suggestions are enabled by default. While your session is unlocked, the extension reads newly copied text locally and looks for the word **`remind`** or **`reminder`**, regardless of capitalization. A matching message offers a suggestion; it never saves a reminder automatically.

Examples include:

- `Remind me to review PR in 30 min`
- `After 30 min PR review remind`
- `Remind me to eat at 1 min`
- `Remind me at 1 pm for meeting`
- `10 am standup remind`
- `Movie 10 Jan, 4pm remind`
- `Dentist remind 15 Dec 2027 at 2:30pm`
- `Remind renew liscence after 20 days at 12 pm`

The notification shows the detected title and time. Choose **Approve** to save a complete suggestion immediately, **Review** to edit it before saving, or **Dismiss** to discard it. If the time is missing or unclear, use **Review** to complete the schedule. When reviewing while another form is open, the original draft is kept; choose **Return to draft**, or save the suggestion, to return to it. Copying unrelated text does not remove a pending suggestion.

Expressions such as `after 20 days at 12 pm` use the date 20 calendar days from today and the stated time. Without a stated time, the current local time is used, rounded up to the next minute when needed. For a clock time without a date, the app suggests today if the time is still ahead, otherwise tomorrow. A date without a year uses its next occurrence. If the date or time is missing, invalid, or unclear, the app offers a draft for you to complete. The parser recognizes a limited set of English phrases; check the result before saving.

The note is filled with **Source: clipboard** and the copied text. The app cannot identify which application supplied it. If you save the reminder, that note is stored locally in plain text. Disable clipboard suggestions under **Settings → Clipboard and timers**.

## Notifications and repeats

Timed reminders show a persistent GNOME notification banner with the reminder title, scheduled time, note, sound, and **Complete** and **Snooze 15 minutes** actions. It stays on screen until completed or snoozed; closing it without either action causes the reminder to reappear. If several reminders are due, GNOME displays their banners one at a time and keeps the others in the notification panel. Popup controls also offer 5-minute, 15-minute, and 1-hour snooze choices.

The extension checks for due reminders at startup and approximately every 30 seconds while the GNOME session is active. A reminder missed during sleep, lock, or logout can notify you after you return and unlock. The extension cannot wake the laptop. Persistent due reminders use GNOME’s critical notification priority, so they can appear over full-screen applications and bypass Do Not Disturb. The extension’s desktop notification setting controls whether reminder alerts are enabled; GNOME sound settings still affect sound.

The repeat button offers daily, weekly, weekdays, monthly, and custom intervals of 1–365 days. Repeats require a date and time; weekday repeats must start on a weekday. An optional end date uses `YYYY-MM-DD` and is inclusive. Monthly reminders on the 29th–31st use the last day of shorter months, then return to the original day when possible.

Completing a repeating reminder advances it to its next scheduled time in the future, skipping missed occurrences. Snoozing delays the current alert without changing its repeat schedule.

## GNOME calendar

Active timed reminders appear in the top-bar date-menu calendar alongside existing events. Repeating reminders appear on future dates up to their optional end date. Completing or deleting a reminder removes its displayed occurrences; snoozing leaves the original calendar schedule in place. Undated reminders are not shown there.

This is a GNOME Shell display integration. It does not synchronize reminders to GNOME Calendar or a remote calendar account. Edit reminders from the Remindy popup.

## Timer and stopwatch

Open **Timer & stopwatch** in the popup. Set a countdown in whole minutes, up to seven days, then start, pause, resume, or reset it. A finished countdown sends a desktop notification with sound. Focus, Short break, and Long break presets start a timer; adjust their durations under **Settings → Clipboard and timers**.

The stopwatch can also be started, paused, resumed, and reset. Both displays appear in the top panel while running or paused; a reset hides the corresponding display, and the countdown hides when finished.

Time spent asleep counts, and a finished timer alerts after the laptop wakes. Timer and stopwatch state lasts only while the extension is enabled in the current session; it resets on logout or when the extension is disabled.

## Data and testing

Reminders are stored in plain text at `$XDG_DATA_HOME/remindy/reminders.json`, normally `~/.local/share/remindy/reminders.json`. The extension reports load and save failures and does not automatically overwrite data it cannot read. Removing the extension does not remove this file.

Run `make test` for the model, scheduling, storage, timer, and parser checks. Run `make test-shell` to exercise the interface and extension lifecycle in an isolated GNOME Shell session. The automated checks do not replace testing physical sleep and resume or everyday use on your desktop.

## License

Remindy is available under the [MIT License](LICENSE).
