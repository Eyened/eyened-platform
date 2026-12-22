import { describe, expect, it, vi } from "vitest";
import { entry, NO_URL, workspaceWith } from "./testUtils";
import { Workspace } from "./workspace.svelte";
import { hiddenTools } from "./tools/registry";
import { pointArming } from "$lib/forms/pointArming.svelte";

const ids = (ws: Workspace) => ws.slots.map((s) => s.imageId);

describe("Workspace.hydrate", () => {
    it("restores v= by position, keeping empty entries and emptying unknown images", () => {
        const ws = workspaceWith(6, {
            v: [{ id: "img02", index: 7 }, null, { id: "gone" }],
        });
        expect(ws.preset.id).toBe("3x1");
        expect(ids(ws)).toEqual(["img02", null, null]);
        expect(ws.peekIndex("img02", 20)).toBe(7);
    });

    it("writes no layout until the grader picks one", () => {
        const ws = workspaceWith(4);
        expect(ws.urlState().layout).toBeNull();
        ws.setPreset("2x2");
        expect(ws.urlState().layout).toBe("2x2");
    });

    it("pages a named layout when v= names none of the open images", () => {
        const ws = workspaceWith(6, {
            v: [{ id: "other-set" }],
            layout: "2x2",
            page: 2,
        });
        expect(ids(ws)).toEqual(["img05", "img06", null, null]);
    });
});

describe("Workspace paging", () => {
    it("restores the last set's viewports by position, the first one when this set has fewer", () => {
        const four = workspaceWith(4);
        four.slots = [0, 1, 2, 3].map((id) => ({ id, imageId: null }));
        four.restoreViewports(2, 3);
        expect([four.selected, four.maximised]).toEqual([2, 3]);
        const two = workspaceWith(2);
        two.slots = [0, 1].map((id) => ({ id, imageId: null }));
        two.restoreViewports(2, 3);
        expect([two.selected, two.maximised]).toEqual([0, 0]);
    });

    it("refills every slot and keeps the selection across a page turn, and writes the URL", () => {
        const writeUrl = vi.fn();
        const ws = workspaceWith(6, { layout: "2x2" }, writeUrl);
        ws.select(2);
        ws.turnPage(2);
        expect(ids(ws)).toEqual(["img05", "img06", null, null]);
        expect(ws.selected).toBe(2);
        expect(ws.pagerText).toBe("Images 5–6 of 6");
        expect(ws.announcement).toBe("Page 2 of 2, images 5–6");
        expect(writeUrl).toHaveBeenLastCalledWith(
            expect.objectContaining({ page: 2, layout: "2x2" }),
        );
    });
});

describe("Workspace edits", () => {
    it("empties slots whose instance left; added images wait for the next page turn", () => {
        const ws = workspaceWith(4, { layout: "2x1" });
        ws.prune(["img02", "img03", "img04"]);
        expect(ids(ws)).toEqual([null, "img02"]);
        expect(ws.announcement).toBe("1 viewport emptied");
        ws.addImages([entry("img00", { modalityRank: -1 })]);
        expect(ws.catalogue.at(-1)).toBe("img00");
        expect(ids(ws)).toEqual([null, "img02"]);
    });

    it("removing one image empties only its viewport; the others stay where they are", () => {
        const ws = workspaceWith(3, { layout: "3x1" });
        ws.removeImage("img02");
        expect(ws.catalogue).toEqual(["img01", "img03"]);
        expect(ids(ws)).toEqual(["img01", null, "img03"]);
    });

    it("the page stays within the pages that are left when images go", () => {
        const ws = workspaceWith(5, { layout: "2x1" });
        ws.turnPage(3);
        ws.prune(["img01", "img02", "img03", "img04"]);
        expect(ws.pagerText).toBe("Images 3–4 of 4");
    });

    it("a removed Fixed image leaves the registration view with the Cursor armed, and doesn't come back into a viewport", () => {
        const ws = workspaceWith(3);
        ws.openRegistrationView(7, "img01", "img02");
        ws.arm("registration");
        ws.prune(["img02", "img03"]);
        expect(ws.registrationView).toBeNull();
        expect(ws.armedTool).toBe("cursor");
        expect(ws.slots.map((slot) => slot.imageId)).not.toContain("img01");
    });

    it("writes a recorded slice index into v= for a shown image", () => {
        const writeUrl = vi.fn();
        const ws = workspaceWith(2, {}, writeUrl);
        ws.recordIndex("img01", 12, 128);
        expect(writeUrl).toHaveBeenLastCalledWith(
            expect.objectContaining({ v: [{ id: "img01", index: 12 }] }),
        );
        expect(ws.peekIndex("img01", 10)).toBeUndefined();
    });

    it("Opened order comes back after another order; added images go last", () => {
        const ws = new Workspace();
        ws.hydrate(
            [
                entry("b", { patient: "P-000502" }),
                entry("a", { patient: "P-000417" }),
            ],
            { ...NO_URL, arrange: "opened" },
        );
        ws.setArrange("visit");
        expect(ws.catalogue).toEqual(["a", "b"]);
        ws.setArrange("opened");
        ws.addImages([entry("c", { patient: "P-000100" })]);
        expect(ws.catalogue).toEqual(["b", "a", "c"]);
    });
});

