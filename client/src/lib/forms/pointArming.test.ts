import { describe, it, expect, beforeEach, vi } from "vitest";
import { FormPointSession, pointArming } from "./pointArming.svelte";
import type { PointSchemaAnalysis } from "./pointSchema";

const analysis: PointSchemaAnalysis = {
    cardinality: "list",
    addressing: "bare",
    pointObjectSchema: { type: "object" },
    sparse: false,
    enumExtras: [],
    coordinateSpace: "enface2d",
};

function makeSession(
    key: string,
    setFieldValue = vi.fn(),
    initialValue: unknown = [{ x: 1, y: 2 }],
) {
    return new FormPointSession({
        key,
        formId: 1,
        canEdit: true,
        pointStyle: "circle",
        radius: 8,
        color: "#0f0",
        form: "Lesion points #1",
        analysis,
        initialValue,
        setFieldValue,
    });
}

describe("FormPointSession", () => {
    it("reads and writes points for an image", () => {
        const session = makeSession("f1");
        expect(session.getPoints("img")).toEqual([{ x: 1, y: 2 }]);
        session.setPoints("img", [{ x: 3, y: 4 }]);
        expect(session.getPoints("img")).toEqual([{ x: 3, y: 4 }]);
    });

    it("persist writes the live value into the form", () => {
        const setFieldValue = vi.fn();
        const session = makeSession("f1", setFieldValue);
        session.persist();
        expect(setFieldValue).toHaveBeenCalledWith([{ x: 1, y: 2 }]);
    });
});

describe("pointArming", () => {
    beforeEach(() => {
        pointArming.session = null;
    });

    it("arms a session", () => {
        const session = makeSession("a");
        pointArming.arm(session);
        expect(pointArming.isArmed("a")).toBe(true);
        expect(pointArming.session).toBe(session);
    });

    it("persists the previous session when switching keys", () => {
        const persistA = vi.fn();
        const persistB = vi.fn();
        const a = makeSession("a", persistA);
        pointArming.arm(a);
        a.setPoints("img", [{ x: 3, y: 4 }]);
        pointArming.arm(makeSession("b", persistB));
        expect(pointArming.isArmed("b")).toBe(true);
        expect(persistA).toHaveBeenCalledWith([{ x: 3, y: 4 }]);
    });

    it("disarm is a no-op for a different key", () => {
        pointArming.arm(makeSession("a"));
        pointArming.disarm("other");
        expect(pointArming.isArmed("a")).toBe(true);
    });

    it("disarm clears the armed session", () => {
        pointArming.arm(makeSession("a"));
        pointArming.disarm("a");
        expect(pointArming.session).toBeNull();
    });

    it("disarm saves only what isn't saved yet", () => {
        const persist = vi.fn();
        const session = makeSession("a", persist);
        pointArming.arm(session);
        pointArming.disarm();
        expect(persist).not.toHaveBeenCalled();

        pointArming.arm(session);
        session.setPoints("img", [{ x: 3, y: 4 }]);
        session.persist();
        pointArming.disarm();
        expect(persist).toHaveBeenCalledTimes(1);

        pointArming.arm(session);
        session.setPoints("img", [{ x: 5, y: 6 }]);
        pointArming.disarm();
        expect(persist).toHaveBeenCalledTimes(2);
        expect(persist).toHaveBeenLastCalledWith([{ x: 5, y: 6 }]);
    });
});
