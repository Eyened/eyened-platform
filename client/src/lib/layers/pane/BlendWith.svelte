<!--
@component
"With" in the blend's pane: the other image, picked from this eye's images with the registration that would line each one up.
-->
<script lang="ts">
    import { getThumbUrl } from "$lib/data-loading/utils";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { eyeLabel } from "$lib/workspace/imageMeta";
    import { getContext } from "svelte";
    import type { ViewportBlend } from "../viewportBlend.svelte";
    import BlendList from "./BlendList.svelte";

    let { blend }: { blend: ViewportBlend } = $props();
    const globalContext = getContext<GlobalContext>("globalContext");
    const { image, viewerWindowContext: win } =
        getContext<ViewerContext>("viewerContext");
    const eye = eyeLabel(image.instance.laterality);

    // The blend is what is selected here, so no registration is.
    const entries = $derived(
        blend.withList(null, globalContext.user.id).entries,
    );
    const current = $derived(blend.other);
    const text = $derived(
        entries.find((e) => e.imageId === current?.image_id)?.name ??
            (current ? blend.nameOf(current).name : ""),
    );

    function pick(imageId: string) {
        const entry = entries.find((e) => e.imageId === imageId);
        if (entry) blend.setWith(imageId, entry.registrationId);
    }
</script>

<BlendList
    label="With"
    {text}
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
