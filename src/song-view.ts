import { ButtonComponent, Menu, Modal, Notice, TextFileView, TFile, WorkspaceLeaf } from "obsidian";
import { SongRenderer } from "./renderer";
import { parseSongFile } from "./song-format";
import type { UltimateGuitarPluginHost } from "./types";

export const SONG_FILE_EXTENSION = "ugs";
export const SONG_VIEW_TYPE = "ultimate-guitar-song";

export class UltimateGuitarSongView extends TextFileView {
    private renderer?: SongRenderer;
    private editorEl?: HTMLTextAreaElement;
    private editSessionSnapshot?: string;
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
            this.editSessionSnapshot = undefined;
        }
        this.data = data;
        if (this.editorEl) this.editorEl.value = data;
        this.renderDocument();
    }

    clear(): void {
        this.renderer?.dispose();
        this.renderer = undefined;
        this.editorEl = undefined;
        this.editSessionSnapshot = undefined;
        this.isEditing = false;
        this.data = "";
        this.contentEl.empty();
        this.contentEl.removeClass("ug-raw-editor-view");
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
                    this.editSessionSnapshot = this.data;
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
        this.contentEl.removeClass("ug-raw-editor-view");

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
        this.contentEl.addClass("ug-raw-editor-view");
        const toolbar = this.contentEl.createDiv({ cls: "ug-song-source-toolbar" });
        new ButtonComponent(toolbar).setButtonText("Reset").onClick(() => {
            this.confirmReset();
        });
        new ButtonComponent(toolbar)
            .setButtonText("Done editing")
            .setCta()
            .onClick(() => {
                void this.finishEditing().catch((error: unknown) => {
                    new Notice(
                        error instanceof Error
                            ? `Unable to save song file: ${error.message}`
                            : "Unable to save song file.",
                    );
                });
            });

        const editor = this.contentEl.createEl("textarea", {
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
        editor.setSelectionRange(0, 0);
        editor.focus();
    }

    private confirmReset(): void {
        const modal = new Modal(this.app);
        modal.titleEl.setText("Reset raw edits?");
        modal.contentEl.createEl("p", {
            text: "Discard edits made in this session and restore the contents from when editing began?",
        });
        const actions = modal.contentEl.createDiv({ cls: "ug-raw-editor-confirm-actions" });
        new ButtonComponent(actions).setButtonText("Cancel").onClick(() => modal.close());
        new ButtonComponent(actions)
            .setButtonText("Reset")
            .setCta()
            .onClick(() => {
                modal.close();
                void this.resetEditor().catch((error: unknown) => {
                    new Notice(
                        error instanceof Error
                            ? `Unable to reset song file: ${error.message}`
                            : "Unable to reset song file.",
                    );
                });
            });
        modal.open();
    }

    private async resetEditor(): Promise<void> {
        if (this.editSessionSnapshot === undefined || !this.editorEl) return;
        this.data = this.editSessionSnapshot;
        this.editorEl.value = this.editSessionSnapshot;
        this.editorEl.setSelectionRange(0, 0);
        this.editorEl.focus();
        await this.save();
    }

    private async finishEditing(): Promise<void> {
        await this.save();
        this.editorEl = undefined;
        this.editSessionSnapshot = undefined;
        this.isEditing = false;
        this.renderDocument();
    }
}
