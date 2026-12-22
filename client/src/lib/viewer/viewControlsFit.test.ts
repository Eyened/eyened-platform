import { describe, expect, it } from "vitest";
import {
    barState,
    nonDefaultLabel,
    notchToStretch,
    seriesBarState,
    seriesDateFits,
    stretchToNotch,
} from "./viewControlsFit";

describe("barState", () => {
    const bscan = { full: 620, compact: 380, folded: 100 };

    it("picks the largest state that fits, at each boundary", () => {
        expect(barState(bscan, 620)).toBe("full");
        expect(barState(bscan, 619)).toBe("compact");
        expect(barState(bscan, 380)).toBe("compact");
        expect(barState(bscan, 379)).toBe("folded");
        expect(barState(bscan, 100)).toBe("folded");
        expect(barState(bscan, 99)).toBe("icon");
    });

    it("never gives a type without stretch the full state", () => {
        expect(barState({ full: null, compact: 300, folded: 100 }, 5000)).toBe(
            "compact",
        );
    });
});

describe("seriesBarState", () => {
    const colour = { full: null, compact: 460, folded: 100 };

    it("takes the series' room and date off the whole bar, and folds straight to the icon", () => {
        // 460 for the settings; the divider 9, ‹ › 48, the slider 176, Hide overlays 32 and 3 spare; 92 for the date.
        expect(seriesBarState(colour, 820, 92)).toBe("compact");
        expect(seriesBarState(colour, 819, 92)).toBe("icon");
        expect(seriesBarState(colour, 460, 92)).toBe("icon");
    });
});

describe("seriesDateFits", () => {
    it("keeps the date in a 300 px bar and drops it in the narrowest one", () => {
        expect(seriesDateFits(300, 84)).toBe(true);
        expect(seriesDateFits(170, 84)).toBe(false);
        // "CF F1 · 2024-03-12"
        expect(seriesDateFits(300, 132)).toBe(false);
    });
});

describe("stretch notches", () => {
    it("keep the slider on whole notches and clamp values past its ends", () => {
        expect(stretchToNotch(0.3)).toBe(0);
        expect(stretchToNotch(0.01)).toBe(0);
        expect(stretchToNotch(1000)).toBe(stretchToNotch(20));
        expect(notchToStretch(stretchToNotch(8))).toBeCloseTo(8, 0);
    });
});

describe("nonDefaultLabel", () => {
    const defaults = {
        mode: "Original" as const,
        windowLevel: { min: 30 / 255, max: 225 / 255 },
        defaultWindowLevel: { min: 30 / 255, max: 225 / 255 },
        stretch: 2.7,
        defaultStretch: 2.7,
    };

    it("names every setting that differs, in bar order", () => {
        expect(
            nonDefaultLabel({
                ...defaults,
                mode: "CLAHE",
                windowLevel: { min: 0, max: 200 / 255 },
                stretch: 4,
            }),
        ).toBe("CLAHE · W/L 0–200 · 4×");
    });

    it("gives W/L in the image's own levels", () => {
        expect(
            nonDefaultLabel({
                ...defaults,
                stretch: undefined,
                windowLevel: { min: 1000 / 65535, max: 4000 / 65535 },
                levels: 65535,
            }),
        ).toBe("W/L 1000–4000");
    });

    it("ignores stretch on types without it", () => {
        expect(
            nonDefaultLabel({
                ...defaults,
                stretch: undefined,
                defaultStretch: 2.7,
            }),
        ).toBe("");
    });
});
