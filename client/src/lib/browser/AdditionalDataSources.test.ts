import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPEN_EXTENSIONS_STORAGE_KEY } from "./openExtensionPrefs";

const fetchApi = vi.hoisted(() => vi.fn());
vi.mock("$lib/api/client", () => ({ fetchApi }));

import AdditionalDataSources from "./AdditionalDataSources.svelte";

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status });
}

const two = [{ name: "Registry" }, { name: "Folded" }];

describe("AdditionalDataSources", () => {
    beforeEach(() => {
        fetchApi.mockReset();
        localStorage.clear();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("fetches a source only after its panel is opened", async () => {
        fetchApi.mockImplementation(async () =>
            json({ kind: "tables", groups: { "Table A": [["x", 1]] } }),
        );

        render(AdditionalDataSources, {
            props: { studyId: 7, sources: two },
        });

        expect(fetchApi).not.toHaveBeenCalled();
        expect(
            screen
                .getByRole("button", { name: "Registry" })
                .getAttribute("aria-expanded"),
        ).toBe("false");
        expect(
            screen
                .getByRole("button", { name: "Folded" })
                .getAttribute("aria-expanded"),
        ).toBe("false");
        await waitFor(() => {
            expect(localStorage.getItem(OPEN_EXTENSIONS_STORAGE_KEY)).toBe(
                JSON.stringify([]),
            );
        });

        await fireEvent.click(screen.getByRole("button", { name: "Registry" }));

        expect(
            await screen.findByRole("button", { name: "Table A" }),
        ).toBeTruthy();
        expect(fetchApi).toHaveBeenCalledTimes(1);
        expect(fetchApi).toHaveBeenCalledWith(
            "/studies/7/data-sources/Registry",
        );
        await waitFor(() => {
            expect(localStorage.getItem(OPEN_EXTENSIONS_STORAGE_KEY)).toBe(
                JSON.stringify(["Registry"]),
            );
        });
    });

    it("restores the open set from localStorage", async () => {
        localStorage.setItem(
            OPEN_EXTENSIONS_STORAGE_KEY,
            JSON.stringify(["Folded"]),
        );
        fetchApi.mockImplementation(async () =>
            json({ kind: "tables", groups: { "Table A": [["x", 1]] } }),
        );

        render(AdditionalDataSources, {
            props: { studyId: 7, sources: two },
        });

        await screen.findByRole("button", { name: "Table A" });
        expect(
            screen
                .getByRole("button", { name: "Registry" })
                .getAttribute("aria-expanded"),
        ).toBe("false");
        expect(
            screen
                .getByRole("button", { name: "Folded" })
                .getAttribute("aria-expanded"),
        ).toBe("true");
    });

    it("shows nothing when no source applies", () => {
        const { container } = render(AdditionalDataSources, {
            props: { studyId: 8, sources: [] },
        });

        expect(container.textContent?.trim()).toBe("");
        expect(fetchApi).not.toHaveBeenCalled();
    });

    it("shows no data when a source answers 404", async () => {
        fetchApi.mockImplementation(async () => json({ detail: "none" }, 404));

        render(AdditionalDataSources, {
            props: { studyId: 11, sources: [{ name: "Empty" }] },
        });
        await fireEvent.click(screen.getByRole("button", { name: "Empty" }));

        expect(await screen.findByText("No data for this study.")).toBeTruthy();
        expect(screen.queryByText("Empty could not be loaded")).toBeNull();
    });

    it("retries a source that failed", async () => {
        let loads = 0;
        fetchApi.mockImplementation(async () => {
            loads += 1;
            return json({ detail: "x" }, 502);
        });

        const first = render(AdditionalDataSources, {
            props: { studyId: 12, sources: [{ name: "Broken" }] },
        });
        await fireEvent.click(screen.getByRole("button", { name: "Broken" }));
        expect(
            await screen.findByText("Broken could not be loaded"),
        ).toBeTruthy();
        first.unmount();

        render(AdditionalDataSources, {
            props: { studyId: 12, sources: [{ name: "Broken" }] },
        });
        expect(
            await screen.findByText("Broken could not be loaded"),
        ).toBeTruthy();
        expect(loads).toBe(2);
    });

    it("shows an html fragment in a frame that cannot run scripts", async () => {
        let resize = () => {};
        const observe = vi.fn();
        const disconnect = vi.fn();
        vi.stubGlobal(
            "ResizeObserver",
            class {
                constructor(callback: ResizeObserverCallback) {
                    resize = () =>
                        callback([], this as unknown as ResizeObserver);
                }
                observe = observe;
                disconnect = disconnect;
            },
        );
        fetchApi.mockImplementation(async () =>
            json({ kind: "html", html: "<p>Hello</p><script>nope</script>" }),
        );

        render(AdditionalDataSources, {
            props: { studyId: 10, sources: [{ name: "Note" }] },
        });
        await fireEvent.click(screen.getByRole("button", { name: "Note" }));

        const frame = await screen.findByTitle("Note");
        expect(frame.tagName).toBe("IFRAME");
        expect(frame.getAttribute("sandbox")).toBe("allow-same-origin");
        expect(frame.getAttribute("srcdoc")).toBe(
            `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><p>Hello</p><script>nope</script>`,
        );
        let contentHeight = 640;
        const documentElement = frame.contentDocument!.documentElement;
        Object.defineProperty(documentElement, "scrollHeight", {
            get: () => contentHeight,
        });
        await fireEvent.load(frame);
        expect(frame.style.height).toBe("640px");
        expect(observe).toHaveBeenCalledWith(documentElement);

        contentHeight = 720;
        resize();
        expect(frame.style.height).toBe("720px");
    });

    it("keeps the page up when the kind is unknown", async () => {
        fetchApi.mockImplementation(async () =>
            json({ kind: "markdown", body: "# hi" }),
        );

        render(AdditionalDataSources, {
            props: { studyId: 13, sources: [{ name: "Weird" }] },
        });
        await fireEvent.click(screen.getByRole("button", { name: "Weird" }));

        expect(
            await screen.findByText("Weird could not be loaded"),
        ).toBeTruthy();
    });
});
