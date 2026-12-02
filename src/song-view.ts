import { Menu, Notice, TextFileView, TFile, WorkspaceLeaf } from "obsidian";
import { SongRenderer } from "./renderer";
import { parseSongFile } from "./song-format";
import type { UltimateGuitarPluginHost } from "./types";

export const SONG_FILE_EXTENSION = "ugs";
export const SONG_VIEW_TYPE = "ultimate-guitar-song";

export class UltimateGuitarSongView extends TextFileView {
    private renderer?: SongRenderer;
    private editorEl?: HTMLTextAreaElement;
    private isEditing = false;

    constructor(
        leaf: WorkspaceLeaf,
        private readonly plugin: UltimateGuitarPluginHost,
    ) {
        super(leaf);
    }

    getViewType(): string {
        return SONG_VIEW_TYPE;
    }

    getDisplayText(): string {
        return this.file?.basename ?? "Ultimate Guitar song";
    }

    getIcon(): string {
        return "music";
    }

    getViewData(): string {
        return this.editorEl?.value ?? this.data;
    }

    setViewData(data: string, clear: boolean): void {
        if (clear) {
            this.isEditing = false;
            this.editorEl = undefined;
        }
        this.data = data;
        if (this.editorEl) this.editorEl.value = data;
        this.renderDocument();
    }

    clear(): void {
        this.renderer?.dispose();
        this.renderer = undefined;
        this.editorEl = undefined;
        this.isEditing = false;
        this.data = "";
        this.contentEl.empty();
    }

    async onOpen(): Promise<void> {
        this.contentEl.addClass("ug-whole-song-view");
    }

    onPaneMenu(menu: Menu): void {
        if (this.isEditing) return;
        menu.addItem((item) => {
            item.setTitle("Edit raw file")
                .setIcon("pencil")
                .onClick(() => {
                    this.isEditing = true;
                    this.renderDocument();
                });
        });
    }

    async onUnloadFile(file: TFile): Promise<void> {
        try {
            await super.onUnloadFile(file);
        } finally {
            this.renderer?.dispose();
            this.renderer = undefined;
        }
    }

    private renderDocument(): void {
        this.renderer?.dispose();
        this.renderer = undefined;
        this.contentEl.empty();

        if (this.isEditing) {
            this.renderEditor();
            return;
        }

        try {
            const song = parseSongFile(this.data);
            this.renderer = new SongRenderer(this.contentEl, song, this.plugin);
            this.renderer.render();
        } catch (error) {
            this.contentEl.createEl("p", {
                text: error instanceof Error ? error.message : "Unable to read this .ugs file.",
            });
        }
    }

    private renderEditor(): void {
        const editorContainer = this.contentEl.createDiv({
            cls: "ug-song-source-editor-container",
        });
        const editor = editorContainer.createEl("textarea", {
            cls: "ug-song-source-editor",
            attr: {
                "aria-label": "Raw .ugs song file",
                spellcheck: "false",
            },
        });
        editor.value = this.data;
        editor.oninput = () => {
            this.data = editor.value;
            this.requestSave();
        };
        this.editorEl = editor;
        const done = editorContainer.createEl("button", { text: "Done editing" });
        done.onclick = () => {
            void this.finishEditing().catch((error: unknown) => {
                new Notice(
                    error instanceof Error
                        ? `Unable to save song file: ${error.message}`
                        : "Unable to save song file.",
                );
            });
        };
        editor.focus();
    }

    private async finishEditing(): Promise<void> {
        await this.save();
        this.editorEl = undefined;
        this.isEditing = false;
        this.renderDocument();
    }
}
