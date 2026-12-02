import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

const execFileAsync = promisify(execFile);

test("transposes chord roots and slash bass notes without changing chord suffixes", async () => {
    const temp = await mkdtemp(join(tmpdir(), "obsidian-ug-transpose-"));
    const bundle = join(temp, "song-transposition.mjs");
    try {
        await execFileAsync("npx", [
            "esbuild",
            "src/song-transposition.ts",
            "--bundle",
            "--platform=node",
            "--format=esm",
            `--outfile=${bundle}`,
        ]);
        const { transposeChord } = await import(`file://${bundle}`);

        assert.equal(transposeChord("F#m7/A", -2), "Em7/G");
        assert.equal(transposeChord("C6/9", 1), "C#6/9");
        assert.equal(transposeChord("D", 1, "Bb Major"), "Eb");
        assert.equal(transposeChord("Bbmaj7", 1), "Bmaj7");
        assert.equal(transposeChord("C", 0), "C");
    } finally {
        await rm(temp, { recursive: true, force: true });
    }
});
