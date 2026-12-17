import { describe, expect, it } from "vitest";
import { armedSection, HELP_SECTIONS, searchHelp } from "./helpKeys";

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
                    ["Segment", ["Hold Space"]],
                    ["ETDRS grid", ["Hold Space", "Enter, arrows, Space"]],
                ],
                [],
            ],
            ["Keyboard cursor", [], ["Space", "Hold Space + arrows"]],
        ]);
    });

    it.each([
        ["brush", "B"],
        ["polygon", "L"],
        ["enhance", "E"],
    ])("finds the method key for %s under Segment", (name, key) => {
        expect(shape(name)).toEqual([["Make", [["Segment", [key]]], []]]);
    });

    it("ignores case, and a tool with no key rows still counts its own key", () => {
        expect(searchHelp("SPACE").count).toBe(5);
        expect(searchHelp("reset view").count).toBe(1);
    });

    it("Esc is listed once for every tool, for the keyboard cursor and for the left panels, and resets nothing", () => {
        expect(shape("esc")).toEqual([
            ["Magnifier and viewport", [], ["Esc"]],
            ["Images, layout and panels", [], ["Esc"]],
            ["Keyboard cursor", [], ["Esc"]],
        ]);
    });
});

describe("HELP_SECTIONS", () => {
    it("follow the rail's bands, then the rest", () => {
        expect(HELP_SECTIONS.map((s) => s.title)).toEqual([
            "Cursor",
            "View",
            "Measure",
            "Make",
            "Magnifier and viewport",
            "Images, layout and panels",
            "Keyboard cursor",
        ]);
    });

    it("name turning the keyboard cursor on, and placing a grid with it", () => {
        expect(shape("keyboard cursor")).toEqual([
            ["Make", [["ETDRS grid", ["Enter, arrows, Space"]]], []],
            ["Magnifier and viewport", [], ["Enter"]],
        ]);
    });

    it.each([
        ["Magnifier on", ["M"]],
        ["image of the visit", ["Page Up / Down"]],
        ["swap", ["Drag a title bar"]],
    ])('name the keys and gestures without a button: "%s"', (query, keys) => {
        expect(shape(query)).toEqual([["Magnifier and viewport", [], keys]]);
    });
});

describe("armedSection", () => {
    it("is the armed tool's band; an armed form point field is Make, whatever tool is armed", () => {
        expect(armedSection("cursor", false)).toBe("Cursor");
        expect(armedSection("point", false)).toBe("Make");
        expect(armedSection("cursor", true)).toBe("Make");
    });
});
