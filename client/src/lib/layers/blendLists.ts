import { authorName } from "$lib/viewer-window/panelSegmentation/segmentationUtils";
import type { FormAnnotationGET } from "../../types/openapi_types";
import {
    defaultMoving,
    linkingRegistrations,
    MIN_PAIRS,
    pairCount,
} from "./pointsets";

/** An image as the lists name it. */
export interface ListImage {
    imageId: string;
    /** Its public ID, which registrations name it by. */
    instanceId: string;
    name: string;
    device: string;
}

/** An image to blend with. */
export interface WithEntry {
    imageId: string;
    name: string;
    /** The registration that would line it up, or why none can. */
    line: string;
    /** The registration a pick takes; null when none has the pairs, so the entry is off. */
    registrationId: number | null;
}

/** A registration to line a blend up by. */
export interface LinedUpByEntry {
    id: number;
    name: string;
    line: string;
    /** Too few pairs to pick it. */
    off: boolean;
}

const pairsText = (n: number) =>
    `${n} pair${n === 1 ? "" : "s"}${n < MIN_PAIRS ? `: it needs ${MIN_PAIRS}` : ""}`;

/**
 * The images a viewport's image can blend with: those a registration links to it, the ones with enough pairs first, and how many of the eye's others no registration links.
 * A selected registration puts the image it links with the most pairs first, lined up by it when it has the pairs.
 */
export function withList(input: {
    here: ListImage;
    /** This eye's other loaded 2D images, in strip order. */
    others: readonly ListImage[];
    registrations: readonly FormAnnotationGET[];
    /** The registration selected in the viewport. */
    selected: number | null;
    /** The grader's own user ID. */
    me: number;
}): { entries: WithEntry[]; unregistered: number } {
    const { here, others, registrations, selected, me } = input;
    const picked = registrations.find((r) => r.id === selected);
    const first = picked
        ? defaultMoving(picked.form_data, here.instanceId, others)
        : null;

    const entries = others.flatMap((image): WithEntry[] => {
        const linking = linkingRegistrations(
            registrations,
            here.instanceId,
            image.instanceId,
        ).map((r) => ({
            r,
            pairs: pairCount(r.form_data, here.instanceId, image.instanceId),
        }));
        if (linking.length === 0) return [];
        const enough = linking.filter(({ pairs }) => pairs >= MIN_PAIRS);
        const usable =
            enough.find(
                ({ r }) => image.imageId === first && r.id === selected,
            ) ?? enough[0];
        const { r, pairs } =
            usable ?? linking.reduce((a, b) => (b.pairs > a.pairs ? b : a));
        const by = `Registration [${r.id}] · ${authorName(r, me)}`;
        const twin = [here, ...others].some(
            (o) => o !== image && o.name === image.name,
        );
        return [
            {
                imageId: image.imageId,
                name:
                    twin && image.device
                        ? `${image.name} · ${image.device}`
                        : image.name,
                line: usable
                    ? `${by} · ${pairsText(pairs)}`
                    : `${pairsText(pairs)} · ${by}`,
                registrationId: usable ? r.id : null,
            },
        ];
    });
    const rank = (e: WithEntry) =>
        (e.registrationId === null ? 2 : 0) + (e.imageId === first ? 0 : 1);
    return {
        entries: entries.sort((a, b) => rank(a) - rank(b)),
        unregistered: others.length - entries.length,
    };
}

/** The registrations with points on both images, newest first. */
export function linedUpByList(
    here: string,
    other: string,
    registrations: readonly FormAnnotationGET[],
    me: number,
): LinedUpByEntry[] {
    return linkingRegistrations(registrations, here, other).map((r) => {
        const pairs = pairCount(r.form_data, here, other);
        return {
            id: r.id,
            name: `Registration [${r.id}]`,
            line: `${pairsText(pairs)} · ${authorName(r, me)}`,
            off: pairs < MIN_PAIRS,
        };
    });
}
