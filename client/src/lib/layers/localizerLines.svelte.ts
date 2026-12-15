import type { PhotoLocator } from "$lib/registration/photoLocators";
import { readLocalizer, writeLocalizer } from "$lib/workspace/workspacePrefs";
import type { LocalizerMode } from "$lib/workspace/workspaceRules";

/** One viewport's localizer lines, for every OCT its image localizes: an eye, and a mode that stays while the eye is closed. Kept while the viewport is mounted. */
export class LocalizerLines {
    private open: boolean = $state(readLocalizer() !== "off");
    private drawn: Exclude<LocalizerMode, "off"> = $state(
        readLocalizer() === "all" ? "all" : "current",
    );

    /** The B-scan positions of loaded OCTs on this image; none hides the section. */
    constructor(readonly locators: () => PhotoLocator[]) {}

    /** Whether the eye is open. */
    get shown(): boolean {
        return this.open;
    }

    /** Current or All, whether or not the eye is open. */
    get lines(): Exclude<LocalizerMode, "off"> {
        return this.drawn;
    }

    /** What the image draws. */
    get mode(): LocalizerMode {
        return this.open ? this.drawn : "off";
    }

    set(lines: Exclude<LocalizerMode, "off">): void {
        this.drawn = lines;
        writeLocalizer(this.mode);
    }

    /** O and the row's eye; nothing on an image without lines. */
    toggle(): void {
        if (!this.locators().length) return;
        this.open = !this.open;
        writeLocalizer(this.mode);
    }
}
