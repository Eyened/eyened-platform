import {
    GROUPS,
    TOOLS,
    type ToolDef,
    type ToolGroup,
    type ToolId,
} from "./registry";

export const SLOT_PX = 40;
export const GAP_PX = 12;

/** One band's tools: a run of slots between two gaps. */
export interface Section {
    group: ToolGroup;
    tools: ToolDef[];
}

/** The tools by band, in registry order, without the task's hidden tools. */
export function paletteSections(hidden: readonly ToolId[] = []): Section[] {
    return GROUPS.map((group) => ({
        group,
        tools: TOOLS.filter((t) => t.group === group && !hidden.includes(t.id)),
    })).filter((s) => s.tools.length > 0);
}

/** Height the flat palette needs: a slot per tool and a gap between bands. */
export function flatHeight(sections: Section[]): number {
    const slots = sections.reduce((n, s) => n + s.tools.length, 0);
    return slots * SLOT_PX + (sections.length - 1) * GAP_PX;
}

/** Two layouts, one threshold: flat while every slot fits, else one slot per band. */
export function paletteLayout(
    available: number,
    sections: Section[],
): "flat" | "flyout" {
    return available >= flatHeight(sections) ? "flat" : "flyout";
}
