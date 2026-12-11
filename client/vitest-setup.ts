import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/svelte";

// jsdom has no WebGL; texture.ts reads GLenum constants at module load.
if (typeof WebGL2RenderingContext === "undefined") {
    globalThis.WebGL2RenderingContext = {
        RED_INTEGER: 0x8d94,
        NEAREST: 0x2600,
        RED: 0x1903,
        UNSIGNED_BYTE: 0x1401,
        LINEAR: 0x2601,
        RG: 0x8227,
        FLOAT: 0x1406,
        R8: 0x8229,
        R8UI: 0x8232,
        UNSIGNED_SHORT: 0x1403,
        R16UI: 0x8234,
        UNSIGNED_INT: 0x1405,
        R32UI: 0x8236,
        R32F: 0x822e,
        RG32F: 0x8230,
        RGBA: 0x1908,
        RGBA8: 0x8058,
    } as unknown as typeof WebGL2RenderingContext;
}

// bits-ui Select scrolls the highlighted item into view and checks pointer capture; jsdom has neither.
if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
}
if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
}

// bits-ui Tooltip (IconButton) observes element size on focus; jsdom has no ResizeObserver.
if (typeof ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
}

// svelte/reactivity MediaQuery calls matchMedia; jsdom has none. Nothing matches.
if (typeof window.matchMedia === "undefined") {
    window.matchMedia = (query: string) =>
        ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }) as unknown as MediaQueryList;
}

// Unmount any component rendered by a test so DOM state never leaks between tests.
afterEach(() => {
    cleanup();
});

// bits-ui restores the body style 24 ms after the last modal unmounts; wait for it before jsdom goes.
afterAll(async () => {
    vi.useRealTimers();
    await new Promise((resolve) => setTimeout(resolve, 50));
});

// openapi-fetch builds `new Request("/api/...")`; Node's Request rejects a
// relative URL, a browser resolves it against the page. Resolve it the same way.
const NodeRequest = globalThis.Request;
globalThis.Request = class extends NodeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
        super(
            typeof input === "string" ? new URL(input, location.origin) : input,
            init,
        );
    }
} as typeof Request;

// svelte/reactivity MediaQuery calls matchMedia; jsdom has none. Tests that need a width spy on it.
if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
        ({
            matches: false,
            media: query,
            onchange: null,
            addEventListener: () => {},
            removeEventListener: () => {},
            addListener: () => {},
            removeListener: () => {},
            dispatchEvent: () => false,
        }) as MediaQueryList;
}
