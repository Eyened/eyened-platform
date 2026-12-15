import { BrushTool } from "$lib/viewer/tools/Brush";
import { EnhanceTool } from "$lib/viewer/tools/Enhance.svelte";
import { PolygonTool } from "$lib/viewer/tools/Polygon";
import type { PaintView } from "$lib/viewer/tools/segmentation";
import { SetBrushRadiusTool } from "$lib/viewer/tools/setBrushRadius";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type { ToolId } from "$lib/workspace/tools/registry";
import type { SegmentationContext } from "./segmentationContext.svelte";

/** Mounts the armed Draw tool on one viewer. The returned function writes any stroke in progress and removes them. */
export function bindDrawTool(input: {
    toolId: ToolId;
    viewerContext: ViewerContext;
    segmentationContext: SegmentationContext;
    workspace: PaintView;
    report: (message: string | null) => void;
}): () => void {
    const { toolId, viewerContext, workspace } = input;
    const deps = {
        viewerContext,
        segmentationContext: input.segmentationContext,
        view: workspace,
        report: input.report,
    };
    const tool =
        toolId === "polygon"
            ? new PolygonTool(deps)
            : toolId === "enhance"
              ? new EnhanceTool(deps)
              : new BrushTool(deps);
    const removers = [viewerContext.addOverlay(tool)];
    if (toolId !== "polygon")
        removers.push(
            viewerContext.addOverlay(
                new SetBrushRadiusTool(
                    viewerContext,
                    workspace,
                    () => workspace.remove,
                ),
            ),
        );
    return () => {
        tool.endDraw(viewerContext);
        for (const remove of removers) remove();
        viewerContext.resetCursor();
    };
}
