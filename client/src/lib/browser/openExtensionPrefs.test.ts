import { beforeEach, describe, expect, it } from "vitest";
import {
    OPEN_EXTENSIONS_STORAGE_KEY,
    readOpenExtensionNames,
    writeOpenExtensionNames,
} from "./openExtensionPrefs";

describe("openExtensionPrefs", () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it("returns no names on a first visit", () => {
        expect(readOpenExtensionNames(["Registry", "Folded"])).toEqual([]);
    });

    it("round-trips the open set", () => {
        writeOpenExtensionNames(["Registry", "Folded"], ["Registry"]);
        expect(readOpenExtensionNames(["Registry", "Folded"])).toEqual([
            "Registry",
        ]);
    });

    it("preserves preferences for sources absent from this study", () => {
        writeOpenExtensionNames(["Registry"], ["Registry"]);
        writeOpenExtensionNames(["Folded"], ["Folded"]);

        expect(readOpenExtensionNames(["Registry", "Folded"])).toEqual([
            "Registry",
            "Folded",
        ]);
    });

    it("returns no names when JSON is malformed", () => {
        localStorage.setItem(OPEN_EXTENSIONS_STORAGE_KEY, "{not json");
        expect(readOpenExtensionNames(["Registry"])).toEqual([]);
    });

    it("returns no names when stored JSON is not a string array", () => {
        localStorage.setItem(OPEN_EXTENSIONS_STORAGE_KEY, "null");
        expect(readOpenExtensionNames(["Registry"])).toEqual([]);
    });
});
