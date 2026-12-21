import type { RenderMode, WindowLevel } from "./viewer-utils";

export type BarState = "full" | "compact" | "folded" | "icon";

/** Content widths in px. `full` is null for types without stretch, which have no full state. */
export type BarWidths = {
    full: number | null;
    compact: number;
    folded: number;
};

/** The largest bar state that fits. */
export function barState(widths: BarWidths, available: number): BarState {
    if (widths.full !== null && available >= widths.full) return "full";
    if (available >= widths.compact) return "compact";
    return available >= widths.folded ? "folded" : "icon";
}

/** What a series needs beside the settings and its date, in px: the divider, ‹ ›, the slider at 160 px and Hide overlays, with their gaps. */
const SERIES_ROOM = 268;
/** The same with the settings folded to View's icon and the slider at its shortest, 48 px. */
const SERIES_LEAST = 180;

/** The settings' state while a series is on the bar, from the whole bar's width: the slider grows into the room they leave, so that room can't decide it. They fold to the icon alone. */
export function seriesBarState(
    widths: BarWidths,
    bar: number,
    date: number,
): BarState {
    const state = barState(widths, bar - SERIES_ROOM - date);
    return state === "folded" ? "icon" : state;
}

/** There is room for the date beside the folded settings and the shortest slider. */
export function seriesDateFits(bar: number, date: number): boolean {
    return bar >= SERIES_LEAST + date;
}

export const STRETCH_PRESETS = [1, 2, 4, 8, 16];
const LOG_MIN = Math.log(0.3);
const LOG_STEP = 0.1;
/** The stretch slider runs over whole notches, 0.1 apart in log stretch from 0.3 to 20. */
export const STRETCH_NOTCHES = Math.round((Math.log(20) - LOG_MIN) / LOG_STEP);

export function stretchToNotch(stretch: number): number {
    const notch = Math.round((Math.log(stretch) - LOG_MIN) / LOG_STEP);
    return Math.max(0, Math.min(STRETCH_NOTCHES, notch));
}

export function notchToStretch(notch: number): number {
    return Math.exp(LOG_MIN + notch * LOG_STEP);
}

/** The preset `stretch` equals, or "" when it matches none. */
export function stretchPreset(stretch: number): string {
    const preset = STRETCH_PRESETS.find((p) => Math.abs(p - stretch) < 0.001);
    return preset === undefined ? "" : String(preset);
}

/** "8×", "3.5×". */
export function shortStretch(stretch: number): string {
    return `${Number(stretch.toFixed(1))}×`;
}

/** The folded bar's label: every setting that differs from its default, e.g. "CLAHE · 4×". */
export function nonDefaultLabel(view: {
    mode: RenderMode;
    windowLevel: WindowLevel;
    defaultWindowLevel: WindowLevel;
    stretch?: number;
    defaultStretch?: number;
    /** Top sample value of the image: 255, or 65535 for 16-bit. */
    levels?: number;
}): string {
    const { windowLevel: wl, defaultWindowLevel: start } = view;
    const levels = view.levels ?? 255;
    const parts: string[] = [];
    if (view.mode !== "Original") parts.push(view.mode);
    if (wl.min !== start.min || wl.max !== start.max)
        parts.push(
            `W/L ${Math.round(wl.min * levels)}–${Math.round(wl.max * levels)}`,
        );
    if (
        view.stretch !== undefined &&
        Math.abs(view.stretch - (view.defaultStretch ?? 0)) >= 0.001
    )
        parts.push(shortStretch(view.stretch));
    return parts.join(" · ");
}
