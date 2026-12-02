import { App, ButtonComponent, Modal, Notice, Setting, TFile, TFolder } from "obsidian";
import type {
    SearchResult,
    SongData,
    UltimateGuitarPluginHost,
    UltimateGuitarSettings,
} from "./types";
import { fetchSong, searchUltimateGuitar } from "./search-ultimate-guitar";
import { formatStats } from "./search-utils";
import { serializeSongFile } from "./song-format";
import { sanitizeFileName } from "./utils";
import { SongRenderer } from "./renderer";

type ModalScreen = "search" | "preview";

export class SearchModal extends Modal {
    private readonly plugin: UltimateGuitarPluginHost;
    private screen: ModalScreen = "search";
    private query = "";
    private results: SearchResult[] = [];
    private resultsEl!: HTMLElement;
    private searchTimer?: number;
    private searchSequence = 0;
    private previewSequence = 0;
    private renderer?: SongRenderer;

    constructor(app: App, plugin: UltimateGuitarPluginHost) {
        super(app);
        this.plugin = plugin;
        this.modalEl.addClass("ug-search-modal");
    }

    onOpen(): void {
        this.renderSearchScreen();
    }

    onClose(): void {
        this.cancelPendingSearch();
        this.previewSequence += 1;
        this.renderer?.dispose();
    }

    private renderSearchScreen(): void {
        this.screen = "search";
        this.previewSequence += 1;
        this.renderer?.dispose();
        this.renderer = undefined;
        this.contentEl.empty();
        this.titleEl.setText("Search Ultimate Guitar");
        const searchSetting = new Setting(this.contentEl).setName("Song or artist");
        searchSetting.settingEl.addClass("ug-search-setting");
        searchSetting.addText((text) => {
            text.setValue(this.query);
            text.inputEl.focus();
            text.setPlaceholder("Type song name or paste Ultimate Guitar link");
            text.onChange((value) => this.updateQuery(value));
        });
        this.resultsEl = this.contentEl.createDiv({ cls: "ug-search-results" });
        this.renderResults();
    }

    private updateQuery(value: string): void {
        this.query = value.trim();
        this.cancelPendingSearch();
        if (this.query.length < 2) {
            this.results = [];
            this.renderResults();
            return;
        }
        this.results = [];
        this.resultsEl.empty();
        this.searchTimer = window.setTimeout(() => {
            this.searchTimer = undefined;
            void this.search(this.query);
        }, 400);
    }

    private cancelPendingSearch(): void {
        this.searchSequence += 1;
        if (this.searchTimer) {
            window.clearTimeout(this.searchTimer);
            this.searchTimer = undefined;
        }
    }

    private async search(query: string): Promise<void> {
        const sequence = ++this.searchSequence;
        this.resultsEl.empty();
        this.resultsEl.createEl("p", { text: "Searching..." });
        try {
            const results = await searchUltimateGuitar(query);
            if (sequence !== this.searchSequence || this.screen !== "search") return;
            this.results = results;
            this.renderResults();
        } catch (error) {
            if (sequence !== this.searchSequence || this.screen !== "search") return;
            this.results = [];
            this.resultsEl.empty();
            this.resultsEl.createEl("p", {
                text: error instanceof Error ? error.message : "Search failed.",
            });
        }
    }

    private renderResults(): void {
        this.resultsEl.empty();
        if (this.query.length < 2) return;
        if (!this.results.length) {
            this.resultsEl.createEl("p", {
                text: `No results found for "${this.query}". Try another search.`,
            });
            return;
        }
        for (const result of this.results) this.renderResult(result);
    }

