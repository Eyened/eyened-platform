<!--
@component
"With": a blend's other image, picked from this eye's images with the registration that would line each one up. In the blend's pane, and in the options bar as Blend's list.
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
    }: {
        blend: ViewportBlend;
        /** The blend's viewport's. */
        viewerContext: ViewerContext;
        entries: readonly WithEntry[];
        /** As BlendList's. */
        describedBy?: string;
        open?: boolean;
        onpick: (entry: WithEntry) => void;
    } = $props();
    const { image, viewerWindowContext: win } = $derived(viewerContext);
    const eye = $derived(eyeLabel(image.instance.laterality));

    // A series, or a blend that was removed, has no other image, though it remembers one.
    const current = $derived(
        blend.active && blend.mode !== "series" ? blend.other : null,
    );
    const text = $derived(
        entries.find((e) => e.imageId === current?.image_id)?.name ??
            (current ? blend.nameOf(current).name : ""),
    );

    function pick(imageId: string) {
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
    value={current?.image_id ?? ""}
    empty="No image of this eye is registered with this one"
    onpick={pick}
/>
