<!--
@component
Overlays › Localizer lines for the selected viewport: one row for every OCT this image localizes, because O and the eye act on all of them.
-->
<script lang="ts">
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { getContext } from "svelte";
    import LayerSection from "./LayerSection.svelte";
    import type { LocalizerLines } from "./localizerLines.svelte";
    import { localizedOcts } from "./octLabel";
    import OctRow from "./OctRow.svelte";

    let {
        localizer,
        open,
        ontoggle,
    }: {
        localizer: LocalizerLines;
        open: boolean;
        ontoggle: () => void;
    } = $props();

    const win = getContext<ViewerContext>("viewerContext").viewerWindowContext;
    const { selection } = getContext<MainViewerContext>("mainViewerContext");
    const octs = $derived(localizedOcts(localizer.locators(), win.twins));
</script>

<LayerSection title="Localizer lines" count={1} {open} {ontoggle}>
    <OctRow
        type="Localizer lines"
        name={octs.length === 1 ? octs[0] : `${octs.length} OCTs`}
        tooltip={octs.join("\n")}
        item={{ kind: "localizer" }}
        selected={selection.value?.kind === "localizer"}
        shown={localizer.shown}
        eye="localizer lines"
        shortcut="O"
        ontoggle={() => localizer.toggle()}
    />
</LayerSection>
