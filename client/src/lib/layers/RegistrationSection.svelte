<!--
@component
Overlays › Registrations · OD / OS for the selected viewport: this eye's registrations with points on this image, or created on it.
A row selects the registration P edits; its eye shows the points on this viewport alone, closed at first. › opens the registration view.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { InlineNotification } from "$lib/components/ui/inline-notification/index.js";
    import { createFormAnnotation, formAnnotations } from "$lib/data";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
    import type { TaskContext } from "$lib/tasks/TaskContext.svelte";
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import type { Workspace } from "$lib/workspace/workspace.svelte";
    import Add from "carbon-icons-svelte/lib/Add.svelte";
    import ChevronRight from "carbon-icons-svelte/lib/ChevronRight.svelte";
    import TrashCan from "carbon-icons-svelte/lib/TrashCan.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import { toggleInSet } from "$lib/utils";
    import { getContext, tick } from "svelte";
    import type { FormAnnotationGET } from "../../types/openapi_types";
    import { focusAfterDelete } from "./focusAfterDelete";
    import LayerRow from "./LayerRow.svelte";
    import RegistrationDeleteModal from "./RegistrationDeleteModal.svelte";
    import SaveFailedIcon from "./SaveFailedIcon.svelte";
    import LayerSection from "./LayerSection.svelte";
    import {
        defaultMoving,
        eyeKey,
        eyeRegistrationRows,
        eyeSuffix,
        loadedEyeImages,
        registrationSchemaId,
    } from "./pointsets";

    let { open, ontoggle }: { open: boolean; ontoggle: () => void } = $props();

    const globalContext = getContext<GlobalContext>("globalContext");
    const taskContext = getContext<TaskContext | undefined>("taskContext");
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

    let createError = $state(false);
    async function create() {
        const schemaId = registrationSchemaId();
        if (schemaId === undefined) return;
        createError = false;
        if (!open) ontoggle();
        try {
            const created = await createFormAnnotation({
                form_schema_id: schemaId,
                patient_id: instance.patient.id,
                study_id: instance.study?.id ?? undefined,
                image_id: instance.id,
                laterality: instance.laterality ?? undefined,
                sub_task_id: taskContext?.subTask?.id,
                form_data: {},
            });
            // New selects what it makes and shows it here.
            selection.select({ kind: "pointset", id: created.id });
            shownPointsets.add(created.id);
            workspace.arm("point");
        } catch {
            createError = true;
        }
    }

    /** Opens the registration view: Fixed is this viewport's image, Moving the one with the most pairs with it. */
    async function openView(id: number) {
        const candidates = workspace.catalogue.flatMap((imageId) => {
            const image = win.images.get(imageId);
            return image?.is2D
                ? [{ imageId, instanceId: image.instance.id }]
                : [];
        });
        workspace.openRegistrationView(
            id,
            viewerContext.image.image_id,
            defaultMoving(
                formAnnotations.get(id)?.form_data,
                instance.id,
                candidates,
            ),
        );
        await tick();
        document
            .querySelector<HTMLElement>("[data-registration-back]")
            ?.focus();
    }
</script>

<div bind:this={section} data-layer-section="registration">
    <LayerSection
        title="Registrations{eyeSuffix(instance.laterality)}"
        count={rows.length}
        {open}
        {ontoggle}
        empty={!canCreate
            ? "Open another image of this eye to add one."
            : workspace.isArmed("point")
              ? undefined
              : "Use + to add one, then Point (P) on this image and another of this eye."}
    >
        {#snippet action()}
            {#if canCreate}
                <IconButton
                    size="icon-xs"
                    variant="secondary"
                    label="New registration"
                    onclick={create}><Add /></IconButton
                >
            {/if}
        {/snippet}
        {#if createError}
            <div class="py-2 ps-8 pe-4">
                <InlineNotification
                    title="Couldn't create a registration"
                    subtitle="Try again."
                    role="status"
                />
            </div>
        {/if}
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
                                <!-- Shows at rest, with the eye the other exception to icons on hover. -->
                                <IconButton
                                    size="icon-xs"
                                    label="Open Registration [{row.id}]"
                                    data-sticky="true"
                                    data-open-registration={row.id}
                                    onclick={() => openView(row.id)}
                                    ><ChevronRight /></IconButton
                                >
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
