import { Notice, setIcon } from "obsidian";
import type { SongData, UltimateGuitarPluginHost } from "./types";
import { clamp } from "./utils";
import { transposeChord } from "./song-transposition";

interface SongRendererOptions {
    showMetronome?: boolean;
}

export class SongRenderer {
    private metronome?: Metronome;
    private scaleChangeListener?: (event: Event) => void;

    constructor(
        private readonly containerEl: HTMLElement,
        private readonly song: SongData,
        private readonly plugin: UltimateGuitarPluginHost,
        private readonly options: SongRendererOptions = {},
    ) {}

    render(): void {
        const root = this.containerEl.createDiv({ cls: "ug-song" });
        const stage = root.createDiv({ cls: "ug-song-stage" });
        const display = stage.createDiv({ cls: "ug-song-display" });
        const header = display.createDiv({ cls: "ug-song-header" });
        const titleRow = header.createDiv({ cls: "ug-song-title-row" });
        titleRow.createEl("h2", { cls: "ug-song-title", text: this.song.title });
        if (this.song.key) {
            titleRow.createEl("span", { cls: "ug-song-key", text: this.song.key });
        }
        header.createEl("span", {
            cls: "ug-song-author",
            text: `${this.song.artist} · ${this.song.type}`,
        });
        const toolbar = display.createDiv({ cls: "ug-song-toolbar" });
        const content = display.createDiv({ cls: "ug-song-content" });
        let textOnly = false;
        let transposeOffset = normalizeTransposeOffset(
            this.plugin.settings.transposeBySource[this.song.sourceUrl],
        );
        const renderContent = () => {
            const scrollTop = stage.scrollTop;
            content.empty();
            for (const line of this.song.content.split("\n")) {
                renderSongLine(content, line, transposeOffset, this.song.key);
            }
            if (textOnly) applyTextOnlyMode(content, true);
            stage.scrollTop = scrollTop;
        };
        renderContent();

        const textToggle = toolbar.createDiv({ cls: "ug-mode-switch" });
        const chordsButton = textToggle.createEl("button", {
            cls: "ug-mode-option is-selected",
            text: "Chords",
        });
        const textButton = textToggle.createEl("button", {
            cls: "ug-mode-option",
            text: "Text only",
        });
        chordsButton.setAttribute("aria-pressed", "true");
        textButton.setAttribute("aria-pressed", "false");
        const setTextOnly = (textOnly: boolean) => {
            root.classList.toggle("ug-text-only-mode", textOnly);
            content.classList.toggle("ug-text-only", textOnly);
            applyTextOnlyMode(content, textOnly);
            chordsButton.classList.toggle("is-selected", !textOnly);
            textButton.classList.toggle("is-selected", textOnly);
            chordsButton.setAttribute("aria-pressed", String(!textOnly));
            textButton.setAttribute("aria-pressed", String(textOnly));
        };
        chordsButton.onclick = () => setTextOnly(false);
        textButton.onclick = () => setTextOnly(true);

        const floatingControls = root.createDiv({ cls: "ug-song-floating-controls" });
        const transposeControl = createExpandableControl(
            floatingControls,
            "ug-transpose-control",
            "music",
            "Transpose controls",
        );
        createControlButton(transposeControl.panel, "Transpose down one semitone", "-", () =>
            setTransposeOffset(transposeOffset - 1),
        );
        const transposeValue = createControlButton(
            transposeControl.panel,
            "Reset transposition",
            "0",
            () => setTransposeOffset(0),
        );
        transposeValue.addClass("ug-control-value");
        createControlButton(transposeControl.panel, "Transpose up one semitone", "+", () =>
            setTransposeOffset(transposeOffset + 1),
        );
        const updateTransposeValue = () => {
            transposeValue.setText(formatTransposeOffset(transposeOffset));
            transposeValue.setAttribute(
                "aria-label",
                transposeOffset
                    ? `Reset transposition from ${formatTransposeOffset(transposeOffset)}`
                    : "Transposition is zero",
            );
        };
        const setTransposeOffset = (value: number) => {
            transposeOffset = normalizeTransposeOffset(value);
            if (transposeOffset) {
                this.plugin.settings.transposeBySource[this.song.sourceUrl] = transposeOffset;
            } else {
                delete this.plugin.settings.transposeBySource[this.song.sourceUrl];
            }
            updateTransposeValue();
            renderContent();
            persistSettings(this.plugin, "Unable to save song transposition.");
        };
        updateTransposeValue();

        const scaleControl = createExpandableControl(
            floatingControls,
            "ug-scale-control",
            "zoom-in",
            "Song scale controls",
        );
        let scale = normalizeSongScale(this.plugin.settings.songScale);
        const scaleDown = createControlButton(scaleControl.panel, "Decrease song scale", "-", () =>
            changeScale(scale - 5),
        );
        const scaleValue = createControlButton(
            scaleControl.panel,
            "Reset song scale to 100%",
            `${scale}%`,
            () => changeScale(100),
        );
        scaleValue.addClass("ug-control-value");
        const scaleUp = createControlButton(scaleControl.panel, "Increase song scale", "+", () =>
            changeScale(scale + 5),
        );
        const updateScale = (value: number) => {
            scale = normalizeSongScale(value);
            display.style.setProperty("--ug-song-scale", String(scale / 100));
            scaleValue.setText(`${scale}%`);
            scaleDown.disabled = scale <= 75;
            scaleUp.disabled = scale >= 150;
        };
        const changeScale = (value: number) => {
            this.plugin.settings.songScale = normalizeSongScale(value);
            window.dispatchEvent(
                new CustomEvent<number>("ug-song-scale-change", {
                    detail: this.plugin.settings.songScale,
                }),
            );
            persistSettings(this.plugin, "Unable to save song scale.");
        };
        updateScale(scale);
        this.scaleChangeListener = (event: Event) => {
            const value = (event as CustomEvent<number>).detail;
            if (typeof value === "number" && Number.isFinite(value)) updateScale(value);
        };
        window.addEventListener("ug-song-scale-change", this.scaleChangeListener);

        if (this.options.showMetronome !== false) {
            this.metronome = new Metronome(floatingControls, this.song, this.plugin);
            this.metronome.render();
        }
    }

