<!--
@component
One right-rail panel of layers (Segmentations, Overlays or Display): a heading that names the panel and its viewport, then the panel's sections that apply to its image. A panel with rows to select has the Selected pane under them.
While the registration view is open, Display shows its controls instead.
-->
<script lang="ts">
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import {
        CLIENT_DEFAULTS,
        mergeClientConfig,
    } from "$lib/config/clientDefaults";
    import type { TaskContext } from "$lib/tasks/TaskContext.svelte";
    import type { Workspace } from "$lib/workspace/workspace.svelte";
    import { getContext } from "svelte";
    import LayersContexts from "./LayersContexts.svelte";
    import RegistrationViewPanel from "./RegistrationViewPanel.svelte";
    import {
        panelOf,
        type LayerPanel,
        type LayerSectionId,
    } from "./layerSections";
    import { viewportSections } from "./viewportSections";

    let {
        panel,
        name,
        reach,
        shown,
        titleId,
    }: {
        panel: LayerPanel;
        name: string;
        /** The viewport the panel follows ("Viewport n") and the image it shows. */
        reach: { where: string; image: string };
        /** True while the panel is on screen. */
        shown: boolean;
        /** The heading's id; opening the panel focuses it. */
        titleId: string;
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    const taskContext = getContext<TaskContext | undefined>("taskContext");
    const hide = mergeClientConfig(
        CLIENT_DEFAULTS,
        taskContext?.task.task_definition.config,
    ).layout.hide;

    const target = $derived(workspace.selectedViewport?.layers ?? null);

    const sections = $derived(
        target
            ? viewportSections(target, hide).filter(
                  (id) => panelOf(id) === panel,
              )
            : [],
    );

    // Nothing to show only when the slot is empty or no section applies here, not while its image loads.
    const noLayers = $derived(
        target
            ? sections.length === 0
            : workspace.loaded && !workspace.slots[workspace.selected]?.imageId,
    );
    // Blend has no rows to select, so it needs no pane.
    const hasRows = $derived(sections.some((id) => id !== "blend"));

    // Kept on the workspace, not per viewport, so a section stays open when the selection moves.
    function toggle(id: LayerSectionId) {
        workspace.setLayerSection(id, !workspace.layerSections[id]);
    }
</script>

{#if panel === "display" && workspace.registrationView}
    <RegistrationViewPanel {titleId} />
{:else}
    <Tooltip.Provider delayDuration={100} ignoreNonKeyboardFocus>
        <Tooltip.Root>
            <Tooltip.Trigger id={titleId}>
                {#snippet child({ props })}
                    <h2
                        {...props}
                        tabindex="-1"
                        aria-label="{name} · {reach.where} · {reach.image}"
                        class="px-4 pt-3 pb-2 text-heading-compact-01 text-text-primary"
                    >
                        {name} · {reach.where}
                    </h2>
                {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content side="left"
                >{reach.where} · {reach.image}</Tooltip.Content
            >
        </Tooltip.Root>
    </Tooltip.Provider>
    {#if noLayers}
        <p class="px-4 text-body-compact-01 text-text-secondary">No layers</p>
    {/if}
    {#if target && sections.length > 0}
        <div class="flex min-h-0 flex-1 flex-col">
            {#key target}
                <LayersContexts
                    {target}
                    {sections}
                    {shown}
                    open={workspace.layerSections}
                    ontoggle={toggle}
                    pane={hasRows ? panel : null}
                />
            {/key}
        </div>
    {/if}
{/if}
