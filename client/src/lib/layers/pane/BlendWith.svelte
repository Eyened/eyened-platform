<!--
@component
"With": a blend's other image, picked from this eye's images with the registration that would line each one up. In the blend's pane, and in the options bar as Blend's list, which ends with Series.
-->
<script lang="ts">
    import { getThumbUrl } from "$lib/data-loading/utils";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { eyeLabel } from "$lib/workspace/imageMeta";
    import type { WithEntry } from "../blendLists";
    import type { ViewportBlend } from "../viewportBlend.svelte";
    import BlendList from "./BlendList.svelte";

    let {
        blend,
        viewerContext,
        entries,
        describedBy,
        open = $bindable(false),
        onpick,
        onseries,
    }: {
        blend: ViewportBlend;
        /** The blend's viewport's. */
        viewerContext: ViewerContext;
        entries: readonly WithEntry[];
        /** As BlendList's. */
        describedBy?: string;
        open?: boolean;
        onpick: (entry: WithEntry) => void;
        /** Offers Series too. */
        onseries?: () => void;
    } = $props();
    const SERIES = "series";
    const { image, viewerWindowContext: win } = $derived(viewerContext);
    const eye = $derived(eyeLabel(image.instance.laterality));

    // A series, or a blend that was removed, has no other image, though it remembers one.
    const current = $derived(
        blend.active && blend.mode !== "series" ? blend.other : null,
    );
    const inSeries = $derived(
        onseries !== undefined && blend.mode === "series",
    );
    const text = $derived(
        inSeries
            ? "Series"
            : (entries.find((e) => e.imageId === current?.image_id)?.name ??
                  (current ? blend.nameOf(current).name : "")),
    );

    function pick(imageId: string) {
        if (imageId === SERIES) return onseries?.();
        const entry = entries.find((e) => e.imageId === imageId);
        if (entry) onpick(entry);
    }
</script>

<BlendList
    label="With"
    {text}
    placeholder="Choose an image"
    {describedBy}
    bind:open
    heading="This eye{eye ? ` · ${eye}` : ''}"
    options={entries.map((e) => ({
        value: e.imageId,
        name: e.name,
        line: e.line,
        off: e.registrationId === null,
        thumb: getThumbUrl(win.images.get(e.imageId)!.instance),
    }))}
    last={onseries && {
        value: SERIES,
        name: "Series",
        line: blend.canWalk
            ? undefined
            : "It needs another image lined up with this one",
        off: !blend.canWalk,
    }}
    value={inSeries ? SERIES : (current?.image_id ?? "")}
    empty="No image of this eye is lined up with this one"
    onpick={pick}
/>
