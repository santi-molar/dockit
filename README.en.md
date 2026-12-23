# Dockit

<img src="marca/logo.png" alt="dockit" width="206">

[Español](README.md) · **English**

Turn an old tablet or phone into a dashboard for your Windows PC. Free and open source.

![Dockit's Home on a tablet: shortcuts, weather, PC status and player](capturas/en/inicio.png)

## What it does

- **Music:** controls whatever is playing on the PC, in any app, and shows lyrics in time with the song.
- **Mixer:** a separate volume for each program.
- **PC status:** CPU, GPU and RAM usage and, if you install that part, temperatures. It can also shut the PC down and turn on Game mode.
- **Shortcuts:** opens programs, websites and keyboard shortcuts on the PC.
- **Alerts:** shows Windows notifications.
- **Docki, the mascot:** changes with what’s happening on the PC, delivers alerts in each app’s color and tells you if the connection drops. You can hide it.
- **Widgets:** weather, pomodoro, notes with text, lists, photos and drawings (make them on the PC, or press Alt + Shift + N from any program, and tick off tasks on the device), Spotify and Claude Code (it tells you when a chat has finished or is waiting for you). You choose which ones to show and where, separately for the tablet and the phone: it can even be a full screen of shortcuts.

Everything is set up on the PC. The device only displays and controls, so an old one is enough.

| | |
|---|---|
| ![Home with the Spotify, pomodoro, Claude and PC widgets](capturas/en/widgets.png) | ![Synced lyrics](capturas/en/letra.png) |
| ![Spotify screen with playlists](capturas/en/spotify.png) | ![Arranging Home from the PC](capturas/en/pc.png) |

*The songs, playlists and chats in these screenshots are made up.*

## What you need

- A PC with 64-bit Windows 10 (version 1903 or later) or 11.
- A tablet or phone with Chrome 84 or later. The Dockit app for the device is optional and needs Android 6 or later.
- A USB cable, or both on the same WiFi network.

## Installation

1. Download `Dockit-Setup` from the [releases page](https://github.com/santi-molar/dockit/releases/latest) and open it. It doesn't need administrator rights unless you choose to install temperature readings.
2. The installer isn't signed, so Windows may show “Windows protected your PC”. To continue, choose **More info** and then **Run anyway**. Only do this if you downloaded it from this page.
3. In the Dockit window, go to **Devices** and follow the steps to connect yours by cable or WiFi.

## Optional connections

| Connection | What it adds | What it needs |
|---|---|---|
| **Spotify** | Search, playlists, queue and devices | A free app you create in Spotify's developer dashboard. The account that owns the app needs Premium |
| **Made For You** (experimental) | Discover Weekly and daily mixes | A separate authorization. **It uses a private Spotify API, goes against Spotify's terms and may stop working** |
| **Discord** | Microphone, deafen, leave channel and soundboard | A free app you create in Discord's developer portal |

All three are off by default. You connect them under **Connections**, in the PC window, which explains each step.

## Privacy

Dockit has no servers of its own and collects no statistics. Your data stays on your PC, in `%APPDATA%\Dockit`. Over WiFi, devices are paired with a code and the connection is encrypted.

It connects to the internet only for these:

- **Open-Meteo:** weather and city search.
- **LRCLIB:** lyrics. It receives the song's title, artist, album and length.
- **GitHub:** at startup and once a day, to check for a new version, and to download it if you install it. You can pause it in General.
- **The websites you add as shortcuts:** to download their icons.
- **Spotify and Discord:** only if you connect them.
- **Microsoft:** during installation, only if Windows is missing WebView2.

The Claude Code widget reads the name, folder and status of open chats on your PC. While the widget is in place, paired devices can see that data.

The notes you write are stored on your PC. Paired devices can read them and tick off tasks.

## Development

How to run it from source, test it and build the installer (in Spanish): [DESARROLLO.md](DESARROLLO.md).

## License

GPL-3.0: see [LICENSE](LICENSE). Third-party programs, libraries and icons are listed in [TERCEROS.md](TERCEROS.md).

Dockit is an independent project. It is not affiliated with or endorsed by Anthropic, Discord, Microsoft or Spotify. Their names and logos belong to each of them. The mascot in the Claude widget belongs to Anthropic.
