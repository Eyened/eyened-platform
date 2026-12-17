import { formAnnotations } from "$lib/data";
import type { Registration } from "$lib/registration/registration.svelte";
import type { Position, Position2D } from "$lib/types";
import type { Overlay } from "../viewer-utils";
import type { ViewerContext } from "../viewerContext.svelte";
import { cased, casedText } from "./casing";
import { ETDRS_CIRCLES } from "./etdrsCircles";

// Carbon magenta 40, over a darker casing: on a bright fundus the default casing leaves it under 3:1.
const AI_COLOUR = "#ff7eb6";
const AI_CASING = "rgba(0, 0, 0, 0.8)";

/** The marks on the fovea and the disc edge of a grid being placed. */
const MARK_COLOUR = "rgba(0, 255, 0, 1)";
/** A mark's radius in viewer pixels, where a press also hits it: more than the 12 px a 24 px target needs. */
export const MARK_PX = 16;

export type etdrsGridType = {
    image_id: string;
    form_data: {
        fovea: { x: number; y: number };
        disc_edge: { x: number; y: number };
    };
};

/** Live FormAnnotation from the store; a static snapshot: the AI grid, which also rings its two points; or the grid being placed here, which marks its points and may have only its fovea. */
export type ETDRSGridSource =
    | { kind: "annotation"; id: number }
    | { kind: "snapshot"; data: etdrsGridType }
    | { kind: "draft"; draft: { readonly points: GridData } };

/** A grid's points. One being placed may have only its fovea, and an older stored one may lack either. */
export type GridData = { fovea?: Position2D; disc_edge?: Position2D };

/**
 * ETDRS landmarks are always en-face 2D `(x, y)`. An OCT volume's en-face plane is `${id}_proj`, so map from that node and never through OCTToProj, which remaps `index → y`.
 * A plain CF id has no proj edge and stays as is.
 */
function enfaceSourceId(
    registration: Registration,
    gridImageId: string,
): string {
    if (gridImageId.endsWith("_proj")) return gridImageId;
    const projId = `${gridImageId}_proj`;
    return registration.getRegistrationItem(gridImageId, projId)
        ? projId
        : gridImageId;
}

/** A grid's fovea and disc edge in another image's pixels, through registration; null for a point that is missing or doesn't map. */
export function gridPointsIn(
    registration: Registration,
    gridImageId: string,
    data: GridData | null | undefined,
    imageId: string,
): { fovea: Position2D | null; discEdge: Position2D | null } {
    const source = enfaceSourceId(registration, gridImageId);
    const map = (p: Position2D | undefined) =>
        p
            ? (registration.mapPosition(source, imageId, {
                  x: p.x,
                  y: p.y,
                  index: 0,
              } as Position) ?? null)
            : null;
    return { fovea: map(data?.fovea), discEdge: map(data?.disc_edge) };
}

/** The three rings' radii in mm; the spokes run from the first to the last. */
const RING_RADII_MM = [0.5, 1.5, 3];

/** Viewer pixels per mm in a grid whose fovea and disc edge are drawn at these points. */
function gridPxPerMm(
    fovea: Position2D,
    discEdge: Position2D,
    radiusFraction: number,
): number {
    return (
        (1 / 3) *
        radiusFraction *
        Math.hypot(discEdge.x - fovea.x, discEdge.y - fovea.y)
    );
}

/** How far a point is from the nearest ring or spoke of a grid, all in viewer pixels. */
export function distanceToGrid(
    p: Position2D,
    fovea: Position2D,
    discEdge: Position2D,
    radiusFraction: number,
): number {
    const pxPerMm = gridPxPerMm(fovea, discEdge, radiusFraction);
    // The spokes are the two diagonals, so one quadrant stands for all four.
    const dx = Math.abs(p.x - fovea.x);
    const dy = Math.abs(p.y - fovea.y);
    const r = Math.hypot(dx, dy);
    const along = Math.min(
        3 * pxPerMm,
        Math.max(0.5 * pxPerMm, (dx + dy) / Math.SQRT2),
    );
    const spoke = Math.hypot(dx - along / Math.SQRT2, dy - along / Math.SQRT2);
    return Math.min(
        spoke,
        ...RING_RADII_MM.map((mm) => Math.abs(r - mm * pxPerMm)),
    );
}

/** Whether a point is within a grid's outer ring, all in viewer pixels. */
export function isInsideGrid(
    p: Position2D,
    fovea: Position2D,
    discEdge: Position2D,
    radiusFraction: number,
): boolean {
    return (
        Math.hypot(p.x - fovea.x, p.y - fovea.y) <=
        3 * gridPxPerMm(fovea, discEdge, radiusFraction)
    );
}

export class ETDRSGridItemOverlay implements Overlay {
    lineWidth = 1;
    strokeStyle = "rgba(255,255,255, 1)";
    name: string = "ETRDR grid item";

    constructor(
        private readonly source: ETDRSGridSource,
        private readonly registration: Registration,
        private readonly settings: { radiusFraction: number },
    ) {}

    /** Back-compat: FormAnnotation-like or etdrsGridType snapshot. */
    static fromAnnotationLike(
        annotation: etdrsGridType & { id?: number },
        registration: Registration,
        settings: { radiusFraction: number },
    ) {
        if (typeof annotation.id === "number") {
            return new ETDRSGridItemOverlay(
                { kind: "annotation", id: annotation.id },
                registration,
                settings,
            );
        }
        return new ETDRSGridItemOverlay(
            { kind: "snapshot", data: annotation },
            registration,
            settings,
        );
    }

