# Easy Effects Preset Changer

GNOME Shell extension (GNOME 48) that controls [Easy Effects](https://github.com/wwmm/easyeffects) from Quick Settings or the top bar.

## Features

- **Toggle** that starts and quits Easy Effects.
- **Presets**: pick the output and input preset.
- **Apps**: turn effects off per app, for apps playing or recording sound.
- **Switches** for global bypass, process all outputs, process all inputs and pause when silent.
- **Top bar button** in place of the Quick Settings toggle, if you prefer.
- The preferences choose which lists and switches the menu shows.

It uses the Easy Effects command line client, so it needs Easy Effects 7 installed natively.

## Credits and license

`icons/easyeffects-symbolic.svg` is the symbolic icon of Easy Effects, by Wellington Wallace and contributors, licensed under GPL-3.0-or-later. Licensed under the GPL-2.0 (see COPYING).

## Install from source

```bash
git clone https://github.com/vidalwannabe/easy-effects-preset-changer.git ~/.local/share/gnome-shell/extensions/easy-effects-preset-changer@vidalwannabe.github.io
glib-compile-schemas ~/.local/share/gnome-shell/extensions/easy-effects-preset-changer@vidalwannabe.github.io/schemas
```

Log out and back in, then enable it in Extensions or with:

```bash
gnome-extensions enable easy-effects-preset-changer@vidalwannabe.github.io
```
