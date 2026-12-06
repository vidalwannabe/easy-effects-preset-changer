// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {PresetButton, PresetIndicator} from './indicator.js';

// The extension: it adds the indicator to Quick Settings, or a button to
// the top bar when the preferences say so, and swaps them when that
// preference changes.
export default class PresetChangerExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._settings.connectObject('changed::top-bar-button', () => this._rebuild(), this);
        this._rebuild();
    }

    disable() {
        this._settings.disconnectObject(this);
        this._settings = null;
        this._indicator?.destroy();
        this._indicator = null;
    }

    _rebuild() {
        this._indicator?.destroy();
        if (this._settings.get_boolean('top-bar-button')) {
            this._indicator = new PresetButton(this._settings);
            Main.panel.addToStatusArea(this.uuid, this._indicator);
        } else {
            this._indicator = new PresetIndicator(this._settings);
            Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
        }
    }
}