    dispose(): void {
        this.metronome?.stop();
        if (this.scaleChangeListener) {
            window.removeEventListener("ug-song-scale-change", this.scaleChangeListener);
        }
    }
}

class Metronome {
    private timer?: number;
    private firstBeatTimer?: number;
    private audio?: AudioContext;
    private bpm: number;

    constructor(
        private readonly container: HTMLElement,
        private readonly song: SongData,
        private readonly plugin: UltimateGuitarPluginHost,
    ) {
        const configured =
            plugin.settings.bpmBySource[song.sourceUrl] ?? song.bpm ?? plugin.settings.defaultBpm;
        this.bpm = Math.min(299, Math.max(2, configured));
    }

    render(): void {
        const control = createExpandableControl(
            this.container,
            "ug-metronome-control",
            "timer",
            "Metronome controls",
        );
        control.panel.createEl("span", { cls: "ug-metronome-label", text: "BPM" });
        const controls = control.panel.createDiv({ cls: "ug-metronome-controls" });
        const bpm = controls.createEl("input", {
            cls: "ug-bpm-input",
            type: "text",
            attr: {
                "aria-label": "BPM",
                inputmode: "numeric",
                maxlength: "3",
            },
        });
        bpm.value = String(this.bpm);
        const setBpm = (value: number) => {
            if (!Number.isFinite(value) || value < 30 || value > 240) {
                bpm.addClass("is-invalid");
                return;
            }
            bpm.removeClass("is-invalid");
            this.bpm = Math.floor(clamp(value, 30, 240));
            bpm.value = String(this.bpm);
        };
        bpm.oninput = () => {
            const value = bpm.value.replace(/\D/g, "").slice(0, 3);
            if (bpm.value !== value) bpm.value = value;
            setBpm(Number(value));
        };
        bpm.onblur = () => setBpm(Number(bpm.value));
        const bpmSteps = controls.createDiv({ cls: "ug-bpm-steps" });
        bpmSteps.createEl("button", { cls: "ug-bpm-step", text: "-" }).onclick = () =>
            setBpm(this.bpm - 1);
        bpmSteps.createEl("button", { cls: "ug-bpm-step", text: "+" }).onclick = () =>
            setBpm(this.bpm + 1);
        controls.createEl("span", { cls: "ug-bpm-unit", text: "bpm" });
        const toggle = controls.createEl("button", { cls: "ug-metronome-toggle" });
        const setRunning = (running: boolean) => {
            toggle.classList.toggle("is-on", running);
            toggle.classList.toggle("is-off", !running);
            toggle.empty();
            setIcon(toggle, running ? "pause" : "play");
            toggle.setAttribute("aria-label", running ? "Stop metronome" : "Start metronome");
        };
        toggle.onclick = () => {
            if (this.timer || this.firstBeatTimer) {
                this.stop();
                setRunning(false);
            } else {
                setBpm(Number(bpm.value));
                if (bpm.hasClass("is-invalid")) return;
                this.song.bpm = this.bpm;
                this.plugin.settings.bpmBySource[this.song.sourceUrl] = this.bpm;
                persistSettings(this.plugin, "Unable to save metronome settings.");
                this.start();
                setRunning(true);
            }
        };
        setRunning(false);
    }

