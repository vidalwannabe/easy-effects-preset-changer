// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {QuickMenuToggle, SystemIndicator} from 'resource:///org/gnome/shell/ui/quickSettings.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';

import * as EasyEffects from './easyeffects.js';

// Bundled so the icon also shows when Easy Effects is a Flatpak.
const ICON = Gio.FileIcon.new(Gio.File.new_for_uri(import.meta.url)
    .get_parent().resolve_relative_path('icons/easyeffects-symbolic.svg'));
const DESKTOP_FILE = 'com.github.wwmm.easyeffects.desktop';

// Switches bound to Easy Effects settings: [key, label, the setting of
// this extension that shows it].
const SETTING_SWITCHES = [
    ['process-all-outputs', 'Process all outputs', 'show-process-all-outputs'],
    ['process-all-inputs', 'Process all inputs', 'show-process-all-inputs'],
    ['inactivity-timer-enable', 'Pause when silent', 'show-pause-when-silent'],
];

// Easy Effects settings that change when its presets or bypass change,
// from this menu, its window or its command line client.
const STATE_KEYS = ['bypass', 'last-loaded-output-preset', 'last-loaded-input-preset'];

// Apps that record only to show the input level, as GNOME's own
// microphone indicator skips them.
const LEVEL_METER_APPS = ['org.gnome.VolumeControl', 'org.PulseAudio.pavucontrol'];

// The top bar button icon is dimmed while the effects are off.
const DIMMED_OPACITY = 128;

