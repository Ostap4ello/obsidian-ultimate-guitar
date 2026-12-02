import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

const execFileAsync = promisify(execFile);

test(".ugs files keep metadata separate and normalize payload line endings", async () => {
    const temp = await mkdtemp(join(tmpdir(), "obsidian-ug-format-"));
    const bundle = join(temp, "song-format.mjs");
    try {
        await execFileAsync("npx", [
            "esbuild",
            "src/song-format.ts",
            "--bundle",
            "--platform=node",
            "--format=esm",
            `--outfile=${bundle}`,
        ]);
        const { parseSongFile, serializeSongFile } = await import(`file://${bundle}`);
        const song = {
            title: "Test song",
            artist: "Test artist",
            type: "Chords",
            sourceUrl: "https://www.ultimate-guitar.com/tab/test-song",
            bpm: 120,
            rating: 4.5,
            votes: 10,
            views: 100,
            content: "[ch]G[/ch]\r\nA line\r\n",
        };
        const serialized = serializeSongFile(song);

        assert.ok(serialized.startsWith("UGS/1\n"));
        assert.ok(serialized.includes('\n{"title":"Test song"'));
        assert.ok(serialized.includes("\n[ch]G[/ch]\nA line\n"));
        assert.ok(!serialized.includes("\r"));
        assert.deepEqual(parseSongFile(serialized), { ...song, content: "[ch]G[/ch]\nA line\n" });
    } finally {
        await rm(temp, { recursive: true, force: true });
    }
});
