import { describe, expect, it } from "vitest";
import { isHtmlContribution, isTablesContribution } from "./dataSources";

describe("isTablesContribution", () => {
    it("accepts a tables envelope whose groups are an object map", () => {
        expect(
            isTablesContribution({
                kind: "tables",
                groups: { t: [["a", 1]] },
            }),
        ).toBe(true);
    });

    it("rejects null, array, and missing groups", () => {
        expect(isTablesContribution({ kind: "tables", groups: null })).toBe(
            false,
        );
        expect(isTablesContribution({ kind: "tables", groups: [] })).toBe(
            false,
        );
        expect(isTablesContribution({ kind: "tables" })).toBe(false);
        expect(isTablesContribution(null)).toBe(false);
        expect(isTablesContribution({ kind: "html", html: "<p></p>" })).toBe(
            false,
        );
    });
});

describe("isHtmlContribution", () => {
    it("accepts an html fragment", () => {
        expect(isHtmlContribution({ kind: "html", html: "<p>Hi</p>" })).toBe(
            true,
        );
    });

    it("rejects tables and a missing fragment", () => {
        expect(isHtmlContribution({ kind: "tables", groups: { t: [] } })).toBe(
            false,
        );
        expect(isHtmlContribution({ kind: "html" })).toBe(false);
        expect(isHtmlContribution({ kind: "html", html: 1 })).toBe(false);
    });
});
