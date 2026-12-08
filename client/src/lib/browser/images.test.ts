import { beforeEach, describe, expect, it } from "vitest";
import { instances } from "$lib/data/stores.svelte";
import type { ImageGET, StudyGET } from "../../types/openapi_types";
import { eyeSeries } from "./images";

const image = (id: string, laterality: "L" | "R") =>
    ({ id, laterality }) as unknown as ImageGET;

beforeEach(() => {
    instances.clear();
    for (const i of [
        image("oct", "R"),
        image("ir", "R"),
        image("cfi-r", "R"),
        image("cfi-l", "L"),
    ])
        instances.set(i.id, i);
});

describe("eyeSeries", () => {
    it("groups one eye's images by series, in series order, and leaves out a series with none of this eye", () => {
        const study = {
            series: [
                { id: 1, instance_ids: ["oct", "ir"] },
                { id: 2, instance_ids: ["cfi-r"] },
                { id: 3, instance_ids: ["cfi-l"] },
            ],
        } as unknown as StudyGET;
        expect(
            eyeSeries(study, "R").map((s) => [
                s.seriesId,
                s.images.map((i) => i.id),
            ]),
        ).toEqual([
            [1, ["oct", "ir"]],
            [2, ["cfi-r"]],
        ]);
    });
});
