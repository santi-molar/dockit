# Dockit

<img src="marca/logo.png" alt="dockit" width="206">

[Español](README.md) · **English**

Turn an old tablet or phone into a dashboard for your Windows or, in beta, Linux PC. Free and open source.

![Dockit's Home on a tablet: shortcuts, weather, notes, PC status, the mate, pomodoro and player](capturas/en/inicio.png)

## What it does

- **Music:** controls whatever is playing on the PC, in any app, and shows lyrics in time with the song.
- **Mixer:** a separate volume for each program.
- **PC status:** CPU, GPU and RAM usage and, if you install that part, temperatures. It can also shut the PC down. Over a cable, the device’s screen turns off when you lock, sleep or shut down the PC, and turns back on when you return.
- **Shortcuts:** opens programs, websites and keyboard shortcuts on the PC.
- **Remote control:** use the device as a mouse and keyboard for the PC, with shortcuts such as copy, paste or switch windows. While it’s in use, the PC shows a notice and you can stop it from there.
- **Alerts:** shows the PC’s notifications.
- **Widgets:** weather, pomodoro, notes with text, lists, photos and drawings (make them on the PC, or press Alt + Shift + N from any program, and tick off tasks on the device), Spotify, a mate gourd and Claude Code (how each chat is going and how many tokens you use; if you want, allow or deny what it asks for from the device). Home is a grid: on the PC you see the device’s screen and drag each widget and shortcut into place, in the size you want, separately for the tablet and the phone. You can also hide the bars.

Everything is set up on the PC. The device only displays and controls, so an old one is enough.

| | |
|---|---|
| ![Home with the Spotify, Claude, notes, PC and weather widgets](capturas/en/widgets.png) | ![Synced lyrics](capturas/en/letra.png) |
| ![Spotify screen with playlists](capturas/en/spotify.png) | ![Arranging Home from the PC](capturas/en/pc.png) |
| ![Remote control: touchpad, mouse buttons, shortcuts and arrow keys](capturas/en/control.png) | |

*The songs, playlists and chats in these screenshots are made up.*

## What you need

- A 64-bit PC with Windows 10 (version 1903 or later) or 11, or with Linux (beta): Ubuntu 24.04, Debian 13 or a distribution from around then or newer.
- A tablet or phone with Chrome 84 or later. The Dockit app for the device is optional and needs Android 6 or later; Android 5 is experimental: it hasn’t been tested on a real device yet.
- A USB cable, or both on the same WiFi network.

## Installation

### Windows

1. Download `Dockit-Setup` from the [releases page](https://github.com/santi-molar/dockit/releases/latest) and open it. It doesn't need administrator rights unless you choose to install temperature readings.
2. The installer isn't signed, so Windows may show “Windows protected your PC”. To continue, choose **More info** and then **Run anyway**. Only do this if you downloaded it from this page.
3. In the Dockit window, go to **Devices** and follow the steps to connect yours by cable or WiFi.

This video shows how to connect it, by WiFi and by cable (1:45, no sound, in Spanish):

https://github.com/user-attachments/assets/bf881f3e-f327-40aa-a125-85f8b48a34d9

### Linux (beta)

This is the first version for Linux and it may have bugs: [tell us what you find](https://github.com/santi-molar/dockit/issues). Download the file from the [releases page](https://github.com/santi-molar/dockit/releases):

| Distribution | File | How to install it |
|---|---|---|
| Debian, Ubuntu, Mint | `.deb` | `sudo apt install ./dockit_*_amd64.deb` |
| Others | `.tar.xz` | Extract it and run `./instalar.sh`. It goes in your home folder, no password needed. It requires WebKitGTK 6.0 |

Then open Dockit from your apps and follow the steps under **Devices**. Connecting by cable requires `adb` (package `adb` or `android-tools`).

It works on KDE Plasma, GNOME and Xfce. Some things depend on the desktop:

- **Remote control and keyboard shortcuts:** on GNOME and KDE with Wayland, the system asks for your permission the first time.
- **GNOME:** to see the tray icon you need the [AppIndicator](https://extensions.gnome.org/extension/615/appindicator-support/) extension. With Wayland, Dockit's windows can't choose their position or stay on top.
- **Alerts:** you see the ones that arrive while Dockit is open.

## Optional connections

| Connection | What it adds | What it needs |
|---|---|---|
| **Spotify** | Search, playlists, queue and devices | A free app you create in Spotify's developer dashboard. The account that owns the app needs Premium |
| **Made For You** (experimental) | Discover Weekly and daily mixes | A separate authorization. **It uses a private Spotify API, goes against Spotify's terms and may stop working** |
| **Discord** | Microphone, deafen, leave channel, soundboard and, on the tablet, the people in the channel with their volume | A free app you create in Discord's developer portal |

All three are off by default. You connect them under **Connections**, in the PC window, which explains each step.

## Privacy

Dockit has no servers of its own and collects no statistics. Your data stays on your PC: in `%APPDATA%\Dockit` or, on Linux, in `~/.local/share/dockit`. Over WiFi, devices are paired with a code and the connection is encrypted. To use remote control over WiFi, each one also needs your permission.

It connects to the internet only for these:

- **Open-Meteo:** weather and city search.
- **LRCLIB:** lyrics. It receives the song's title, artist, album and length.
- **GitHub:** at startup and once a day, to check for a new version, and to download it if you install it. You can pause it in General.
- **The websites you add as shortcuts:** to download their icons.
- **Spotify and Discord:** only if you connect them.
- **Microsoft:** during installation, only if Windows is missing WebView2.

The Claude Code widget reads the name, folder and status of open chats on your PC. Everything else is off by default and is turned on in **Connections**: “Details and usage” also reads your conversations; “What’s left of your plan” asks Claude Code every 5 minutes, without sending messages; and permissions, alerts and “Ask it to continue” add Dockit to your Claude Code settings (`settings.json`). While the widget is in place, paired devices can see that data; to answer over WiFi, each one needs your permission.

The notes you write are stored on your PC. Paired devices can read them and tick off tasks.

## Development

How to run it from source, test it and build the installer (in Spanish): [DESARROLLO.md](DESARROLLO.md).

## License

GPL-3.0: see [LICENSE](LICENSE). Third-party programs, libraries and icons are listed in [TERCEROS.md](TERCEROS.md).

Dockit is an independent project. It is not affiliated with or endorsed by Anthropic, Discord, Microsoft or Spotify. Their names and logos belong to each of them. The mascot in the Claude widget belongs to Anthropic.