    start(): void {
        const interval = 60000 / this.bpm;
        this.firstBeatTimer = window.setTimeout(() => {
            this.firstBeatTimer = undefined;
            this.tick();
            this.timer = window.setInterval(() => this.tick(), interval);
        }, interval);
    }

    stop(): void {
        if (this.timer) window.clearInterval(this.timer);
        if (this.firstBeatTimer) window.clearTimeout(this.firstBeatTimer);
        this.timer = undefined;
        this.firstBeatTimer = undefined;
        this.audio?.close();
        this.audio = undefined;
    }

    tick(): void {
        if (this.plugin.settings.vibrationEnabled && "vibrate" in navigator) navigator.vibrate(45);
        if (!this.plugin.settings.soundEnabled) return;
        this.audio ??= new AudioContext();
        const oscillator = this.audio.createOscillator();
        const gain = this.audio.createGain();
        oscillator.frequency.value = 880;
        gain.gain.value = 0.05;
        oscillator.connect(gain);
        gain.connect(this.audio.destination);
        oscillator.start();
        oscillator.stop(this.audio.currentTime + 0.04);
    }
}

function createExpandableControl(
    container: HTMLElement,
    controlClass: string,
    icon: string,
    label: string,
): { group: HTMLElement; panel: HTMLElement } {
    const group = container.createDiv({ cls: `ug-song-control ${controlClass}` });
    const toggle = group.createEl("button", {
        cls: "ug-song-control-trigger",
        attr: {
            "aria-label": label,
            "aria-expanded": "false",
            title: label,
        },
    });
    setIcon(toggle, icon);
    const panel = group.createDiv({ cls: "ug-song-control-panel" });
    toggle.onclick = () => {
        const expanded = !group.classList.contains("is-open");
        for (const other of Array.from(
            container.querySelectorAll<HTMLElement>(".ug-song-control.is-open"),
        )) {
            if (other === group) continue;
            other.classList.remove("is-open");
            other.querySelector(".ug-song-control-trigger")?.setAttribute("aria-expanded", "false");
        }
        group.classList.toggle("is-open", expanded);
        toggle.setAttribute("aria-expanded", String(expanded));
    };
    return { group, panel };
}

function createControlButton(
    container: HTMLElement,
    label: string,
    text: string,
    onClick: () => void,
): HTMLButtonElement {
    const button = container.createEl("button", {
        cls: "ug-song-control-button",
        text,
        attr: { "aria-label": label, title: label },
    });
    button.addEventListener("click", onClick);
    return button;
}

