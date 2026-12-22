import type { LayersTarget, Workspace } from "$lib/workspace/workspace.svelte";

/** The viewport showing this image, the selected one first; for a point on a B-scan, a volume viewport. */
export function viewportForImage(
    workspace: Workspace,
    instanceId: string,
    volume: boolean,
): LayersTarget | undefined {
    const shows = (position: number) => {
        const layers = workspace.handleAt(position)?.layers;
        const image = layers?.viewerContext.image;
        return image &&
            image.instance.id === instanceId &&
            (!volume || image.is3D)
            ? layers
            : undefined;
    };
    return (
        shows(workspace.selected) ??
        workspace.slots.map((_, position) => shows(position)).find(Boolean)
    );
}