    private resolveGrid(
        source: Exclude<ETDRSGridSource, { kind: "draft" }>,
    ): etdrsGridType | undefined {
        if (source.kind === "snapshot") {
            return source.data;
        }
        const annotation = formAnnotations.get(source.id);
        if (!annotation?.form_data) return undefined;
        return {
            image_id: String(annotation.image_id ?? ""),
            form_data: annotation.form_data as etdrsGridType["form_data"],
        };
    }

    repaint(viewerContext: ViewerContext) {
        if (this.source.kind === "draft") {
            this.paintDraft(viewerContext, this.source.draft.points);
            return;
        }
        const resolved = this.resolveGrid(this.source);
        if (!resolved) return;
        const { fovea, discEdge } = gridPointsIn(
            this.registration,
            String(resolved.image_id),
            resolved.form_data,
            viewerContext.image.image_id,
        );
        if (!fovea || !discEdge) return;
        this.paint(viewerContext.context2D, viewerContext, fovea, discEdge);
        if (this.source.kind === "snapshot")
            this.paintAiPoints(viewerContext.context2D, viewerContext, [
                fovea,
                discEdge,
            ]);
    }

    /** The points placed so far, and the rings once both are. */
    private paintDraft(
        viewerContext: ViewerContext,
        { fovea, disc_edge }: GridData,
    ) {
        const ctx = viewerContext.context2D;
        if (fovea && disc_edge)
            this.paint(ctx, viewerContext, fovea, disc_edge);
        for (const [point, name] of [
            [fovea, "Fovea"],
            [disc_edge, "Disc edge"],
        ] as const) {
            if (!point) continue;
            const { x, y } = viewerContext.imageToViewerCoordinates(point);
            ctx.strokeStyle = MARK_COLOUR;
            ctx.fillStyle = MARK_COLOUR;
            ctx.lineWidth = 2;
            ctx.font = "16px sans-serif";
            ctx.textAlign = "start";
            ctx.beginPath();
            ctx.arc(x, y, MARK_PX, 0, 2 * Math.PI);
            ctx.moveTo(x - MARK_PX, y);
            ctx.lineTo(x + MARK_PX, y);
            ctx.moveTo(x, y - MARK_PX);
            ctx.lineTo(x, y + MARK_PX);
            cased(ctx, () => ctx.stroke());
            casedText(ctx, name, x + MARK_PX, y + MARK_PX + 12);
        }
    }

    private paint(
        ctx: CanvasRenderingContext2D,
        viewerContext: ViewerContext,
        fovea: Position2D,
        diskBorder: Position2D,
    ) {
        ctx.lineWidth = this.lineWidth;
        ctx.strokeStyle = this.strokeStyle;
        ctx.fillStyle = this.strokeStyle;
        ctx.font = "14px Arial";
        ctx.imageSmoothingEnabled = true;

        const p_fovea = viewerContext.imageToViewerCoordinates(fovea);
        const p_diskBorder = viewerContext.imageToViewerCoordinates(diskBorder);

        const pix_per_mm = gridPxPerMm(
            p_fovea,
            p_diskBorder,
            this.settings.radiusFraction,
        );

        // One path, so a casing never covers a line drawn before it.
        ctx.beginPath();
        for (const mm of RING_RADII_MM) {
            const r = mm * pix_per_mm;
            ctx.moveTo(p_fovea.x + r, p_fovea.y);
            ctx.ellipse(p_fovea.x, p_fovea.y, r, r, 0, 0, 2 * Math.PI);
        }
        const r = 0.5 * Math.sqrt(2) * pix_per_mm;
        for (const sdx of [-1, 1]) {
            for (const sdy of [-1, 1]) {
                ctx.moveTo(
                    p_fovea.x + 0.5 * sdx * r,
                    p_fovea.y + 0.5 * sdy * r,
                );
                ctx.lineTo(p_fovea.x + 3 * sdx * r, p_fovea.y + 3 * sdy * r);
            }
        }
        cased(ctx, () => ctx.stroke());

        // Draw additionalCircles legend with labels (bottom-left), if size allows
        const r_max = 0.5 * ETDRS_CIRCLES.O2 * pix_per_mm;
        const y = viewerContext.viewerSize.height - 10 - r_max;
        let x = 10;
        if (r_max < 0.1 * viewerContext.viewerSize.height) {
            for (const [name, diameter] of Object.entries(ETDRS_CIRCLES)) {
                ctx.lineWidth = this.lineWidth;
                ctx.strokeStyle = this.strokeStyle;
                const r = diameter / 2;
                x += r * pix_per_mm;
                ctx.beginPath();
                ctx.ellipse(
                    x,
                    y,
                    r * pix_per_mm,
                    r * pix_per_mm,
                    0,
                    0,
                    2 * Math.PI,
                );
                cased(ctx, () => ctx.stroke());
                casedText(ctx, name, x, y - r_max - 5);
                x += Math.max(r * pix_per_mm, 20);
                x += 10;
            }
        }
    }

    /** The model's fovea and disc edge: dashed rings labelled "AI". */
    private paintAiPoints(
        ctx: CanvasRenderingContext2D,
        viewerContext: ViewerContext,
        points: Position2D[],
    ) {
        ctx.strokeStyle = AI_COLOUR;
        ctx.fillStyle = AI_COLOUR;
        ctx.lineWidth = 2;
        ctx.font = "12px 'IBM Plex Sans', sans-serif";
        ctx.textAlign = "start";
        for (const point of points) {
            const p = viewerContext.imageToViewerCoordinates(point);
            ctx.beginPath();
            ctx.arc(p.x, p.y, 6, 0, 2 * Math.PI);
            ctx.setLineDash([3, 2]);
            cased(ctx, () => ctx.stroke(), AI_CASING);
            ctx.setLineDash([]);
            casedText(ctx, "AI", p.x + 8, p.y - 5, AI_CASING);
        }
    }
}
