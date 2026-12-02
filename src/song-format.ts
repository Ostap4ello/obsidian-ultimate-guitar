import type { SongData } from "./types";

const FILE_HEADER = "UGS/1";

export function serializeSongFile(song: SongData): string {
    const { content, ...metadata } = song;
    return `${FILE_HEADER}\n${JSON.stringify(metadata)}\n${content.replace(/\r\n?/g, "\n")}`;
}

export function parseSongFile(data: string): SongData {
    const headerEnd = data.indexOf("\n");
    if (headerEnd < 0 || data.slice(0, headerEnd).replace(/\r$/, "") !== FILE_HEADER) {
        throw new Error("Unrecognized .ugs file format.");
    }

    const metadataEnd = data.indexOf("\n", headerEnd + 1);
    if (metadataEnd < 0) throw new Error("The .ugs file is missing song metadata.");

    let metadata: unknown;
    try {
        metadata = JSON.parse(data.slice(headerEnd + 1, metadataEnd).replace(/\r$/, ""));
    } catch {
        throw new Error("The .ugs file contains invalid song metadata.");
    }
    if (!isRecord(metadata)) throw new Error("The .ugs file contains invalid song metadata.");

    const { title, artist, type, sourceUrl } = metadata;
    if (
        typeof title !== "string" ||
        typeof artist !== "string" ||
        typeof type !== "string" ||
        typeof sourceUrl !== "string"
    ) {
        throw new Error("The .ugs file is missing required song metadata.");
    }

    const key = optionalString(metadata.key);
    return {
        title,
        artist,
        type,
        sourceUrl,
        ...(key ? { key } : {}),
        content: data.slice(metadataEnd + 1).replace(/\r\n?/g, "\n"),
        bpm: optionalNumber(metadata.bpm),
        rating: optionalNumber(metadata.rating),
        votes: optionalNumber(metadata.votes),
        views: optionalNumber(metadata.views),
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalNumber(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function optionalString(value: unknown): string | undefined {
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
