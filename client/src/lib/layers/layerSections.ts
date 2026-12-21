/** Layers sections. */
export type LayerSectionId =
    | "segmentations"
    | "etdrs"
    | "registration"
    | "blend"
    | "blendSettings"
    | "distance"
    | "projection"
    | "localizer"
    | "angio";

/** The old panel name a task's `layout.hide` uses for each section. */
const HIDDEN_BY: Record<LayerSectionId, string | null> = {
    segmentations: "Segmentation",
    etdrs: "ETDRS",
    registration: "Registration",
    blend: "Registration",
    blendSettings: "Registration",
    distance: "Measure",
    // The projection shows segmentation content, so blinding segmentations hides it too.
    projection: "Segmentation",
    localizer: null, // No old panel had it, so no layout.hide name hides it.
    angio: "Rendering", // It sat in the old Rendering panel.
};

const ORDER: readonly LayerSectionId[] = [
    "segmentations",
    "etdrs",
    "registration",
    "blend",
    "blendSettings",
    "distance",
    "localizer",
    "projection",
    "angio",
];

export interface LayerSectionsInput {
    is2D: boolean;
    hasEtdrsSchema: boolean;
    hasRegistrationSchema: boolean;
    /** The viewport has a blend. */
    blend: boolean;
    /** The image is an OCT's `_proj` or links to a loaded OCT. */
    projection: boolean;
    /** The image is a loaded OCT's localizer. */
    localizer: boolean;
    /** The image is an OCT volume whose angio flow has attached. */
    angio: boolean;
    /** The task's `layout.hide`. */
    hide: readonly string[];
}

/** The sections an image gets: today's panel rules, then the task's `layout.hide`. */
export function layerSections(input: LayerSectionsInput): LayerSectionId[] {
    const applies: Record<LayerSectionId, boolean> = {
        segmentations: true,
        etdrs: input.is2D && input.hasEtdrsSchema,
        registration: input.is2D && input.hasRegistrationSchema,
        blend: input.blend,
        blendSettings: input.is2D && input.hasRegistrationSchema,
        distance: true,
        projection: input.projection,
        localizer: input.localizer,
        angio: input.angio,
    };
    return ORDER.filter((id) => {
        const hiddenBy = HIDDEN_BY[id];
        return applies[id] && !(hiddenBy && input.hide.includes(hiddenBy));
    });
}

/** The right-rail panels that hold layer sections. */
export type LayerPanel = "segmentations" | "overlays" | "display";

/** The panel a section sits in: segmentations, a blend's settings, or what else is drawn over the image. */
export function panelOf(id: LayerSectionId): LayerPanel {
    if (id === "segmentations") return "segmentations";
    if (id === "blendSettings") return "display";
    return "overlays";
}
