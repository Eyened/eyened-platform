<script lang="ts">
    import {
        CLIENT_DEFAULTS,
        mergeClientConfig,
    } from "$lib/config/clientDefaults";
    import { scaleOf } from "$lib/layers/imageScale";
    import { toHex } from "$lib/utils";
    import { TEXT_FIELDS } from "$lib/utils/textFields";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import type { TaskContext } from "$lib/tasks/TaskContext.svelte";
    import SliceScrollbar from "$lib/viewer/SliceScrollbar.svelte";
    import ViewControls from "$lib/viewer/ViewControls.svelte";
    import Viewer from "$lib/viewer/Viewer.svelte";
    import { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import type { AbstractImage } from "$lib/webgl/abstractImage";
    import { instances } from "$lib/data/stores.svelte";
    import { resolveEnfaceOverlaySources } from "$lib/registration/resolveEnfaceOverlaySources";
    import { ETDRSGridItemOverlay } from "$lib/viewer/overlays/ETDRSGridItemOverlay.svelte";
    import { EtdrsCircleOverlay } from "$lib/viewer/overlays/EtdrsCircleOverlay";
    import { EnfaceProjectionOverlay } from "$lib/viewer/overlays/EnfaceProjectionOverlay";
    import { instanceIdFromImageId } from "./viewerViewState";
    import { getContext, onDestroy, setContext, untrack } from "svelte";
    import { toast } from "svelte-sonner";
    import { ViewerWindowContext } from "./viewerWindowContext.svelte";

    import { magnifierFeed } from "$lib/workspace/magnifier";
    import { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import { applyFeaturePipette } from "./panelSegmentation/featurePipette";
    import { FeaturePipetteOverlay } from "./panelSegmentation/FeaturePipetteOverlay";
    import { pointArming } from "$lib/forms/pointArming.svelte";
    import { PointTool } from "$lib/viewer/tools/PointTool.svelte";
    import { SegmentationRegionTool } from "$lib/viewer/tools/SegmentationRegionTool";
    import { saveTracker } from "$lib/saving/saveTracker.svelte";
    import { GridDraft, PLACE_AGAIN } from "$lib/viewer/tools/GridDraft.svelte";
    import { MeasureTool } from "$lib/viewer/tools/Measure.svelte";
    import { canvasObjects } from "$lib/viewer/tools/canvasObjects";
    import { startMove } from "$lib/viewer/tools/moveObject";
    import {
        createViewTool,
        type CursorTarget,
    } from "$lib/viewer/tools/viewTools";
    import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
    import { formAnnotations, formSchemasByName } from "$lib/data";
    import type { JSONSchema } from "$lib/forms/schemaType";
    import {
        eyeKey,
        loadedEyeImages,
        pointBinding,
    } from "$lib/layers/pointsets";
    import { historyOf, recordRegistration } from "$lib/layers/objectHistory";
    import { drawBinding } from "$lib/layers/drawBinding";
    import { cantMoveReason } from "$lib/layers/selectedObject";
    import {
        bindRegistrationPointTool,
        createRegistration,
        saveRegistration,
    } from "./panelRegistration/bindRegistrationPointTool";
    import { PairDraft } from "$lib/viewer/tools/PairDraft";
    import { modalityField } from "$lib/workspace/imageMeta";
    import { bindDrawTool } from "./panelSegmentation/bindDrawTool";
    import CreateSegmentationDialog from "./panelSegmentation/CreateSegmentationDialog.svelte";
    import RefusalNote from "$lib/workspace/RefusalNote.svelte";
    import BarMessage from "$lib/workspace/tools/BarMessage.svelte";
    import { GridLayers } from "$lib/layers/gridLayers.svelte";
    import { createGrid } from "$lib/layers/savedGrid";
    import { ViewportBlend } from "$lib/layers/viewportBlend.svelte";
    import { LocalizerLines } from "$lib/layers/localizerLines.svelte";
    import { OCTLinesOverlay } from "$lib/viewer/overlays/OCTLinesOverlays";
    import type {
        LayersTarget,
        ViewRole,
        Workspace,
    } from "$lib/workspace/workspace.svelte";
    interface Props {
        image: AbstractImage;
    }

    let { image }: Props = $props();

    const globalContext = getContext<GlobalContext>("globalContext");
    const viewerWindowContext = getContext<ViewerWindowContext>(
        "viewerWindowContext",
    );

    const viewerContext = new ViewerContext(image, viewerWindowContext);
    setContext("viewerContext", viewerContext);
    viewerContext.hideToggle =
        getContext<ViewerContext["hideToggle"] | undefined>("hideToggle") ??
        viewerContext.hideToggle;

    const taskContext = getContext<TaskContext | undefined>("taskContext");
    const clientConfig = mergeClientConfig(
        CLIENT_DEFAULTS,
        taskContext?.task.task_definition.config,
    );
    viewerContext.renderControls =
        !clientConfig.layout.hide.includes("Rendering");
    // `layout.hide: ["Registration"]` hides Registration and Blend, so R cannot place here.
    const registrationHidden =
        clientConfig.layout.hide.includes("Registration");
    const workspace = getContext<Workspace>("workspace");
    const position = getContext<(() => number) | undefined>("viewportPosition");
    // In the registration view: which of its viewers this is; undefined in the grid.
    const viewRole = getContext<ViewRole | undefined>("registrationViewRole");
    // The view's Blend takes only the Cursor; with R armed it pans as the Cursor would, and refuses a click.
    const armedTool = $derived(
        viewRole !== "blend" || workspace.armedTool === "cursor"
            ? workspace.armedTool
            : workspace.armedTool === "registration"
              ? "cursor"
              : null,
    );
    viewerContext.pansWhenRefused = viewRole === "blend";

    const mainViewerContext = new MainViewerContext(
        viewerContext.instance.id,
        viewerContext.axis,
        viewerWindowContext,
        viewerContext.image,
    );
    setContext("mainViewerContext", mainViewerContext);
    const { segmentationContext } = mainViewerContext;
    // An armed form point field or a waiting region box takes the clicks, so the tool armed under it does nothing.
    const actingTool = $derived(
        pointArming.session || segmentationContext.regionToolActive
            ? null
            : armedTool,
    );
    onDestroy(viewerContext.addOverlay(mainViewerContext));
    // This viewport's localizer lines: the B-scan positions of loaded OCTs on this 2D image.
    const isOpen = (octId: string) =>
        viewerWindowContext.instanceIds.includes(instanceIdFromImageId(octId));
    const localizer = new LocalizerLines(() => {
        // A later OCT's positions are pushed into the image's list, which notifies nothing, so read the tracked list of loaded sets to see it.
        void viewerWindowContext.photoLocatorSets.length;
        if (!image.is2D) return [];
        const all = viewerWindowContext.photoLocators.get(image.image_id) ?? [];
        // A removed OCT stays loaded, so its positions are still listed.
        return all.filter((locator) => isOpen(locator.octImageId));
    });
    const gl = image.webgl.gl;
    // This viewport's blend: a swap keeps it; another image or a page turn remounts the viewer and resets it.
    const blend = new ViewportBlend(
        image,
        viewerWindowContext,
        () => workspace.catalogue,
        gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) as number,
        // The view's Blend has its own mode.
        (mode) => {
            if (viewRole !== "blend") workspace.blendMode = mode;
        },
    );
    $effect(() => blend.apply(viewerContext));
    onDestroy(() => blend.dispose(viewerContext));
    // The view's Blend follows its view: Moving, the registration and the mode. An empty Moving picks none, so the mode takes no image by itself.
    $effect(() => {
        const view = workspace.registrationView;
        if (viewRole !== "blend" || !view) return;
        const { moving, id } = view;
        untrack(() => blend.setWith(moving, id));
    });
    const viewMode = $derived(
        viewRole === "blend" ? workspace.registrationView?.mode : undefined,
    );
    $effect(() => {
        const mode = viewMode;
        if (mode) untrack(() => blend.setMode(mode));
    });
    // One fraction for the viewer, so the rings, the circle and the scale agree.
    const grids = new GridLayers(
        viewerContext,
        viewerWindowContext.registration,
        {
            get radiusFraction() {
                return workspace.etdrsFraction;
            },
        },
        mainViewerContext.selection,
    );
    // G places in the selected viewport only, so one grid is half placed at a time in the whole viewer.
    const placing = $derived(
        actingTool === "etdrs" && workspace.selected === (position?.() ?? 0),
    );
    // A save can end after this viewer has gone.
    const gone = () => workspace.viewportOf(viewerContext) === null;
    const stillPlacing = () => !gone() && placing;
    /** This viewport's grids or, once the viewer has gone, those of the viewports that show the image now. */
    const gridsHere = () =>
        gone()
            ? workspace.slots.flatMap(({ imageId }, i) =>
                  imageId === image.image_id
                      ? (workspace.handleAt(i)?.layers?.grids ?? [])
                      : [],
              )
            : [grids];
    const announce = (text: string) => workspace.announce(text);
    // Why the blend can't draw. The view's Blend only says that it failed; its line asks for the missing pairs.
    const blendNote = $derived(
        viewRole !== "blend"
            ? (blend.cause?.text ?? null)
            : blend.cause?.kind === "shader"
              ? "Couldn't blend these images"
              : null,
    );
    let blendNoteClosed = $state(false);
    let blendNoteUnsaid = $state(false);
    // Another text, a cause that starts again or another failed try shows a closed note again, and is announced.
    $effect(() => {
        void blend.failures;
        blendNoteUnsaid = blendNote !== null && viewRole !== "blend";
        blendNoteClosed = false;
    });
    // Nothing is said while the blend's eye is closed.
    $effect(() => {
        if (!blendNoteUnsaid || blend.hidden) return;
        blendNoteUnsaid = false;
        untrack(
            () =>
                void announce(
                    `Viewport ${(position?.() ?? 0) + 1}: ${blendNote}`,
                ),
        );
    });
    /** Whether the grader is typing in a field that stays when the Cursor comes back; those on the options bar go with G. */
    function typing() {
        const at = document.activeElement;
        return (
            !!at?.matches(TEXT_FIELDS) &&
            !at.closest("[data-slot=tool-options]")
        );
    }
    // The grid G places here; always mounted, so it works whichever panel is open.
    const gridDraft = new GridDraft({
        armed: () => actingTool === "etdrs",
        placing: stillPlacing,
        // The new grid shows alone here.
        start: () => grids.hideAll(),
        create(points) {
            saveTracker.edited = true;
            return createGrid(image.instance, taskContext?.subTask?.id, points);
        },
        saved(id) {
            for (const eyes of gridsHere()) eyes.setShown(id, true);
            const back = stillPlacing();
            if (back) {
                grids.setCurrent(id);
                workspace.arm("cursor");
                if (!typing()) viewerContext.focus();
            }
            void announce(back ? "Grid saved and selected" : "Grid saved");
        },
        lost() {
            gridDraft.failed = PLACE_AGAIN;
            // The note went with the viewer; the failure counts until its toast goes.
            if (gone()) {
                toast.error(PLACE_AGAIN, {
                    onAutoClose: leaveTracker,
                    onDismiss: leaveTracker,
                });
                return;
            }
            // The note has no live role, so it is read out here.
            void announce(PLACE_AGAIN);
        },
    });
    // Leaving the set waits for the new grid's save, and asks when it failed.
    const leaveTracker = saveTracker.join({
        kind: "ETDRS grid",
        group: "new-grid",
        target: {
            to: "focus",
            focus: () =>
                void workspace.focusImages(
                    gone()
                        ? workspace.selectedViewport?.layers?.viewerContext
                        : viewerContext,
                ),
        },
        get state() {
            return gridDraft.saveState;
        },
        // The note or the toast shows it.
        failed: false,
        flush: () => gridDraft.flush(),
    });
    onDestroy(async () => {
        // A note goes with the viewer; a save that ends later sets its own failure.
        gridDraft.failed = null;
        await gridDraft.flush();
        if (gridDraft.failed === null) leaveTracker();
    });
    onDestroy(viewerContext.addOverlay(gridDraft));
    onDestroy(
        viewerContext.addOverlay(
            new ETDRSGridItemOverlay(
                { kind: "draft", draft: gridDraft },
                viewerWindowContext.registration,
                grids,
            ),
        ),
    );
    // Leaving G, the viewport or the image drops a half-placed grid. A pre effect ends before the Viewer goes, whose keyboard cursor then releases a held press.
    $effect.pre(() => {
        if (placing) return () => gridDraft.drop();
    });
    // Layers' state for this viewport lives here, because Layers remounts its sections when the selection moves.
    const distance = workspace.distanceLinesFor(image.image_id);
    const layers: LayersTarget = {
        viewerContext,
        mainViewerContext,
        selection: mainViewerContext.selection,
        grids,
        distance,
        localizer,
        get scale() {
            return scale;
        },
        get projectionSources() {
            return projectionSources;
        },
        get pointTarget() {
            return pointTarget;
        },
        get drawTarget() {
            return drawTarget;
        },
        gridDraft,
        get pairs() {
            return pairDraft;
        },
        get pointTool() {
            return pointTarget.id === null
                ? undefined
                : pointTools.get(pointTarget.id);
        },
        get pointTools() {
            return pointTools;
        },
        get formPointTool() {
            return formPointTool;
        },
        blend,
    };

    // One scale per image, shared by Distance and the ETDRS circle.
    const scale = $derived.by(() => {
        // Grid points map through registration, which notifies only through its revision.
        void viewerWindowContext.registration.revision;
        return scaleOf({
            stored: image.resolution,
            grids: grids.scaleGrids(),
            pick: workspace.scalePicks.get(image.image_id),
            fraction: workspace.etdrsFraction,
        });
    });

    // Distance lines always show; the tool draws, moves and deletes them only while Distance acts.
    onDestroy(
        viewerContext.addOverlay(
            new MeasureTool(
                distance,
                () => scale,
                () => actingTool === "distance",
                mainViewerContext.selection,
                mainViewerContext.hidden,
                () => {
                    workspace.arm("cursor");
                    viewerContext.focus();
                },
            ),
        ),
    );

    // The ETDRS circle follows the shared pointer in every viewport, each sized with its own image's scale.
    $effect(() => {
        if (armedTool !== "circle" || segmentationContext.regionToolActive)
            return;
        return untrack(() =>
            viewerContext.addOverlay(
                new EtdrsCircleOverlay(
                    viewerWindowContext.registration,
                    () => workspace.circleSize,
                    () => scale,
                ),
            ),
        );
    });

    onDestroy(
        viewerContext.addOverlay(
            magnifierFeed(
                workspace,
                mainViewerContext,
                () => position?.() ?? null,
            ),
        ),
    );
    // The Magnifier never paints from a viewer that is gone.
    onDestroy(() => {
        if (workspace.magnifierSource?.viewerContext === viewerContext)
            workspace.magnifierSource = null;
    });
    // While mounted, this viewport is a source for its OCT's projection; the newest one wins.
    if (image.is3D) {
        const enfaceManager = viewerWindowContext.enfaceProjectionManagers.get(
            image.instance.id,
        );
        if (enfaceManager)
            onDestroy(
                enfaceManager.register({
                    mainViewerContext,
                    position: () => position?.() ?? 0,
                }),
            );
    }

    // I picks a mask with any tool, whichever right panel is open, unless the task hides Segmentation.
    if (!clientConfig.layout.hide.includes("Segmentation"))
        onDestroy(
            viewerContext.addOverlay(
                new FeaturePipetteOverlay(
                    mainViewerContext,
                    globalContext.user.id,
                ),
            ),
        );

    // The OCT projections this image shows: its own `_proj`, or linked by registration; in strip order.
    // resolveEnfaceOverlaySources reads registration.revision, so this re-runs when registrations import.
    const projectionSources = $derived.by(() => {
        if (!image.is2D) return [];
        const sources = resolveEnfaceOverlaySources({
            imageId: image.image_id,
            imageWidth: image.width,
            imageHeight: image.height,
            registration: viewerWindowContext.registration,
            managers: viewerWindowContext.enfaceProjectionManagers,
            getImageSize: (id) => {
                for (const [img] of viewerWindowContext.topViewers) {
                    if (img.image_id === id) return [img.width, img.height];
                }
                if (id.endsWith("_proj")) {
                    const mgr =
                        viewerWindowContext.enfaceProjectionManagers.get(
                            id.slice(0, -"_proj".length),
                        );
                    if (mgr) return [mgr.octImage.width, mgr.octImage.depth];
                }
                const meta = instances.get(id);
                return meta ? [meta.columns, meta.rows] : undefined;
            },
            modeOf: (oct) => viewerContext.projectionMode(oct),
        });
        const order = (oct: string) =>
            workspace.catalogue.findIndex(
                (id) => instanceIdFromImageId(id) === oct,
            );
        return sources
            .filter((source) => isOpen(source.octPublicId))
            .sort((a, b) => order(a.octPublicId) - order(b.octPublicId));
    });

    // A removed OCT's rows go, so nothing stays selected there.
    $effect(() => {
        const selected = mainViewerContext.selection.value;
        const gone =
            selected?.kind === "localizer"
                ? !localizer.locators().length
                : selected?.kind === "projection" &&
                  !projectionSources.some(
                      ({ octPublicId }) => octPublicId === selected.octId,
                  );
        if (gone) mainViewerContext.selection.select(null);
    });

    // Paints each projection that is on, from its OCT's newest viewport.
    $effect(() => {
        const sources = projectionSources.flatMap((source) => {
            const from = source.manager.mainViewerContext;
            return source.mode !== "off" && from
                ? [{ ...source, mainViewerContext: from }]
                : [];
        });
        if (!sources.length) return;
        const overlay = new EnfaceProjectionOverlay(sources, image.webgl);
        const remove = viewerContext.addOverlay(overlay);
        return () => {
            remove();
            overlay.destroy();
        };
    });

    $effect(() => {
        const locators = localizer.locators();
        if (!locators.length) return;
        return viewerContext.addOverlay(
            new OCTLinesOverlay(locators, () => localizer.mode),
        );
    });

    // What the Cursor selects among and moves here.
    const cursorTarget: CursorTarget = {
        get selected() {
            return layers.selection.value;
        },
        // In a cell of the registration view only its registration can be reached; lines and grids are only drawn.
        objects: () =>
            canvasObjects(layers).filter(
                ({ selected }) =>
                    !pairDraft ||
                    (selected?.kind === "pointset" &&
                        selected.id === viewPointset),
            ),
        select(selected, handle) {
            // In the registration view the stepper's pair is the selection: a point goes to its pair.
            if (pairDraft && selected?.kind === "pointset") {
                if (handle) pairDraft.goTo(handle.index);
                return;
            }
            mainViewerContext.highlightedSegmentationItem = undefined;
            layers.selection.select(selected);
        },
        selectMask: (at) =>
            applyFeaturePipette(
                mainViewerContext,
                viewerContext,
                globalContext.user.id,
                at,
            ),
        startMove(picked) {
            const { selected } = picked.object;
            cursorTarget.select(selected, picked.handle);
            const reason = () =>
                cantMoveReason(selected, layers, globalContext);
            if (reason() === null) return startMove(picked, layers);
            workspace.refuse(workspace.viewportOf(viewerContext), reason);
            return null;
        },
    };

    // The Cursor or the armed view tool acts in every viewport; strip tiles never take it.
    // A waiting region box and a form's point field take the drags here, so nothing pans or zooms under them.
    $effect(() => {
        // The view's Blend takes no form points, so its Cursor goes on panning.
        const placing = pointArming.session && viewRole !== "blend";
        if (segmentationContext.regionToolActive || placing) return;
        const tool = createViewTool(
            armedTool,
            // The view's Blend shows a result; its Cursor only pans.
            viewRole === "blend" ? undefined : cursorTarget,
        );
        if (!tool) return;
        const remove = viewerContext.addOverlay(tool);
        return () => {
            // Another tool or image takes over mid-drag: the object stays where it is, saved.
            mainViewerContext.move?.commit();
            remove();
            viewerContext.resetCursor();
        };
    });

    // The region box mounts with the viewport, so it waits whichever right panel is open.
    $effect(() => {
        if (!segmentationContext.regionToolActive) return;
        return untrack(() => {
            // One thing takes the clicks at a time: an armed form point field saves and stops.
            pointArming.disarm();
            return viewerContext.addOverlay(
                new SegmentationRegionTool(viewerContext, segmentationContext),
            );
        });
    });

    // R edits the registration view's registration; in the grid it places nothing.
    const selectedPointset = $derived.by(() => {
        const id = viewRole ? workspace.registrationView?.id : undefined;
        return id == null ? null : (formAnnotations.get(id) ?? null);
    });
    // In the grid R needs another image of this eye to register with.
    const lone = $derived(
        !viewRole &&
            !loadedEyeImages(
                workspace.catalogue,
                viewerWindowContext,
                eyeKey(image.instance),
            ).some((other) => other.id !== image.instance.id),
    );
    const pointTarget = $derived(
        pointBinding({
            armed: actingTool === "registration",
            hidden: registrationHidden,
            is2D: image.is2D,
            blend: viewRole === "blend",
            lone,
            unsaved:
                (viewRole === "fixed" || viewRole === "moving") &&
                workspace.registrationView?.id === null,
            selected: selectedPointset,
            canEdit: (annotation) => globalContext.canEdit(annotation),
        }),
    );
    // Built whatever tool is armed, so the options bar names the target as soon as Segment is picked.
    const drawTarget = $derived.by(() => {
        const segmentation =
            segmentationContext.segmentationItem?.segmentation ?? null;
        const color = segmentation
            ? mainViewerContext.assignedFeatureColor(segmentation)
            : undefined;
        return drawBinding({
            viewport: (position?.() ?? 0) + 1,
            segmentation,
            color: color ? toHex(color) : null,
            activeIndices: segmentationContext.activeIndices,
            method: workspace.method,
            canEdit: (segmentation) => globalContext.canEdit(segmentation),
            creating: segmentationContext.creating,
        });
    });
    // A primitive, so a new class or a new editable target never rebuilds the tool mid-stroke.
    const drawEditable = $derived(drawTarget.reason === null);
    // Segment acts in every viewport that can take it.
    $effect(() => {
        if (actingTool !== "segment" || !drawEditable) return;
        const { method } = workspace;
        return untrack(() =>
            bindDrawTool({
                method,
                viewerContext,
                segmentationContext,
                workspace,
                report: (message) => (segmentationContext.drawFailed = message),
            }),
        );
    });
    // In the registration view its cells show the view's registration, with its eye open there; null for a New registration.
    const viewPointset = $derived(
        viewRole ? workspace.registrationView?.id : undefined,
    );
    $effect(() => {
        const id = viewPointset;
        if (id != null) untrack(() => mainViewerContext.shownPointsets.add(id));
    });
    /** An image's short name by public ID, "IR". */
    function shortName(id: string): string {
        const meta =
            [...viewerWindowContext.images.values()].find(
                (i) => i.instance.id === id,
            )?.instance ?? instances.get(id);
        return (meta && modalityField(meta)) || id;
    }
    /** Saves the view's whole registration, finished in this cell; a New registration's is created first. */
    function saveView(formData: unknown) {
        const fixed = viewerWindowContext.images.get(
            workspace.registrationView?.fixed ?? "",
        );
        if (viewPointset != null)
            return saveRegistration(viewPointset, image.image_id, formData);
        if (fixed)
            return createRegistration(
                workspace,
                fixed.instance,
                taskContext?.subTask?.id,
                image.image_id,
                formData,
            );
    }
    // In the view's Fixed and Moving: the view's pairs, which a click there places.
    const pairDraft =
        viewRole === "fixed" || viewRole === "moving"
            ? new PairDraft({
                  role: viewRole,
                  workspace,
                  ids() {
                      const view = workspace.registrationView;
                      const idOf = (imageId: string | null) =>
                          imageId
                              ? (viewerWindowContext.images.get(imageId)
                                    ?.instance.id ?? null)
                              : null;
                      const fixed = idOf(view?.fixed ?? null);
                      return fixed
                          ? { fixed, moving: idOf(view!.moving) }
                          : null;
                  },
                  formData: () =>
                      viewPointset === null
                          ? workspace.registrationView?.unsaved
                          : viewPointset === undefined
                            ? undefined
                            : formAnnotations.get(viewPointset)?.form_data,
                  save: saveView,
                  nameOf: shortName,
                  marker: clientConfig.point_marker,
              })
            : null;
    if (pairDraft) onDestroy(viewerContext.addOverlay(pairDraft));
    // The registrations drawn here: each one whose eye is open, and the one R edits while armed.
    const pointIds = $derived.by(() => {
        if (registrationHidden || !image.is2D) return [];
        const ids = [...mainViewerContext.shownPointsets].filter(
            (id) => viewPointset === undefined || id === viewPointset,
        );
        const edited = actingTool === "registration" ? pointTarget.id : null;
        if (edited !== null && !ids.includes(edited)) ids.push(edited);
        return ids.filter((id) => formAnnotations.has(id));
    });
    const pointEditedId = $derived(pointTarget.canEdit ? pointTarget.id : null);
    type PointBinding = ReturnType<typeof bindRegistrationPointTool> & {
        id: number;
        canEdit: boolean;
    };
    let pointBindings = $state.raw<PointBinding[]>([]);
    // One tool per drawn registration. A drag rewrites the registration, so a tool is rebuilt only when its id or edit right changes.
    $effect(() => {
        const ids = pointIds;
        const edited = pointEditedId;
        const schema = formSchemasByName.get(
            BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION,
        )?.schema;
        untrack(() => {
            const wanted = schema ? ids : [];
            const kept = pointBindings.filter(
                (b) => wanted.includes(b.id) && b.canEdit === (b.id === edited),
            );
            const added = wanted
                .filter((id) => !kept.some((b) => b.id === id))
                .map((id) => ({
                    id,
                    canEdit: id === edited,
                    ...bindRegistrationPointTool({
                        viewerContext,
                        annotationId: id,
                        schema: schema as JSONSchema,
                        canEdit: id === edited,
                        pointMarker: clientConfig.point_marker,
                        // A move of a point is a step on this image, or in the registration view on the view's history.
                        record: (from, to) => {
                            // A moved point of the view's registration is a step for its pair, and a pair that may not save.
                            const pair = pairDraft?.current;
                            if (id === viewPointset && pair != null) {
                                pairDraft!.record(from, to, pair);
                                pairDraft!.watch(pair);
                                return;
                            }
                            recordRegistration(
                                historyOf(layers),
                                id,
                                from,
                                to,
                                (data) =>
                                    saveRegistration(
                                        id,
                                        viewerContext.image.image_id,
                                        data,
                                    ),
                            );
                        },
                        ...(pairDraft && id === viewPointset
                            ? {
                                  place: (point) => pairDraft.place(point),
                                  onPressPoint: (index) =>
                                      pairDraft.goTo(index),
                              }
                            : {}),
                    }),
                }));
            if (!added.length && kept.length === pointBindings.length) return;
            for (const b of pointBindings) if (!kept.includes(b)) b.dispose();
            pointBindings = [...kept, ...added];
        });
    });
    onDestroy(() => {
        for (const b of pointBindings) b.dispose();
    });
    // A New registration has nothing stored yet: one tool here draws its pairs from the view, whatever tool is armed, and takes R's clicks for them.
    let unsaved = $state.raw<ReturnType<
        typeof bindRegistrationPointTool
    > | null>(null);
    // Primitives, so a pair placed doesn't rebuild the tool.
    const isNew = $derived(viewPointset === null);
    const placesUnsaved = $derived(isNew && pointTarget.canEdit);
    $effect(() => {
        if (!pairDraft || !isNew) return;
        const canEdit = placesUnsaved;
        const schema = formSchemasByName.get(
            BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION,
        )?.schema;
        if (!schema) return;
        return untrack(() => {
            const binding = bindRegistrationPointTool({
                viewerContext,
                annotationId: null,
                schema: schema as JSONSchema,
                canEdit,
                pointMarker: clientConfig.point_marker,
                place: (point) => pairDraft.place(point),
                onPressPoint: (index) => pairDraft.goTo(index),
                unsaved: {
                    formData: () => workspace.registrationView?.unsaved,
                    save(formData) {
                        saveView(formData);
                        const pair = pairDraft.current;
                        if (pair !== null) pairDraft.watch(pair);
                    },
                },
            });
            unsaved = binding;
            return () => {
                binding.dispose();
                unsaved = null;
            };
        });
    });
    $effect(() => {
        const binding = unsaved;
        const formData = workspace.registrationView?.unsaved;
        untrack(() => binding?.sync(formData));
    });
    // Another viewport's edit of a registration reaches this viewport's tool.
    $effect(() => {
        for (const binding of pointBindings) {
            const formData = formAnnotations.get(binding.id)?.form_data;
            untrack(() => binding.sync(formData));
        }
    });
    const pointTools = $derived(
        new Map(
            pointBindings.flatMap((b) =>
                b.tool ? [[b.id, b.tool] as const] : [],
            ),
        ),
    );
    // The view's registration's current point here is the stepper's, so the bar's Delete acts on it.
    $effect(() => {
        const tool =
            viewPointset == null ? undefined : pointTools.get(viewPointset);
        const current = pairDraft?.current;
        if (tool && current !== undefined) tool.current = current ?? undefined;
    });

    // Reset view and the options bar act on the selected viewport through this handle.
    $effect(() => {
        if (!position) return;
        return workspace.attachViewport(position(), {
            get zoomPercent() {
                return Math.round(viewerContext.transform.scale * 100);
            },
            zoomBy(factor: number) {
                const { width, height } = viewerContext.viewerSize;
                viewerContext.zoom(width / 2, height / 2, factor);
            },
            reset: () => viewerContext.initTransform(),
            layers,
        });
    });

    let formPointTool = $state.raw<PointTool>();
    // A viewport that takes the question's click; any other draws none of its points.
    const takesFormPoints = $derived(
        position !== undefined &&
            !!workspace.drawnPlaces?.positions.includes(position()),
    );
    $effect(() => {
        if (!pointArming.session || viewRole === "blend") return;
        segmentationContext.regionToolActive = false;
        segmentationContext.createFailed = null;
    });
    // Form PointField: mount PointTool while a session is armed, and only its
    // drawing once a one-point question has its point. Live SoT is
    // session.fieldValue — do not remount when it changes (only on session key).
    $effect(() => {
        const session = pointArming.drawn;
        if (!session || !takesFormPoints) return;
        const placing = pointArming.session !== null;
        const sessionKey = session.key;
        const { analysis } = session;
        void sessionKey;

        const publicId = () => viewerContext.image.instance.id;

        const tool = new PointTool({
            canEdit: session.canEdit,
            label: session.label ?? "Point",
            pointStyle: session.pointStyle,
            radius: session.radius,
            color: session.color,
            cardinality: analysis.cardinality,
            sparse: analysis.sparse,
            coordinateSpace: analysis.coordinateSpace,
            enumExtras: analysis.enumExtras,
            onChange: (points) => {
                session.setPoints(publicId(), points);
            },
            onPersist: (points) => {
                session.setPoints(publicId(), points);
                session.persist();
            },
            onPlaced: () => {
                if (analysis.cardinality === "single")
                    workspace.pointPlaced(publicId());
            },
        });

        const remove = viewerContext.addOverlay(
            placing
                ? tool
                : { repaint: (viewer, target) => tool.repaint(viewer, target) },
        );
        if (placing) formPointTool = tool;

        // Keep tool.points in sync with session (PointField edits, other viewers).
        const stopSync = $effect.root(() => {
            $effect(() => {
                tool.points = session.getPoints(publicId());
            });
        });

        return () => {
            if (formPointTool === tool) formPointTool = undefined;
            stopSync();
            // No destroy(): the session holds a point in mid-drag, and disarming saves it.
            remove();
        };
    });
    const viewport = $derived(workspace.viewportOf(viewerContext));
</script>

<!-- Without a live role, as the text is announced elsewhere; screen readers can still read and close it. -->
{#snippet failureNote(text: string, clear: () => void, onretry?: () => void)}
    <div data-slot="failure-note" class="note">
        <BarMessage
            kind="warning"
            {text}
            {onretry}
            onclose={() => {
                clear();
                // Closing the note unmounts its button; focus goes back to this viewport's image.
                viewerContext.focus();
            }}
        />
    </div>
{/snippet}

<div class="main">
    <!-- ASSUMPTION: the sidebar is removed, not hidden, so the panel header component can be deleted (plan decision 12). -->
    <section class="viewer-section">
        <Viewer />
        <div class="notices">
            {#if blend.viewportLine && !blend.hidden && (viewRole === "blend" || !blend.cause)}
                <p class="viewport-line text-helper-text-01">
                    {blend.viewportLine}
                </p>
            {/if}
            {#if segmentationContext.drawFailed}
                {@render failureNote(
                    segmentationContext.drawFailed,
                    () => (segmentationContext.drawFailed = null),
                )}
            {/if}
            {#if pairDraft && workspace.registrationView?.failed?.role === viewRole && workspace.pairFailure}
                {@render failureNote(
                    workspace.pairFailure,
                    () => workspace.endPairFailure(true),
                    () => void workspace.viewSaver?.flush(),
                )}
            {/if}
            {#if blendNote && !blendNoteClosed && !blend.hidden}
                {@render failureNote(blendNote, () => (blendNoteClosed = true))}
            {/if}
            {#if gridDraft.failed}
                {@render failureNote(
                    gridDraft.failed,
                    () => (gridDraft.failed = null),
                )}
            {/if}
            <RefusalNote at={viewport} />
        </div>
        {#if viewerContext.hasSlices}
            <SliceScrollbar />
        {/if}
        <!-- The registration view's own bar has its Blend's controls. -->
        <ViewControls blend={viewRole === "blend" ? undefined : blend} />
    </section>
</div>
{#if segmentationContext.createDialog}
    {#key segmentationContext.createDialog}
        <CreateSegmentationDialog />
    {/key}
{/if}

<style>
    /* Base layout styles */
    .main {
        display: flex;
        flex-direction: row;
        flex: 1;
        color: rgba(255, 255, 255, 0.8);
    }

    .viewer-section {
        position: relative;
        display: flex;
        flex: 1;
        min-width: 0;
        /* The bar sits below the image, so it never covers part of the retina. */
        padding-bottom: 2rem;
    }
    /* The viewport's messages from its top left, one under the other; the image under them still takes the pointer. */
    .notices {
        position: absolute;
        top: 0.5rem;
        inset-inline: 0.5rem;
        z-index: 2;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 0.5rem;
        pointer-events: none;
    }
    /* Says what the blend waits for. */
    .viewport-line {
        padding: 0.25rem 0.5rem;
        background: var(--color-background);
        color: var(--color-text-primary);
    }
    .note {
        max-width: 100%;
    }
</style>
