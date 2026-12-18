import { describe, expect, it } from "vitest";
import type { FormAnnotationGET } from "../../types/openapi_types";
import {
    defaultMoving,
    imageLines,
    newestLinking,
    pointBinding,
    registrationRows,
} from "./pointsets";

const pt = { x: 1, y: 2 };

/** A synthetic pointset registration of patient 1. */
function reg(
    id: number,
    form_data: Record<string, unknown>,
    over: Partial<FormAnnotationGET> = {},
): FormAnnotationGET {
    return {
        id,
        form_schema_id: 4,
        patient_id: 1,
        laterality: "R",
        image_id: "elsewhere",
        creator: { id: 5, name: "Grader 5" },
        form_data,
        ...over,
    } as unknown as FormAnnotationGET;
}

describe("registrationRows", () => {
    it("lists this eye's registrations with points here or created here, in id order", () => {
        const rows = registrationRows(
            [
                reg(14, { "inst-2": [pt] }), // no points here
                reg(12, { "inst-1": [pt] }),
                reg(11, {}, { image_id: "inst-1" }), // created here, empty
                reg(13, { "inst-1": [pt] }, { laterality: "L" }), // other eye
                reg(15, { "inst-1": [null] }), // only an empty slot here
                reg(16, { "inst-1": [pt] }, { form_schema_id: 9 }),
            ],
            {
                schemaId: 4,
                instanceId: "inst-1",
                patientId: 1,
                laterality: "R",
                imageLaterality: () => undefined,
            },
        );
        expect(rows.map((r) => r.id)).toEqual([11, 12]);
    });
});

describe("newestLinking", () => {
    it("is the newest registration with a placed point on both images, null when none has", () => {
        const all = [
            reg(12, { a: [pt], b: [pt] }),
            reg(13, { a: [pt], b: [null, pt] }),
            reg(14, { a: [pt], b: [null] }), // no placed point on b
            reg(15, { a: [pt], c: [pt] }),
        ];
        expect(newestLinking(all, "a", "b")?.id).toBe(13);
        expect(newestLinking(all, "b", "c")).toBeNull();
    });
});

describe("imageLines", () => {
    const loaded = [
        { id: "inst-1", name: "CF · 2022-05-10", device: "Topcon Maestro2" },
        { id: "inst-2", name: "FAF · 2024-03-12", device: "" },
    ];

    it("puts this image first, reads a gap as '2 · no 3' and names unloaded images by public ID", () => {
        const lines = imageLines(
            { gone: [pt], "inst-2": [pt, pt, null], "inst-1": [pt, pt, pt] },
            "inst-1",
            loaded,
        );
        expect(lines).toEqual([
            {
                name: "This CF · 2022-05-10",
                device: "Topcon Maestro2",
                points: "3 points",
                gap: false,
            },
            {
                name: "FAF · 2024-03-12",
                device: "",
                points: "2 · no 3",
                gap: true,
            },
            { name: "gone (not loaded)", device: "", points: "", gap: false },
        ]);
    });

    it("says this image has no points when it is not in the registration yet, and gives nothing for an empty registration", () => {
        expect(imageLines({ "inst-2": [pt] }, "inst-1", loaded)?.[0]).toEqual({
            name: "This CF · 2022-05-10",
            device: "Topcon Maestro2",
            points: "no points",
            gap: false,
        });
        expect(imageLines({ "inst-2": [null] }, "inst-1", loaded)).toBeNull();
    });
});

describe("pointBinding", () => {
    const mine = { id: 7, creator: { id: 1 } } as never;
    const theirs = { id: 8, creator: { id: 2 } } as never;
    const canEdit = (a: { creator: { id: number } }) => a.creator.id === 1;
    const base = {
        armed: true,
        hidden: false,
        is2D: true,
        canEdit,
    } as const;

    it("P edits the selected pointset while armed; with none selected it says to select one; a colleague's is read-only and says so", () => {
        expect(pointBinding({ ...base, selected: mine })).toEqual({
            id: 7,
            canEdit: true,
            reason: null,
        });
        expect(pointBinding({ ...base, armed: false, selected: mine })).toEqual(
            { id: 7, canEdit: false, reason: null },
        );
        expect(pointBinding({ ...base, selected: null })).toEqual({
            id: null,
            canEdit: false,
            reason: "Select a registration to add points",
        });
        expect(pointBinding({ ...base, selected: theirs })).toEqual({
            id: 8,
            canEdit: false,
            reason: "Another grader's registration can't be edited.",
        });
    });

    it("hidden by the task, nothing shows and nothing is asked; on a B-scan it says where points go", () => {
        const none = { id: null, canEdit: false };
        expect(
            pointBinding({
                ...base,
                hidden: true,
                selected: mine,
            }),
        ).toEqual({ ...none, reason: null });
        expect(pointBinding({ ...base, is2D: false, selected: mine })).toEqual({
            ...none,
            reason: "Registration points go on a fundus or en-face image. Select one.",
        });
    });
});

describe("defaultMoving", () => {
    // Fixed is inst-1 with four points; inst-2 pairs once, inst-3 four times, inst-4 never, inst-5 ties inst-3.
    const data = {
        "inst-1": [pt, pt, pt, pt],
        "inst-2": [pt, null, null, null],
        "inst-3": [pt, pt, pt, pt],
        "inst-4": [],
        "inst-5": [pt, pt, pt, pt],
    };
    const candidates = ["1", "2", "3", "4", "5"].map((n) => ({
        imageId: `img-${n}`,
        instanceId: `inst-${n}`,
    }));

    it("takes the image with the most pairs with Fixed, the first in strip order on a tie; none with a pair gives none", () => {
        expect(defaultMoving(data, "inst-1", candidates)).toBe("img-3");
        expect(
            defaultMoving({ "inst-1": [pt] }, "inst-1", candidates),
        ).toBeNull();
    });
});
