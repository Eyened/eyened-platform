import { describe, expect, it } from "vitest";
import type { FormAnnotationGET } from "../../types/openapi_types";
import { linedUpByList, withList, type ListImage } from "./blendLists";

const ME = 5;
const pt = { x: 1, y: 2 };
/** Registration `id` by a grader, with this many points placed on each image. */
const reg = (
    id: number,
    creatorId: number,
    points: Record<string, number>,
): FormAnnotationGET =>
    ({
        id,
        creator: { id: creatorId, name: `Grader ${creatorId}` },
        form_data: Object.fromEntries(
            Object.entries(points).map(([image, n]) => [
                image,
                Array.from({ length: n }, () => pt),
            ]),
        ),
    }) as unknown as FormAnnotationGET;
const image = (
    id: string,
    name: string,
    device = "Topcon TRC-NW8",
): ListImage => ({ imageId: id, instanceId: id, name, device });

const cf = image("cf", "CF · 2022-05-10");
const ir = image("ir", "IR · 2024-03-12");
const faf = image("faf", "FAF · 2024-03-12");
const old = image("old", "CF · 2020-06-03");

const list = (
    registrations: FormAnnotationGET[],
    over: Partial<Parameters<typeof withList>[0]> = {},
) =>
    withList({
        here: cf,
        others: [ir, faf, old],
        registrations,
        selected: null,
        me: ME,
        ...over,
    });

describe("withList", () => {
    it("names on each image's second line the newest registration with 3 pairs, its owner and its pairs, and counts the images no registration links", () => {
        expect(
            list([
                reg(12, ME, { cf: 4, ir: 4 }),
                reg(13, 7, { cf: 3, ir: 3, faf: 5 }),
                reg(14, ME, { cf: 2, ir: 2 }),
            ]),
        ).toEqual({
            entries: [
                {
                    imageId: "ir",
                    name: "IR · 2024-03-12",
                    line: "Registration [13] · Grader 7 · 3 pairs",
                    registrationId: 13,
                },
                {
                    imageId: "faf",
                    name: "FAF · 2024-03-12",
                    line: "Registration [13] · Grader 7 · 3 pairs",
                    registrationId: 13,
                },
            ],
            unregistered: 1,
        });
    });

    it("puts an image without 3 pairs after the usable ones, off, its reason first, from the registration with the most pairs", () => {
        const { entries, unregistered } = list([
            reg(12, ME, { cf: 2, ir: 2, old: 3 }),
            reg(13, ME, { cf: 3, ir: 1, old: 3 }),
        ]);
        expect(entries.map((e) => [e.imageId, e.registrationId])).toEqual([
            ["old", 13],
            ["ir", null],
        ]);
        expect(entries[1]!.line).toBe(
            "2 pairs: it needs 3 · Registration [12] · Yours",
        );
        expect(unregistered).toBe(1);
    });

    it("puts the image a selected registration links with the most pairs first, with that registration if it has 3", () => {
        const all = [
            reg(12, ME, { cf: 5, faf: 4, old: 5 }),
            reg(13, ME, { cf: 3, ir: 3, old: 3 }),
        ];
        const { entries } = list(all, { selected: 12 });
        expect(entries.map((e) => [e.imageId, e.registrationId])).toEqual([
            ["old", 12],
            ["ir", 13],
            ["faf", 12],
        ]);
        // Below 3 pairs the image still comes first, with the usual registration.
        const few = [...all, reg(14, ME, { cf: 2, faf: 2 })];
        expect(
            list(few, { selected: 14 }).entries.map((e) => [
                e.imageId,
                e.registrationId,
            ]),
        ).toEqual([
            ["faf", 12],
            ["ir", 13],
            ["old", 13],
        ]);
    });

    it("adds the device where two names read the same, this image's included", () => {
        const second = image("ir2", "IR · 2024-03-12", "Heidelberg Spectralis");
        const same = image("cf2", "CF · 2022-05-10", "Optos");
        const { entries } = list(
            [reg(12, ME, { cf: 3, ir: 3, ir2: 3, cf2: 3, faf: 3 })],
            { others: [ir, second, same, faf] },
        );
        expect(entries.map((e) => e.name)).toEqual([
            "IR · 2024-03-12 · Topcon TRC-NW8",
            "IR · 2024-03-12 · Heidelberg Spectralis",
            "CF · 2022-05-10 · Optos",
            "FAF · 2024-03-12",
        ]);
    });
});

describe("linedUpByList", () => {
    it("lists the registrations with points on both images, newest first, those below 3 pairs off with the reason", () => {
        expect(
            linedUpByList(
                "cf",
                "ir",
                [
                    reg(12, ME, { cf: 4, ir: 4 }),
                    reg(13, 7, { cf: 1, ir: 1 }),
                    reg(14, 7, { cf: 3, ir: 3 }),
                    reg(15, ME, { cf: 3, faf: 3 }),
                ],
                ME,
            ),
        ).toEqual([
            {
                id: 14,
                name: "Registration [14]",
                line: "3 pairs · Grader 7",
                off: false,
            },
            {
                id: 13,
                name: "Registration [13]",
                line: "1 pair: it needs 3 · Grader 7",
                off: true,
            },
            {
                id: 12,
                name: "Registration [12]",
                line: "4 pairs · Yours",
                off: false,
            },
        ]);
    });
});
