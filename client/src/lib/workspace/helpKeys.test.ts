import { describe, expect, it } from "vitest";
import { armedSection, searchHelp } from "./helpKeys";

const shape = (query: string) =>
    searchHelp(query).sections.map((s) => [
        s.title,
        s.tools.map((t) => [t.name, t.rows.map((r) => r.keys)]),
        s.rows.map((r) => r.keys),
    ]);

describe("searchHelp", () => {
    it('"space" finds the five key rows that press or hold Space', () => {
        expect(searchHelp("space").count).toBe(5);
        expect(shape("space")).toEqual([
            [
                "Make",
                [
                    ["Brush", ["Hold Space"]],
                    ["Enhance", ["Hold Space"]],
                    ["Place ETDRS grid", ["Hold Space"]],
                ],
                [],
            ],
            ["Keyboard cursor", [], ["Space", "Hold Space + arrows"]],
        ]);
    });

    it("ignores case, and a tool with no key rows still counts its own key", () => {
        expect(searchHelp("SPACE").count).toBe(5);
        expect(searchHelp("reset view").count).toBe(1);
    });
});

describe("armedSection", () => {
    it("is the armed tool's band; an armed form point field is Make, whatever tool is armed", () => {
        expect(armedSection("cursor", false)).toBe("Cursor");
        expect(armedSection("point", false)).toBe("Make");
        expect(armedSection("cursor", true)).toBe("Make");
    });
});
