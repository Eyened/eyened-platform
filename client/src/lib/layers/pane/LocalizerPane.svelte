<!--
@component
The Selected pane for the localizer lines: the current B-scan's line or all of them, for every OCT the image localizes.
-->
<script lang="ts">
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { getContext } from "svelte";
    import type { LocalizerLines } from "../localizerLines.svelte";
    import { localizedOcts } from "../octLabel";
    import ModePane from "./ModePane.svelte";

    let { id, localizer }: { id: string; localizer: LocalizerLines } = $props();

    const win = getContext<ViewerContext>("viewerContext").viewerWindowContext;
    const octs = $derived(localizedOcts(localizer.locators(), win.twins));
</script>

<ModePane
    {id}
    name="Localizer lines"
    kind={octs.length === 1 ? octs[0] : `${octs.length} OCTs`}
    label="Lines"
    value={localizer.lines}
    onchange={(lines) => localizer.set(lines)}
    items={[
        { value: "current", text: "Current", label: "Current slice" },
        { value: "all", text: "All", label: "All slices" },
    ]}
>
    {#if octs.length > 1}
        <ul class="text-body-compact-01 text-text-primary">
            {#each octs as oct (oct)}
                <li>{oct}</li>
            {/each}
        </ul>
    {/if}
</ModePane>