function normalizeSongScale(value: number): number {
    if (!Number.isFinite(value)) return 100;
    return Math.min(150, Math.max(75, Math.round(value / 5) * 5));
}

function normalizeTransposeOffset(value: number | undefined): number {
    return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0;
}

function formatTransposeOffset(value: number): string {
    return value > 0 ? `+${value}` : String(value);
}

function persistSettings(plugin: UltimateGuitarPluginHost, failureMessage: string): void {
    void plugin.saveSettings().catch((error: unknown) => {
        new Notice(error instanceof Error ? `${failureMessage} ${error.message}` : failureMessage);
    });
}

function renderSongLine(
    container: HTMLElement,
    rawLine: string,
    transposeOffset: number,
    originalKey?: string,
): void {
    const line = rawLine
        .replace(/\[\/?(?:tab|title|intro|verse[^\]]*|chorus|bridge|solo|outro)\]/gi, "")
        .replace(/^\s+/, "");
    const sectionMatch = rawLine.match(
        /^\s*(?:\[tab\])?\s*\[(intro|verse[^]]*|chorus|bridge|solo|outro)[^\]]*\]\s*$/i,
    );
    const chordOnly = isChordOnlyLine(line);
    const structureOnly = isStructureOnlyLine(line);
    const classes = [
        sectionMatch ? "ug-song-section" : "",
        rawLine.trim() ? "" : "ug-empty-line",
        chordOnly ? "ug-chord-only" : "",
        structureOnly ? "ug-structure-only" : "",
    ]
        .filter(Boolean)
        .join(" ");
    const lineEl = container.createDiv({ cls: classes || undefined });
    if (!line) {
        lineEl.setText("\u00a0");
        return;
    }
    let cursor = 0;
    const chordPattern = /\[ch\](.*?)\[\/ch\]/gi;
    for (const match of line.matchAll(chordPattern)) {
        const index = match.index ?? 0;
        if (index > cursor) lineEl.appendText(line.slice(cursor, index));
        lineEl.createSpan({
            cls: "ug-chord",
            text: transposeChord(match[1], transposeOffset, originalKey),
        });
        cursor = index + match[0].length;
    }
    if (cursor < line.length) lineEl.appendText(line.slice(cursor));
    if (!lineEl.textContent) lineEl.setText(line.replace(/\[\/?[^]]+\]/g, ""));
}

function isStructureOnlyLine(line: string): boolean {
    const withoutChords = line.replace(/\[ch\].*?\[\/ch\]/gi, "").trim();
    if (/\[ch\].*?\[\/ch\]/i.test(line) && /^[\s|/,-]*$/.test(withoutChords)) return true;
    if (!withoutChords.includes("|") && !/[/-]/.test(withoutChords)) return false;
    return /^(\|?\s*(?:[A-G](?:#|b)?(?:m|maj|min|dim|aug|sus|add)?\d*(?:\/[A-G](?:#|b)?)?|fm|x\d+)\s*[|/,-]?\s*)+$/i.test(
        withoutChords,
    );
}

function isChordOnlyLine(line: string): boolean {
    if (!/\[ch\].*?\[\/ch\]/i.test(line)) return false;
    const withoutChords = line.replace(/\[ch\].*?\[\/ch\]/gi, "");
    return /^[\s|/,-]*$/.test(withoutChords);
}

function applyTextOnlyMode(content: HTMLElement, enabled: boolean): void {
    let consecutiveEmptyRows = 0;
    for (const child of Array.from(content.children)) {
        const row = child as HTMLElement;
        if (!row.classList.contains("ug-empty-line")) {
            consecutiveEmptyRows = 0;
            row.style.removeProperty("display");
            continue;
        }
        consecutiveEmptyRows += 1;
        row.style.display = enabled && consecutiveEmptyRows > 1 ? "none" : "";
    }
}