describe("Workspace tools", () => {
    it("starts on the Cursor; a click on the armed tool returns to it, and Reset view resets the selected viewport and never arms", () => {
        const ws = workspaceWith(2);
        const reset = vi.fn();
        ws.attachViewport(0, { zoomPercent: 100, zoomBy: vi.fn(), reset });
        expect(ws.armedTool).toBe("cursor");
        ws.toggleTool("zoom");
        expect(ws.armedTool).toBe("zoom");
        ws.toggleTool("zoom");
        expect(ws.armedTool).toBe("cursor");
        ws.toggleTool("cursor");
        expect(ws.armedTool).toBe("cursor");
        ws.arm("segment");
        ws.toggleTool("reset");
        expect(reset).toHaveBeenCalledOnce();
        expect(ws.armedTool).toBe("segment");
    });
});

describe("Workspace.arm", () => {
    it.each(["distance", "circle", "segment", "etdrs"] as const)(
        "the registration view refuses %s, by button or key, and gives the reason; the grid takes it",
        (tool) => {
            const ws = workspaceWith(2);
            ws.openRegistrationView(12, "img01", "img02");
            ws.arm(tool);
            expect(ws.armedTool).toBe("cursor");
            ws.toggleTool(tool);
            expect(ws.armedTool).toBe("cursor");
            expect(ws.cantArmReason(tool)).toBe(
                "Not available in the registration view",
            );

            ws.closeRegistrationView();
            expect(ws.cantArmReason(tool)).toBeNull();
            ws.arm(tool);
            expect(ws.armedTool).toBe(tool);
        },
    );

    it("a refused tool leaves an armed form point field armed", () => {
        const persist = vi.fn();
        const ws = workspaceWith(2);
        ws.openRegistrationView(12, "img01", "img02");
        pointArming.arm({
            key: "form-point",
            persistChanges: persist,
        } as never);
        ws.toggleTool("distance");
        expect(pointArming.isArmed("form-point")).toBe(true);
        pointArming.disarm();
    });

    it("a tool the task hides never arms, from a key, the palette or Layers", () => {
        const ws = new Workspace({ hiddenTools: hiddenTools(["Measure"]) });
        ws.arm("distance");
        ws.toggleTool("circle");
        expect(ws.armedTool).toBe("cursor");
        ws.arm("zoom");
        expect(ws.armedTool).toBe("zoom");
    });
    it.each(["cursor", "registration"] as const)(
        "arming %s saves and drops an armed form point field, so a click only ever does one thing",
        (tool) => {
            const persist = vi.fn();
            pointArming.arm({
                key: "form-point",
                persistChanges: persist,
            } as never);
            workspaceWith(1).toggleTool(tool);
            expect(pointArming.session).toBeNull();
            expect(persist).toHaveBeenCalled();
        },
    );
});

describe("Draw toggles", () => {
    it("stay on between Segment's methods and turn off when another tool is armed", () => {
        const ws = new Workspace();
        ws.arm("segment");
        ws.questionable = true;
        ws.dilateErode = true;
        ws.arm("segment", "polygon");
        expect([ws.questionable, ws.dilateErode]).toEqual([true, true]);
        ws.arm("registration");
        expect([ws.questionable, ws.dilateErode]).toEqual([false, false]);
    });

    it("turn off when Segment is toggled back to the Cursor", () => {
        const ws = new Workspace();
        ws.arm("segment");
        ws.questionable = true;
        ws.dilateErode = true;
        ws.toggleTool("segment");
        expect(ws.armedTool).toBe("cursor");
        expect([ws.questionable, ws.dilateErode]).toEqual([false, false]);
    });
});
