import { deletePointAt } from "$lib/forms/pointMutations";
import type { ImagePoint, PointList } from "$lib/forms/pointSchema";

/** A registration's point lists by public ID. Point k on every image is one landmark. */
type Lists = Record<string, PointList | undefined>;

const lists = (formData: unknown): Lists =>
    formData && typeof formData === "object" ? (formData as Lists) : {};

const placed = (list: PointList | undefined, i: number) => list?.[i] != null;

/** The index a new pair takes: one past the highest point any image uses, so it never joins another image's point. */
export function newPairIndex(formData: unknown): number {
    let next = 0;
    for (const list of Object.values(lists(formData)))
        list?.forEach((point, i) => {
            if (point != null) next = Math.max(next, i + 1);
        });
    return next;
}

/** Where the stepper starts: the first pair missing its Moving point, else the first pair; null without pairs. */
export function startPair(
    formData: unknown,
    fixed: string,
    moving: string | null,
): number | null {
    const indices = pairIndices(formData, fixed, moving, null);
    const data = lists(formData);
    const missing = indices.find(
        (i) => placed(data[fixed], i) && !placed(moving ? data[moving] : [], i),
    );
    return missing ?? indices[0] ?? null;
}

/** Where the stepper goes after pair `after` is finished: the next pair missing its Moving point, else the first one; null when none misses it. */
export function missingMovingAfter(
    formData: unknown,
    fixed: string,
    moving: string,
    after: number,
): number | null {
    const data = lists(formData);
    const missing = pairIndices(formData, fixed, moving, null).filter(
        (i) => placed(data[fixed], i) && !placed(data[moving], i),
    );
    return missing.find((i) => i > after) ?? missing[0] ?? null;
}

/** The half-placed pair the registration view holds: one point, in Fixed or Moving, not stored. */
export interface HalfPair {
    index: number;
    role: "fixed" | "moving";
    point: ImagePoint;
}

/** The pairs the stepper counts, as point indices: each one Fixed or Moving has, and the half pair's. */
export function pairIndices(
    formData: unknown,
    fixed: string,
    moving: string | null,
    half: HalfPair | null,
): number[] {
    const data = lists(formData);
    const length = Math.max(
        data[fixed]?.length ?? 0,
        moving ? (data[moving]?.length ?? 0) : 0,
        half ? half.index + 1 : 0,
    );
    const indices: number[] = [];
    for (let i = 0; i < length; i++)
        if (
            placed(data[fixed], i) ||
            (moving !== null && placed(data[moving], i)) ||
            half?.index === i
        )
            indices.push(i);
    return indices;
}

/** The stepper's pair: the half pair's, else the pair it was put on while that is still a pair, else where it starts. */
export function currentPair(
    formData: unknown,
    fixed: string,
    moving: string | null,
    pinned: number | null,
    half: HalfPair | null,
): number | null {
    if (half) return half.index;
    return pinned !== null &&
        pairIndices(formData, fixed, moving, null).includes(pinned)
        ? pinned
        : startPair(formData, fixed, moving);
}

function withPoint(
    list: PointList | undefined,
    index: number,
    point: ImagePoint,
): PointList {
    const copy = [...(list ?? [])];
    while (copy.length < index) copy.push(null);
    copy[index] = point;
    return copy;
}

/**
 * A click in Fixed or Moving fills that side of the stepper's pair, or starts a new pair when that side is placed; a point without its partner is held as the half pair, which a second click on its side moves.
 * A point that completes its pair returns the whole registration to save.
 */
export function placeInPair(
    formData: unknown,
    ids: { fixed: string; moving: string | null },
    role: HalfPair["role"],
    current: number | null,
    half: HalfPair | null,
    point: ImagePoint,
): { pair: number; half: HalfPair | null; save: Lists | null } {
    const data = lists(formData);
    const here = ids[role]!;
    const there = ids[role === "fixed" ? "moving" : "fixed"];
    if (half?.role === role)
        return { pair: half.index, half: { ...half, point }, save: null };
    let index = half?.index ?? current;
    if (index === null || placed(data[here], index))
        index = newPairIndex(formData);
    const partner = half?.point ?? (there ? data[there]?.[index] : null);
    if (!partner)
        return { pair: index, half: { index, role, point }, save: null };
    const save = { ...data, [here]: withPoint(data[here], index, point) };
    if (half && there) save[there] = withPoint(data[there], index, half.point);
    return { pair: index, half: null, save };
}

/** What the stepper adds to a saved pair: the side it misses, and the other images that share its Fixed point. */
export function pairNotes(
    formData: unknown,
    ids: { fixed: string; moving: string | null },
    index: number,
): { missing: "Fixed" | "Moving" | null; shared: string[] } {
    const data = lists(formData);
    const { fixed, moving } = ids;
    const missing = !placed(data[fixed], index)
        ? "Fixed"
        : moving !== null && !placed(data[moving], index)
          ? "Moving"
          : null;
    const shared = placed(data[fixed], index)
        ? Object.keys(data).filter(
              (id) => id !== fixed && id !== moving && placed(data[id], index),
          )
        : [];
    return { missing, shared };
}

/**
 * Delete pair on a saved pair: the Moving point goes, and the Fixed point too unless another image has that number, so other images' pairs stay.
 * Returns the whole registration without them, or null when there is nothing to remove.
 */
export function deletePair(
    formData: unknown,
    ids: { fixed: string; moving: string | null },
    index: number,
): Lists | null {
    const data = lists(formData);
    const { fixed, moving } = ids;
    const kept = pairNotes(formData, ids, index).shared.length > 0;
    const gone = [moving, kept ? null : fixed].filter(
        (id): id is string => id !== null && placed(data[id], index),
    );
    if (!gone.length) return null;
    const save = { ...data };
    for (const id of gone) {
        const list = deletePointAt(save[id]!, index, true);
        if (list.length) save[id] = list;
        else delete save[id];
    }
    return save;
}
