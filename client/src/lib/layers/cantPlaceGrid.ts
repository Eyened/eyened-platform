/** Why G can't place a grid in a viewport; null when it can. */
export function cantPlaceGridReason(viewport: {
    is3D: boolean;
}): string | null {
    return viewport.is3D
        ? "An ETDRS grid goes on a fundus or en-face image, not a B-scan."
        : null;
}