    private renderResult(result: SearchResult): void {
        const item = this.resultsEl.createDiv({ cls: "ug-search-result" });
        item.setAttribute("role", "button");
        item.setAttribute("tabindex", "0");
        item.setAttribute("aria-label", `Preview ${result.title} by ${result.artist}`);
        item.addEventListener("click", (event) => {
            if (event.target instanceof Element && event.target.closest("button")) return;
            void this.showPreview(result);
        });
        item.addEventListener("keydown", (event) => {
            if (event.target instanceof Element && event.target.closest("button")) return;
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            void this.showPreview(result);
        });
        const info = item.createDiv({ cls: "ug-search-result-info" });
        info.createDiv({ cls: "ug-search-result-title", text: result.title });
        info.createDiv({ cls: "ug-search-result-meta", text: `${result.artist} · ${result.type}` });
        if (result.rating !== undefined || result.views !== undefined) {
            info.createDiv({ cls: "ug-search-result-meta", text: formatStats(result) });
        }
        const importButton = new ButtonComponent(item)
            .setButtonText("Import")
            .setCta()
            .onClick(() => {
                void this.importResult(result);
            });
        importButton.buttonEl.addEventListener("click", (event) => event.stopPropagation());
    }

    private async showPreview(result: SearchResult): Promise<void> {
        this.cancelPendingSearch();
        this.screen = "preview";
        const sequence = ++this.previewSequence;
        this.renderer?.dispose();
        this.renderer = undefined;
        this.contentEl.empty();
        this.titleEl.setText("Preview Ultimate Guitar song");

        const actions = this.contentEl.createDiv({ cls: "ug-preview-actions" });
        new ButtonComponent(actions).setButtonText("Back to search").onClick(() => {
            this.renderSearchScreen();
        });
        const preview = this.contentEl.createDiv({ cls: "ug-preview-content" });
        preview.createEl("p", { text: "Loading preview..." });

        try {
            const song = await fetchSong(result);
            if (sequence !== this.previewSequence || this.screen !== "preview") return;
            this.renderPreview(result, song, actions, preview);
        } catch (error) {
            if (sequence !== this.previewSequence || this.screen !== "preview") return;
            preview.empty();
            preview.createEl("p", {
                text: error instanceof Error ? error.message : "Unable to load preview.",
            });
        }
    }

    private renderPreview(
        result: SearchResult,
        song: SongData,
        actions: HTMLElement,
        preview: HTMLElement,
    ): void {
        preview.empty();
        const stats = formatStats(song);
        if (stats) preview.createEl("p", { cls: "ug-search-result-meta", text: stats });
        const songContainer = preview.createDiv({ cls: "ug-song-preview-container" });
        this.renderer = new SongRenderer(songContainer, song, this.plugin, {
            showMetronome: false,
        });
        this.renderer.render();
        new ButtonComponent(actions)
            .setButtonText("Import to vault")
            .setCta()
            .onClick(() => {
                void this.importResult(result, song);
            });
    }

    private async importResult(result: SearchResult, song?: SongData): Promise<void> {
        try {
            await importSong(this.app, this.plugin.settings, result, song);
            this.close();
        } catch (error) {
            new Notice(error instanceof Error ? error.message : "Import failed.");
        }
    }
}

async function importSong(
    app: App,
    settings: UltimateGuitarSettings,
    result: SearchResult,
    fetchedSong?: SongData,
): Promise<void> {
    const song = fetchedSong ?? (await fetchSong(result));
    const configuredFolder = settings.songFolder.trim().replace(/^\/+|\/+$/g, "");
    const folder = configuredFolder || "Ultimate Guitar";
    await ensureFolder(app, folder);
    const path = getUniqueSongPath(app, folder, `${song.artist} - ${song.title}`);
    const data = serializeSongFile({ ...song, bpm: song.bpm ?? settings.defaultBpm });
    await app.vault.create(path, data);
    new Notice(`Imported ${path}`);
}

function getUniqueSongPath(app: App, folder: string, name: string): string {
    const baseName = sanitizeFileName(name);
    let suffix = 1;
    let path = `${folder}/${baseName}.ugs`;
    while (app.vault.getAbstractFileByPath(path) instanceof TFile) {
        suffix += 1;
        path = `${folder}/${baseName} ${suffix}.ugs`;
    }
    return path;
}

async function ensureFolder(app: App, path: string): Promise<void> {
    const parts = path.split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
        current = current ? `${current}/${part}` : part;
        if (!(app.vault.getAbstractFileByPath(current) instanceof TFolder)) {
            await app.vault.createFolder(current);
        }
    }
}
