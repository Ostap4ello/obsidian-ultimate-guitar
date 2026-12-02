import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { build } from "esbuild";

test("a 404 search response is treated as no results, while other errors are preserved", async () => {
    const temp = await mkdtemp(join(tmpdir(), "obsidian-ug-search-"));
    const bundle = join(temp, "search.mjs");
    try {
        await build({
            entryPoints: ["src/search-ultimate-guitar.ts"],
            bundle: true,
            platform: "node",
            format: "esm",
            outfile: bundle,
            plugins: [
                {
                    name: "stub-obsidian-request",
                    setup(build) {
                        build.onResolve({ filter: /^obsidian$/ }, () => ({
                            path: "obsidian",
                            namespace: "test-stub",
                        }));
                        build.onLoad({ filter: /.*/, namespace: "test-stub" }, () => ({
                            contents:
                                "export async function requestUrl(options) { globalThis.__ugSearchOptions = options; return globalThis.__ugSearchResponse; }",
                            loader: "js",
                        }));
                    },
                },
            ],
        });

        const { searchUltimateGuitar } = await import(`file://${bundle}`);
        globalThis.__ugSearchResponse = { status: 404, text: "" };
        const results = await searchUltimateGuitar("nonexistent song");
        if (results.length !== 0) throw new Error("A 404 response did not return no results");
        if (globalThis.__ugSearchOptions.throw !== false) {
            throw new Error("The request was not configured to return HTTP error responses");
        }

        globalThis.__ugSearchResponse = { status: 503, text: "" };
        await searchUltimateGuitar("nonexistent song").then(
            () => {
                throw new Error("A server error was incorrectly treated as no results");
            },
            (error) => {
                if (!String(error).includes("503")) throw error;
            },
        );
    } finally {
        delete globalThis.__ugSearchResponse;
        delete globalThis.__ugSearchOptions;
        await rm(temp, { recursive: true, force: true });
    }
});