// A collapsible menu section with a status text before its arrow.
const SectionItem = GObject.registerClass(
class SectionItem extends PopupMenu.PopupSubMenuMenuItem {
    _init(text) {
        super._init(text);
        this._status = new St.Label({
            style_class: 'popup-status-menu-item',
            y_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.insert_child_below(this._status, this._triangleBin);
    }

    setStatus(text) {
        this._status.text = text;
    }
});

// The menu contents, shared by the Quick Settings toggle and the top bar
// button: collapsible lists of the presets and of the apps playing or
// recording, switches for the global bypass and some Easy Effects
// settings, and an item to open the Easy Effects window. The preferences
// pick which of those show. It follows Easy Effects and the apps as they
// change, also while the menu is open, and reports the state of Easy
// Effects in its properties for the toggle or button to show.
const PresetMenu = GObject.registerClass({
    Properties: {
        'running': GObject.ParamSpec.boolean('running', null, null,
            GObject.ParamFlags.READABLE, false),
        'bypassed': GObject.ParamSpec.boolean('bypassed', null, null,
            GObject.ParamFlags.READABLE, false),
        // The names of the active presets, empty when unknown.
        'output': GObject.ParamSpec.string('output', null, null,
            GObject.ParamFlags.READABLE, ''),
        'input': GObject.ParamSpec.string('input', null, null,
            GObject.ParamFlags.READABLE, ''),
    },
}, class PresetMenu extends GObject.Object {
    _init(menu, prefs) {
        super._init();

        this._menu = menu;
        this._prefs = prefs;
        this._settings = EasyEffects.getSettings(EasyEffects.SCHEMA);
        this._outputSettings = EasyEffects.getSettings(EasyEffects.OUTPUTS_SCHEMA);
        this._inputSettings = EasyEffects.getSettings(EasyEffects.INPUTS_SCHEMA);

        // Everything but the open item only shows while Easy Effects runs.
        this._runningSection = new PopupMenu.PopupMenuSection();
        menu.addMenuItem(this._runningSection);

        this._outputItem = new SectionItem('Output');
        this._inputItem = new SectionItem('Input');
        this._appsItem = new SectionItem('Apps');
        this._sectionItems = [this._outputItem, this._inputItem, this._appsItem];
        this._sectionItems.forEach(item => this._runningSection.addMenuItem(item));
        if (this._outputSettings && this._inputSettings)
            prefs.bind('show-apps', this._appsItem, 'visible', Gio.SettingsBindFlags.GET);
        else
            this._appsItem.visible = false;

        // Picking an item keeps the menu open: GNOME closes it from the
        // itemActivated() of the menu holding the item.
        for (const section of [this._runningSection, ...this._sectionItems.map(item => item.menu)])
            section.itemActivated = () => {};

        const switchesSeparator = new PopupMenu.PopupSeparatorMenuItem();
        this._runningSection.addMenuItem(switchesSeparator);
        this._bypassItem = new PopupMenu.PopupSwitchMenuItem('Bypass', false);
        this._bypassItem.connect('toggled', (_item, state) => this._setBypassed(state));
        this._runningSection.addMenuItem(this._bypassItem);
        const switches = [[this._bypassItem, 'show-bypass']];
        if (this._settings) {
            for (const [key, label, showKey] of SETTING_SWITCHES) {
                const item = new PopupMenu.PopupSwitchMenuItem(label, false);
                this._settings.bind(key, item, 'state', Gio.SettingsBindFlags.DEFAULT);
                this._runningSection.addMenuItem(item);
                switches.push([item, showKey]);
            }
        }

        // Outside the section, as it also starts Easy Effects when stopped.
        this._openSeparator = new PopupMenu.PopupSeparatorMenuItem();
        menu.addMenuItem(this._openSeparator);
        menu.addSettingsAction('Open Easy Effects', DESKTOP_FILE);

        // The separator above the switches only shows with one of them.
        const syncSeparator = () => {
            switchesSeparator.visible = switches.some(([item]) => item.visible);
        };
        for (const [item, showKey] of switches) {
            prefs.bind(showKey, item, 'visible', Gio.SettingsBindFlags.GET);
            item.connect('notify::visible', syncSeparator);
        }
        syncSeparator();

        menu.connect('open-state-changed', (_menu, open) => {
            // Collapsed again on close, so each opening starts collapsed.
            if (open)
                this._refresh();
            else
                this._sectionItems.forEach(item => item.menu.close(false));
        });

        // Changes made elsewhere: in Easy Effects, which also keeps the
        // properties current with the menu closed, and in the apps playing
        // or recording.
        this._settings?.connectObject(
            ...STATE_KEYS.flatMap(key => [`changed::${key}`, () => this._refresh()]), this);
        Volume.getMixerControl().connectObject(
            'stream-added', () => this._appsChanged(),
            'stream-removed', () => this._appsChanged(), this);
        prefs.connectObject('changed::show-recording-apps', () => this._appsChanged(), this);

        this._running = false;
        this._bypassed = false;
        this._output = '';
        this._input = '';
        this._watchId = Gio.bus_watch_name(Gio.BusType.SESSION,
            EasyEffects.BUS_NAME, Gio.BusNameWatcherFlags.NONE,
            () => this._setRunning(true),
            () => this._setRunning(false));
    }

    get running() {
        return this._running;
    }

    get bypassed() {
        return this._bypassed;
    }

    get output() {
        return this._output;
    }

    get input() {
        return this._input;
    }

    // Starts Easy Effects in the background, or quits it.
    setRunning(running) {
        if (running === this._running)
            return;
        if (running)
            EasyEffects.startService();
        else
            EasyEffects.quit();
    }

    // Called by the toggle or button when it is destroyed.
    destroy() {
        Gio.bus_unwatch_name(this._watchId);
        this._settings?.disconnectObject(this);
        Volume.getMixerControl().disconnectObject(this);
        this._prefs.disconnectObject(this);
    }

    _set(name, value) {
        if (this[`_${name}`] === value)
            return;
        this[`_${name}`] = value;
        this.notify(name);
    }

    _setRunning(running) {
        this._set('running', running);
        this._runningSection.actor.visible = running;
        this._openSeparator.visible = running;
        this._refresh();
    }

    async _setBypassed(bypassed) {
        // setToggleState() in _refresh() also emits 'toggled'.
        if (!this._running || bypassed === this._bypassed)
            return;
        this._set('bypassed', bypassed);
        await EasyEffects.setBypassed(bypassed);
        this._refresh();
    }

    async _refresh() {
        if (!this._running) {
            this._set('bypassed', false);
            this._set('output', '');
            this._set('input', '');
            return;
        }

        try {
            const [presets, active, bypassed] = await Promise.all([
                EasyEffects.getPresets(),
                EasyEffects.getActivePresets(),
                EasyEffects.isBypassed(),
            ]);
            this._set('bypassed', bypassed);
            this._set('output', active.output ?? '');
            this._set('input', active.input ?? '');
            this._bypassItem.setToggleState(bypassed);
            this._fillPresets(this._outputItem, presets.output, active.output);
            this._fillPresets(this._inputItem, presets.input, active.input);
            this._fillApps();
        } catch (e) {
            logError(e, 'Easy Effects Preset Changer');
        }
    }

    _fillPresets(sectionItem, names, activeName) {
        sectionItem.setStatus(activeName);
        sectionItem.menu.removeAll();
        sectionItem.setSensitive(names.length > 0);

        for (const name of names) {
            const item = new PopupMenu.PopupMenuItem(name);
            item.setOrnament(name === activeName
                ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            item.connect('activate', async () => {
                await EasyEffects.loadPreset(name);
                this._refresh();
            });
            sectionItem.menu.addMenuItem(item);
        }
    }

    // The apps list is only seen with the menu open, which refills it.
    _appsChanged() {
        if (this._running && this._menu.isOpen)
            this._fillApps();
    }

    // Lists the apps playing, and the apps recording when the preferences
    // say so, one switch each: turning it off adds the app to the Easy
    // Effects blocklist of its kind, so its sound skips the effects.
    _fillApps() {
        if (!this._outputSettings || !this._inputSettings)
            return;

        const mixer = Volume.getMixerControl();
        const groups = [['Playing', mixer.get_sink_inputs(), this._outputSettings]];
        if (this._prefs.get_boolean('show-recording-apps')) {
            const recording = mixer.get_source_outputs()
                .filter(stream => !LEVEL_METER_APPS.includes(stream.get_application_id()));
            groups.push(['Recording', recording, this._inputSettings]);
        }

        this._appsItem.menu.removeAll();
        const counts = [];
        for (const [label, streams, settings] of groups) {
            const apps = appsOf(streams);
            if (apps.size === 0)
                continue;
            counts.push(`${apps.size} ${label.toLowerCase()}`);
            if (groups.length > 1)
                this._appsItem.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(label));

            const blocklist = settings.get_strv('blocklist');
            for (const [id, stream] of apps) {
                const name = stream.get_name();
                const blocked = blocklist.includes(id) || blocklist.includes(name);
                const item = new PopupMenu.PopupSwitchMenuItem(name, !blocked);
                item.insert_child_at_index(new St.Icon({
                    style_class: 'popup-menu-icon',
                    icon_name: stream.get_icon_name() || 'application-x-executable-symbolic',
                }), 0);
                item.connect('toggled', (_item, state) => setAppBlocked(settings, id, name, !state));
                this._appsItem.menu.addMenuItem(item);
            }
        }

        this._appsItem.setStatus(counts.join(' · ') ||
            (groups.length > 1 ? 'No apps' : 'Nothing playing'));
        this._appsItem.setSensitive(counts.length > 0);
    }
});

// The apps of some mixer streams, one stream each, by app id (or name).
function appsOf(streams) {
    const apps = new Map();
    for (const stream of streams) {
        if (stream.is_event_stream)
            continue;
        const name = stream.get_name();
        const id = stream.get_application_id() || name;
        if (name && !apps.has(id))
            apps.set(id, stream);
    }
    return apps;
}

function setAppBlocked(settings, id, name, blocked) {
    const blocklist = settings.get_strv('blocklist')
        .filter(entry => entry !== id && entry !== name);
    if (blocked)
        blocklist.push(id);
    settings.set_strv('blocklist', blocklist);
}

// The Quick Settings toggle, with the menu above. It is checked while
// Easy Effects runs; clicking it starts Easy Effects in the background,
// or quits it when already running.
const PresetToggle = GObject.registerClass(
class PresetToggle extends QuickMenuToggle {
    _init(prefs) {
        super._init({
            title: 'Easy Effects',
            gicon: ICON,
        });

        this.presetMenu = new PresetMenu(this.menu, prefs);
        this.presetMenu.connect('notify', () => this._sync());
        this.connect('clicked', () => this.presetMenu.setRunning(!this.presetMenu.running));
        // Also when the Shell destroys the toggle itself, as on logout.
        this.connect('destroy', () => this.presetMenu.destroy());
        this._sync();
    }

    _sync() {
        const {running, bypassed, output, input} = this.presetMenu;
        this.checked = running;
        if (!running) {
            this.subtitle = 'Not running';
            this.menu.setHeader(ICON, 'Easy Effects', 'Not running');
        } else {
            this.subtitle = (bypassed ? 'Bypassed' : output) || null;
            this.menu.setHeader(ICON, 'Easy Effects', bypassed ? 'Bypassed'
                : [output, input].filter(name => name).join(' · '));
        }
    }
});

// Adds the toggle to Quick Settings, and an icon to the top bar shown
// while the global bypass is on.
export const PresetIndicator = GObject.registerClass(
class PresetIndicator extends SystemIndicator {
    _init(prefs) {
        super._init();

        const toggle = new PresetToggle(prefs);
        this.quickSettingsItems.push(toggle);

        this._bypassIcon = this._addIndicator();
        this._bypassIcon.gicon = ICON;
        toggle.presetMenu.bind_property('bypassed', this._bypassIcon, 'visible',
            GObject.BindingFlags.SYNC_CREATE);
    }

    destroy() {
        this.quickSettingsItems.forEach(item => item.destroy());
        super.destroy();
    }
});

// The top bar button, used instead of Quick Settings when the preferences
// say so. Its icon always shows, dimmed while Easy Effects is stopped or
// bypassed. Its menu starts with a switch that starts or quits Easy
// Effects, then has the menu above.
export const PresetButton = GObject.registerClass(
class PresetButton extends PanelMenu.Button {
    _init(prefs) {
        super._init(0.5, 'Easy Effects');

        this._icon = new St.Icon({gicon: ICON, style_class: 'system-status-icon'});
        this.add_child(this._icon);

        // In its own section, so switching keeps the menu open.
        const header = new PopupMenu.PopupMenuSection();
        header.itemActivated = () => {};
        this.menu.addMenuItem(header);
        this._runningItem = new PopupMenu.PopupSwitchMenuItem('Easy Effects', false);
        this._runningItem.insert_child_at_index(new St.Icon({
            style_class: 'popup-menu-icon',
            gicon: ICON,
        }), 0);
        this._runningItem.connect('toggled', (_item, state) => this.presetMenu.setRunning(state));
        header.addMenuItem(this._runningItem);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this.presetMenu = new PresetMenu(this.menu, prefs);
        this.presetMenu.connect('notify', () => this._sync());
        this.connect('destroy', () => this.presetMenu.destroy());
        this._sync();
    }

    _sync() {
        const {running, bypassed} = this.presetMenu;
        // setToggleState() emits 'toggled', which setRunning() ignores
        // as nothing changes.
        this._runningItem.setToggleState(running);
        this._icon.opacity = running && !bypassed ? 255 : DIMMED_OPACITY;
    }
});
