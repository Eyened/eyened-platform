/** Why G can't place a grid in a viewport; null when it can. */
export function cantPlaceGridReason(viewport: {
    is3D: boolean;
    /** Whether the last grid placed there is being saved. */
    saving: boolean;
}): string | null {
    if (viewport.saving)
        return "The grid is still being saved. Try again in a moment";
    return viewport.is3D
        ? "An ETDRS grid goes on a fundus or en-face image, not a B-scan."
        : null;
}
