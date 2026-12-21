import { describe, expect, it } from "vitest";
import type { FormAnnotationGET } from "../../types/openapi_types";
import {
    defaultMoving,
    imageLines,
    linkedImagesLine,
    linkingRegistrations,
    openingPair,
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

describe("linkingRegistrations", () => {
    it("are the registrations with a placed point on both images, newest first", () => {
        const all = [
            reg(12, { a: [pt], b: [pt] }),
            reg(13, { a: [pt], b: [null, pt] }),
            reg(14, { a: [pt], b: [null] }), // no placed point on b
            reg(15, { a: [pt], c: [pt] }),
        ];
        expect(linkingRegistrations(all, "a", "b").map((r) => r.id)).toEqual([
            13, 12,
        ]);
        expect(linkingRegistrations(all, "b", "c")).toEqual([]);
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
    const theirs = { id: 8, creator: { id: 2, name: "A. Jansen" } } as never;
    const canEdit = (a: { creator: { id: number } }) => a.creator.id === 1;
    const base = {
        armed: true,
        hidden: false,
        is2D: true,
        blend: false,
        lone: false,
        unsaved: false,
        canEdit,
    } as const;

    it("R edits the view's registration while armed; with none (the grid) it asks nothing; a colleague's is read-only and says so", () => {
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
            reason: null,
        });
        expect(pointBinding({ ...base, selected: theirs })).toEqual({
            id: 8,
            canEdit: false,
            reason: "Read only: A. Jansen's registration. Step through its pairs; placing is off",
        });
    });

    it("in the grid with no other image of this eye open, says to open one", () => {
        expect(pointBinding({ ...base, lone: true, selected: null })).toEqual({
            id: null,
            canEdit: false,
            reason: "Open a second image of this eye to register",
        });
    });

    it("places the view's New registration, unsaved, as the grader's own", () => {
        expect(
            pointBinding({ ...base, unsaved: true, selected: null }),
        ).toEqual({ id: null, canEdit: true, reason: null });
    });

    it("in the registration view's Blend, places nothing and says where points go", () => {
        expect(pointBinding({ ...base, blend: true, selected: mine })).toEqual({
            id: null,
            canEdit: false,
            reason: "Registration places points in Fixed and Moving, not in Blend",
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
            reason: "Registration works on a fundus or en-face image. Select one.",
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

describe("linkedImagesLine", () => {
    // This image is a CF F2 of 2024; the registration also has a CF F2 of 2021, an IR, a FAF and a UWF.
    const names: Record<string, { modality: string; date: string }> = {
        here: { modality: "CF F2", date: "2024-03-12" },
        cf: { modality: "CF F2", date: "2021-06-03" },
        ir: { modality: "IR", date: "2024-03-12" },
        faf: { modality: "FAF", date: "2023-01-20" },
        uwf: { modality: "UWF", date: "2022-11-02" },
    };
    const nameOf = (id: string) => names[id] ?? null;

    it("names each other image with its pairs with this one, the year only where a modality repeats", () => {
        const data = {
            here: [pt, pt, pt, pt, pt],
            cf: [pt, pt, pt, pt, pt],
            ir: [pt, pt, pt, null, null],
            faf: [pt, pt, pt, pt],
            uwf: [null, pt, pt, pt, null],
        };
        expect(linkedImagesLine(data, "here", nameOf)).toBe(
            "CF F2 2021 (5), IR (3), FAF (4), UWF (3)",
        );
    });

    it("counts no pairs where this image has no points, names an image it can't name by its public ID, and is empty with no other image", () => {
        expect(
            linkedImagesLine(
                { ir: [pt], faf: [pt], "inst-9": [pt], gone: [null] },
                "here",
                nameOf,
            ),
        ).toBe("IR (0), FAF (0), inst-9 (0)");
        expect(linkedImagesLine({ here: [pt] }, "here", nameOf)).toBe("");
    });
});

describe("openingPair", () => {
    const open = ["1", "2", "3", "4"].map((n) => ({
        imageId: `img-${n}`,
        instanceId: `inst-${n}`,
    }));
    const here = open[0];

    it("opens on this image with the image that has the most pairs with it", () => {
        const data = {
            "inst-1": [pt, pt],
            "inst-2": [pt, null],
            "inst-3": [pt, pt],
        };
        expect(openingPair(data, here, open)).toEqual({
            fixed: "img-1",
            moving: "img-3",
        });
    });

    it("with no points on this image opens on the open pair with the most pairs, the earlier one as Fixed", () => {
        const data = {
            "inst-2": [pt, null, pt],
            "inst-3": [pt, pt, pt],
            "inst-4": [pt, pt, pt],
            "inst-9": [pt, pt, pt], // not open
        };
        expect(openingPair(data, here, open)).toEqual({
            fixed: "img-3",
            moving: "img-4",
        });
    });

    it("with no pair among the open images opens on this image, Moving empty", () => {
        expect(
            openingPair({ "inst-2": [pt], "inst-9": [pt] }, here, open),
        ).toEqual({ fixed: "img-1", moving: null });
    });
});
