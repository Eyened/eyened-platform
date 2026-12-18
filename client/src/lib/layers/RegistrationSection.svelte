<!--
@component
Overlays › Registrations · OD / OS for the selected viewport: this eye's registrations with points on this image, or created on it.
A row selects the registration; its eye shows the points on this viewport alone, closed at first. R's list opens the registration view.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import type { Workspace } from "$lib/workspace/workspace.svelte";
    import TrashCan from "carbon-icons-svelte/lib/TrashCan.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import { toggleInSet } from "$lib/utils";
    import { getContext } from "svelte";
    import type { FormAnnotationGET } from "../../types/openapi_types";
    import { focusAfterDelete } from "./focusAfterDelete";
    import LayerRow from "./LayerRow.svelte";
    import RegistrationDeleteModal from "./RegistrationDeleteModal.svelte";
    import SaveFailedIcon from "./SaveFailedIcon.svelte";
    import LayerSection from "./LayerSection.svelte";
    import {
        eyeKey,
        eyeRegistrationRows,
        eyeSuffix,
        loadedEyeImages,
    } from "./pointsets";

    let { open, ontoggle }: { open: boolean; ontoggle: () => void } = $props();

    const globalContext = getContext<GlobalContext>("globalContext");
    const workspace = getContext<Workspace>("workspace");
    const viewerContext = getContext<ViewerContext>("viewerContext");
    const { instance } = viewerContext.image;
    const { selection, shownPointsets } =
        getContext<MainViewerContext>("mainViewerContext");
    const win = viewerContext.viewerWindowContext;
    const eye = eyeKey(instance);

    const rows = $derived(eyeRegistrationRows(instance));
    let section: HTMLElement | undefined = $state();

    let deleting: FormAnnotationGET | null = $state(null);
    let deleteOpen = $state(false);
    let fallback = () => {};
    function askDelete(row: FormAnnotationGET, event: MouseEvent) {
        fallback = focusAfterDelete(
            (event.currentTarget as Element).closest("[data-layer-row]"),
            section ?? null,
        );
        deleting = row;
        deleteOpen = true;
    }

    const loaded = $derived(loadedEyeImages(workspace.catalogue, win, eye));
    // A registration pairs this image with another image of the eye.
    const canCreate = $derived(
        loaded.some((image) => image.id !== instance.id),
    );

    /** The points this registration has on this image. */
    function pointsHere(row: FormAnnotationGET): number {
        const list = (row.form_data as Record<string, unknown> | null)?.[
            instance.id
        ];
        return Array.isArray(list) ? list.filter((p) => p != null).length : 0;
    }
</script>

<div bind:this={section} data-layer-section="registration">
    <LayerSection
        title="Registrations{eyeSuffix(instance.laterality)}"
        count={rows.length}
        {open}
        {ontoggle}
        empty={workspace.isArmed("registration")
            ? undefined
            : canCreate
              ? "Use Registration (R) to add one."
              : "Open another image of this eye to add one."}
    >
        {#if rows.length > 0}
            <ul>
                {#each rows as row (row.id)}
                    {@const current = selection.pointsetId() === row.id}
                    {@const n = pointsHere(row)}
                    {@const shown = shownPointsets.has(row.id)}
                    <li>
                        <LayerRow
                            label="Registration [{row.id}]"
                            name="Registration [{row.id}]"
                            selected={current}
                            visible={shown}
                            onselect={() =>
                                selection.select(
                                    current
                                        ? null
                                        : { kind: "pointset", id: row.id },
                                )}
                        >
                            {#snippet tags()}
                                <!-- A failed save marks the row until it saves; Retry sits in the pane. -->
                                {#if formAnnotationSavers.get(row.id)?.state === "error"}<SaveFailedIcon
                                    />{/if}
                            {/snippet}
                            {#snippet icons()}
                                <IconButton
                                    size="icon-xs"
                                    label={shown ? "Hide" : "Show"}
                                    data-sticky="true"
                                    onclick={() =>
                                        toggleInSet(shownPointsets, row.id)}
                                >
                                    {#if shown}<View />{:else}<ViewOff />{/if}
                                </IconButton>
                                {#if globalContext.canEdit(row)}
                                    <IconButton
                                        size="icon-xs"
                                        label="Delete"
                                        onclick={(e) => askDelete(row, e)}
                                        ><TrashCan /></IconButton
                                    >
                                {/if}
                            {/snippet}
                            <p
                                class="ps-(--row-indent) pe-2 pb-1 text-label-01 text-text-secondary"
                            >
                                {globalContext.canEdit(row)
                                    ? `${n} point${n === 1 ? "" : "s"}`
                                    : `${row.creator.name} · read only`}
                            </p>
                        </LayerRow>
                    </li>
                {/each}
            </ul>
        {/if}
    </LayerSection>
</div>
<RegistrationDeleteModal
    registration={deleting}
    bind:open={deleteOpen}
    onfallback={() => fallback()}
/>
