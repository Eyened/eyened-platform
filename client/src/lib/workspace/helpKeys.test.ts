import { describe, expect, it } from "vitest";
import {
    armedSection,
    HELP_SECTIONS,
    helpSections,
    searchHelp,
} from "./helpKeys";
import { hiddenTools } from "./tools/registry";

const shape = (query: string) =>
    searchHelp(query).sections.map((s) => [
        s.title,
        s.tools.map((t) => [t.name, t.rows.map((r) => r.keys)]),
        s.rows.map((r) => r.keys),
    ]);

describe("searchHelp", () => {
    it('"space" finds the eight key rows that press or hold Space', () => {
        expect(searchHelp("space").count).toBe(8);
        expect(shape("space")).toEqual([
            [
                "Make",
                [
                    ["Segment", ["Hold Space"]],
                    [
                        "Registration",
                        ["Enter, arrows, Space, Tab", "⌘ / Ctrl+Space"],
                    ],
                    ["ETDRS grid", ["Hold Space", "Enter, arrows, Space"]],
                ],
                [],
            ],
            [
                "Keyboard cursor",
                [],
                ["Space", "Hold Space + arrows", "⌘ / Ctrl+Space"],
            ],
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
        expect(searchHelp("SPACE").count).toBe(8);
        expect(searchHelp("reset view").count).toBe(1);
    });

    it('"pair" finds R\'s keys for going to, placing, stepping, deleting and taking back a pair', () => {
        expect(shape("pair")).toEqual([
            [
                "Make",
                [
                    [
                        "Registration",
                        [
                            "Click a point",
                            "Enter, arrows, Space, Tab",
                            "‹ / ›, [ / ]",
                            "Del",
                            "Esc",
                        ],
                    ],
                ],
                [],
            ],
            ["Magnifier and viewport", [], ["[ / ]"]],
        ]);
    });

    it("Esc is listed once for every tool, for R's half pair, for the keyboard cursor and for the left panels, and resets nothing", () => {
        expect(shape("esc")).toEqual([
            ["Make", [["Registration", ["Esc"]]], []],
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
            "Form points",
        ]);
    });

    it("list Registration (R) and Blend in Make, and leave them and their rows out when the task hides Registration", () => {
        const make = (hidden: Parameters<typeof helpSections>[0]) =>
            helpSections(hidden)
                .find((s) => s.title === "Make")!
                .tools.map((t) => [t.name, t.key]);
        expect(make([])).toEqual([
            ["Segment", "S"],
            ["Registration", "R"],
            ["Blend", null],
            ["ETDRS grid", "G"],
        ]);
        expect(make(hiddenTools(["Registration"]))).toEqual([
            ["Segment", "S"],
            ["ETDRS grid", "G"],
        ]);
        expect(
            searchHelp("place on top", hiddenTools(["Registration"])).sections,
        ).toEqual([
            {
                title: "Form points",
                tools: [],
                rows: [
                    {
                        keys: "⌘ / Ctrl-click",
                        action: "Place on top of a point",
                    },
                ],
            },
        ]);
    });

    it("state Del and [ / ] once, for every tool; Distance's Del at the pointer and R's Delete pair stay their own", () => {
        /** Where a key is listed: the tool's name, or the section's title. */
        const listed = (keys: string) =>
            HELP_SECTIONS.flatMap((s) => [
                ...s.tools
                    .filter((t) => t.rows.some((r) => r.keys === keys))
                    .map((t) => t.name),
                ...s.rows.filter((r) => r.keys === keys).map(() => s.title),
            ]);
        expect(listed("Del")).toEqual([
            "Distance",
            "Registration",
            "Magnifier and viewport",
        ]);
        expect(listed("[ / ]")).toEqual(["Magnifier and viewport"]);
    });

    it("name turning the keyboard cursor on, and placing a pair and a grid with it", () => {
        expect(shape("keyboard cursor")).toEqual([
            [
                "Make",
                [
                    [
                        "Registration",
                        ["Enter, arrows, Space, Tab", "⌘ / Ctrl+Space"],
                    ],
                    ["ETDRS grid", ["Enter, arrows, Space"]],
                ],
                [],
            ],
            ["Magnifier and viewport", [], ["Enter"]],
        ]);
    });

    it.each([
        ["Magnifier on", ["M"]],
        ["image of the visit", ["Page Up / Down"]],
        ["image of the series", ["Page Up / Down"]],
        ["swap", ["Drag a title bar"]],
    ])('name the keys and gestures without a button: "%s"', (query, keys) => {
        expect(shape(query)).toEqual([["Magnifier and viewport", [], keys]]);
    });
});

describe("armedSection", () => {
    it("is the armed tool's band; an armed form point field is Make, whatever tool is armed", () => {
        expect(armedSection("cursor", false)).toBe("Cursor");
        expect(armedSection("registration", false)).toBe("Make");
        expect(armedSection("cursor", true)).toBe("Make");
    });
});
