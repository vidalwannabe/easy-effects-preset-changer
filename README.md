# Easy Effects Preset Changer

GNOME Shell extension (GNOME 48) that controls [Easy Effects](https://github.com/wwmm/easyeffects) 7 from Quick Settings or its own top bar button.

## Features

- **Toggle**: starts Easy Effects in the background or quits it.
- **Presets**: load output and input presets, with the current one checked.
- **Apps**: turn effects off for each app playing or recording sound.
- **Switches**: bypass, process all outputs and inputs, pause when silent.
- **Live updates** while the menu is open, and a top bar icon while bypass is on.
- **Preferences**: choose where the menu shows and which options it lists.

## Credits

`icons/easyeffects-symbolic.svg` is the symbolic icon of [Easy Effects](https://github.com/wwmm/easyeffects), by Wellington Wallace and contributors, licensed under GPL-3.0-or-later. Licensed under the GPL-2.0 (see COPYING).

## Install from source

```bash
git clone https://github.com/vidalwannabe/easy-effects-preset-changer.git \
  ~/.local/share/gnome-shell/extensions/easy-effects-preset-changer@vidalwannabe.github.io
glib-compile-schemas ~/.local/share/gnome-shell/extensions/easy-effects-preset-changer@vidalwannabe.github.io/schemas
```

Log out and back in, then enable it in Extensions or with:

```bash
gnome-extensions enable easy-effects-preset-changer@vidalwannabe.github.io
```
