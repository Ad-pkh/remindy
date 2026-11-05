# Remindy

Remindy is a lightweight GNOME Shell extension that keeps reminders, timers, and focus sessions close at hand. Add a reminder from your top panel, see it alongside your calendar, and get notified when it is due.

## Features

- **Reminders:** Add notes, dates, and times; edit, pin, search, complete, or snooze reminders.
- **Repeats:** Schedule daily, weekly, weekday, monthly, or custom-day reminders.
- **Notifications:** See persistent due reminders with sound and actions to complete or snooze.
- **Calendar:** See scheduled reminders in the GNOME top-panel calendar.
- **Today and focus:** Check what's coming up and start a focus timer from a reminder.
- **Timer and stopwatch:** Keep track of time from the top panel.
- **Quick add:** Type phrases like `Review PR in 30 min` to suggest a date and time.
- **Clipboard suggestions:** Copy a message containing `remind` or `reminder` and review a suggested reminder before saving it.

## Availability

Remindy is currently verified on **GNOME Shell 46**, including Ubuntu 24.04 LTS. It requires a GNOME Shell session.

Install Remindy on Ubuntu 24.04 from the [Remindy PPA](https://launchpad.net/~adarsha-pokharel/+archive/ubuntu/remindy):

```sh
sudo add-apt-repository ppa:adarsha-pokharel/remindy
sudo apt update
sudo apt install gnome-shell-extension-remindy
```

After installation, enable **Remindy** in the Extensions app. You may need to log out and back in first. To remove the package, run `sudo apt remove gnome-shell-extension-remindy`; your saved reminders and settings remain in your account.

### Install from source

With Python 3, `gnome-extensions`, and `glib-compile-schemas` installed, run this from the project directory:

```sh
make install
```

Log out and back in, then enable **Remindy** in the Extensions app if needed. To remove this per-user installation while keeping your reminders, run `make uninstall` from the project directory. To remove it and permanently delete saved Remindy data and settings, run `make uninstall-all`.

If you switch from a per-user installation to the Ubuntu package, run `make uninstall` first so the old copy does not take precedence. Your reminders will be kept.

## Getting started

Click the Remindy icon in the top panel, enter a title, and choose a date and time. Add an optional note, select a repeat schedule if needed, and save. A reminder without a date acts as a to-do and does not send a notification.

You can also enter supported time phrases directly into the title field:

```text
Review PR in 30 min
Standup tomorrow 9am
Monkey type 3:10 pm
Meeting 30 Dec at 2pm
```

Review the suggested title and time before saving. A time without a date means today if it is still ahead, otherwise tomorrow. Quick add recognizes a limited set of English patterns; clock times require AM or PM.

### Clipboard suggestions

Clipboard suggestions are enabled by default and can be turned off in **Settings → Clipboard and timers**. While your session is unlocked, Remindy reads newly copied text locally and looks for `remind` or `reminder`. For example:

```text
Remind me to review PR in 30 min
10 am standup remind
Remind use antigravity after 20 days at 12 pm
```

Remindy offers **Approve**, **Review**, or **Dismiss**; it never saves a clipboard suggestion without your action. It records the copied text in the note as the source, but cannot identify the application it came from. Check the suggested date and time: the parser supports selected English patterns, not every possible phrase.

## How reminders work

Timed reminders appear as persistent GNOME notifications with **Complete** and **Snooze** actions. Due notifications use GNOME's critical priority, so they can appear over full-screen applications and bypass Do Not Disturb. Remindy checks for due reminders while the session is active and can notify you after you return from sleep or unlock; it cannot wake your laptop.

Scheduled reminders appear in the top-panel calendar. This is a display integration: reminders are not synchronized to GNOME Calendar or a remote calendar account.

Countdown and stopwatch state lasts while the extension is enabled in the current session. It resets when you log out or disable the extension.

## Privacy and data

Reminders are stored locally in plain text at `$XDG_DATA_HOME/remindy/reminders.json`, usually `~/.local/share/remindy/reminders.json`. If you save a clipboard suggestion, its note includes the copied text. Removing the extension normally keeps your saved data.

## Development

Run `make test` for the automated model, scheduling, storage, timer, and parser checks. Run `make test-shell` to exercise the extension in an isolated GNOME Shell session.

## License

Remindy is available under the [MIT License](LICENSE).
