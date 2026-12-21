<!--
@component
"Lined up by" in the blend's pane: the registration that lines its two images up.
-->
<script lang="ts">
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import { getContext } from "svelte";
    import type { ViewportBlend } from "../viewportBlend.svelte";
    import BlendList from "./BlendList.svelte";

    let { blend }: { blend: ViewportBlend } = $props();
    const globalContext = getContext<GlobalContext>("globalContext");

    const entries = $derived(blend.linedUpByList(globalContext.user.id));
    const current = $derived(blend.registration?.id);
</script>

<BlendList
    label="Lined up by"
    text={current === undefined ? "" : `Registration [${current}]`}
    placeholder="Choose a registration"
    options={entries.map((e) => ({
        value: String(e.id),
        name: e.name,
        line: e.line,
        off: e.off,
    }))}
    value={current === undefined ? "" : String(current)}
    empty="No registration has points on both images"
    onpick={(id) => blend.setWith(blend.other!.image_id, Number(id))}
/>
