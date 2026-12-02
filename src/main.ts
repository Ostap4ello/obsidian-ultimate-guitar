import { Plugin } from "obsidian";
import { SearchModal } from "./search-modals";
import { UltimateGuitarSettingTab } from "./settings";
import { SONG_FILE_EXTENSION, SONG_VIEW_TYPE, UltimateGuitarSongView } from "./song-view";
import type { UltimateGuitarSettings } from "./types";

const DEFAULT_SETTINGS: UltimateGuitarSettings = {
    songFolder: "Ultimate Guitar",
    defaultBpm: 100,
    soundEnabled: true,
    vibrationEnabled: true,
    bpmBySource: {},
};

export default class UltimateGuitarPlugin extends Plugin {
    settings: UltimateGuitarSettings = DEFAULT_SETTINGS;

    async onload(): Promise<void> {
        await this.loadSettings();
        this.addSettingTab(new UltimateGuitarSettingTab(this.app, this));
        this.registerView(SONG_VIEW_TYPE, (leaf) => new UltimateGuitarSongView(leaf, this));
        this.registerExtensions([SONG_FILE_EXTENSION], SONG_VIEW_TYPE);

        const ribbonIcon = this.addRibbonIcon("music", "Search Ultimate Guitar", () => {
            new SearchModal(this.app, this).open();
        });
        this.app.workspace.onLayoutReady(() => {
            const ribbon = ribbonIcon.parentElement;
            if (ribbon) ribbon.appendChild(ribbonIcon);
        });

        this.addCommand({
            id: "search-ultimate-guitar",
            name: "Search Ultimate Guitar",
            callback: () => new SearchModal(this.app, this).open(),
        });
    }

    async loadSettings(): Promise<void> {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
    }
}
