import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dir = dirname(fileURLToPath(import.meta.url));
const gray = readFileSync(join(dir, "fs_render_gray.frag"), "utf8");
const color = readFileSync(join(dir, "fs_render_image2D.frag"), "utf8");

describe("image shaders", () => {
    it("renders an integer gray channel into the same 0–1 window as color", () => {
        expect(gray).toContain("precision highp usampler2D");
        expect(gray).toContain("uniform usampler2D u_image");
        expect(gray).toContain("/ u_gray_levels");
        expect(gray).toContain(
            "(g - u_window_level.x) / (u_window_level.y - u_window_level.x)",
        );
    });

    it("leaves the RGBA shader as a color sampler", () => {
        expect(color).toContain("uniform sampler2D u_image");
        expect(color).not.toContain("usampler2D");
        expect(color).not.toContain("u_replicate_red");
    });
});
