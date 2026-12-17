import { afterEach, describe, expect, it } from "vitest";
import { copyTheme } from "./newWindow";

describe("copyTheme", () => {
    afterEach(() => {
        delete document.documentElement.dataset.theme;
    });

    it.each(["light", "dark"])(
        "applies the browser's %s theme to the popup",
        (selected) => {
            document.documentElement.dataset.theme = selected;
            const popup = document.implementation.createHTMLDocument();

            copyTheme(popup);

            expect(popup.documentElement.dataset.theme).toBe(selected);
        },
    );
});
