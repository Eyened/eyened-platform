<!--
@component
The viewer's region grid: header, left icon column and panel, tool options bar, canvas, pager and right column.
Below md the panels open over the images, one at a time, from the same rail buttons; the images and the pager are off meanwhile.
The right column shows one panel at a time: Segmentations, Overlays or, below a divider, Grading (Forms without a task); the route picks the first.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { InlineNotification } from "$lib/components/ui/inline-notification/index.js";
    import {
        CLIENT_DEFAULTS,
        mergeClientConfig,
    } from "$lib/config/clientDefaults";
    import LayersPanel from "$lib/layers/LayersPanel.svelte";
    import {
        layerSections,
        panelOf,
        type LayerPanel,
    } from "$lib/layers/layerSections";
    import type { TaskContext } from "$lib/tasks/TaskContext.svelte";
    import Document from "carbon-icons-svelte/lib/Document.svelte";
    import Help from "carbon-icons-svelte/lib/Help.svelte";
    import Image from "carbon-icons-svelte/lib/Image.svelte";
    import Information from "carbon-icons-svelte/lib/Information.svelte";
    import Layers from "carbon-icons-svelte/lib/Layers.svelte";
    import Overlay from "carbon-icons-svelte/lib/Overlay.svelte";
    import { getContext, onMount, tick, untrack, type Snippet } from "svelte";
    import SaveStateSlot from "$lib/saving/SaveStateSlot.svelte";
    import { MediaQuery } from "svelte/reactivity";
    import {
        saveTracker,
        type RevealTarget,
    } from "$lib/saving/saveTracker.svelte";
    import type { Selected } from "$lib/layers/layerSelection.svelte";
    import { stepHistory } from "$lib/layers/objectHistory";
    import { sectionOf } from "$lib/layers/selectedObject";
    import { TEXT_FIELDS } from "$lib/utils/textFields";
    import { lastInputWasKeyboard } from "$lib/viewer/lastInput";
    import { OPEN_FLOATING, OPEN_TOOLTIP } from "$lib/viewer/viewer-utils";
    import { shortTitle, titleText, type ViewportTitle } from "./imageMeta";
    import type { ImageGET } from "../../types/openapi_types";
    import HelpPanel from "./HelpPanel.svelte";
    import InfoPanel from "./InfoPanel.svelte";
    import ImagesPanel from "./ImagesPanel.svelte";
    import LeaveViewModal from "./LeaveViewModal.svelte";
    import MagnifierPanel from "./MagnifierPanel.svelte";
    import Pager from "./Pager.svelte";
    import {
        RIGHT_MIN_PX,
        RIGHT_STEP_PX,
        rightMax,
        rightWidth,
    } from "./rightWidth";
    import SaveFailureToast from "./SaveFailureToast.svelte";
    import Splitter from "./Splitter.svelte";
    import { historyKey } from "./tools/keymap";
    import ToolOptionsBar from "./tools/ToolOptionsBar.svelte";
    import ToolPalette from "./tools/ToolPalette.svelte";
    import ThumbnailStrip from "./ThumbnailStrip.svelte";
    import ViewportGrid from "./ViewportGrid.svelte";
    import type { Workspace } from "./workspace.svelte";
    import WorkspaceHeader, { type TaskHeader } from "./WorkspaceHeader.svelte";
    import {
        readLeftPanel,
        readRightOpen,
        readRightWidth,
        writeLeftPanel,
        writeRightOpen,
        writeRightWidth,
        type LeftPanel,
    } from "./workspacePrefs";

    let {
        viewer,
        tile,
        titleFor,
        instanceFor,
        onaddimages,
        onremoveimage,
        unlinksFrom,
        task = null,
        emptyMessage = null,
        forms,
        startOnGrading = false,
        failed = () => false,
    }: {
        viewer: Snippet<[string]>;
        tile: Snippet<[string]>;
        titleFor: (imageId: string) => ViewportTitle | null;
        /** The image's metadata; for an OCT's `_proj`, its OCT's. */
        instanceFor: (imageId: string) => ImageGET | null;
        onaddimages: () => void;
        /** Takes an image out of the window; it rejects with the reason when the image has to stay. */
        onremoveimage: (imageId: string) => Promise<unknown>;
        /** What that also takes the image out of, e.g. "set 12's images"; null when only the window changes. */
        unlinksFrom: (imageId: string) => string | null;
        task?: TaskHeader | null;
        emptyMessage?: string | null;
        /** The Grading or Forms panel's content; it calls `shown` once a form it opened shows in its window. */
        forms?: Snippet<[shown: () => void]>;
        /** Below md, open on Grading with focus on the footer's button (the last set left from there). */
        startOnGrading?: boolean;
        /** Whether the image couldn't load; its tile's name says so. */
        failed?: (imageId: string) => boolean;
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    const uid = $props.id();
    const md = new MediaQuery("min-width: 42rem");
    const xlg = new MediaQuery("min-width: 82rem");
    const narrow = $derived(!md.current);
    const RAIL_PX = 48;
    const LEFT_PX = 288;
    let frame: HTMLElement | undefined = $state();

    // Images starts closed while the strip is on: the strip already shows the catalogue.
    // ASSUMPTION: read once at mount (plan decision 22).
    const defaultLeft: LeftPanel | null = workspace.strip ? null : "images";
    /** The wide left panel: the stored choice, else the default. */
    function initialLeft(): LeftPanel | null {
        const stored = readLeftPanel();
        return stored === undefined ? defaultLeft : stored;
    }

    // Wide state: stored per user.
    let left: LeftPanel | null = $state(md.current ? initialLeft() : null);
    let rightChoice: boolean | undefined = $state(readRightOpen());
    // The user's choice beats the below-xlg default.
    const rightOpen = $derived(rightChoice ?? xlg.current);
    type RightPanel = LayerPanel | "forms";
    // The grade route opens on Grading, /view on Segmentations; never stored.
    let panel: RightPanel = $state(
        untrack(() => (task ? "forms" : "segmentations")),
    );

    // Narrow state: one panel at a time, over the images, never stored.
    let overlay: "left" | "right" | null = $state(null);
    let overlayLeft: LeftPanel = $state("images");

    const leftShown = $derived(
        narrow ? (overlay === "left" ? overlayLeft : null) : left,
    );
    const rightShown = $derived(narrow ? overlay === "right" : rightOpen);
    // The open right column's width at md and up: the user's, clamped to what the grid leaves.
    let frameWidth = $state(0);
    let savedRight = $state(readRightWidth());
    let rightBefore = 0;
    let rightStart = 0;
    const room = $derived(frameWidth - RAIL_PX - (left ? LEFT_PX : 0));
    const rightPx = $derived(rightWidth(savedRight, room));

    function keepRight(px: number) {
        savedRight = rightWidth(Math.round(px), room);
        writeRightWidth(savedRight);
    }
    const overlayOpen = $derived(narrow && overlay !== null);
    const formsName = $derived(task ? "Grading" : "Forms");
    const footer = $derived(
        narrow &&
            task !== null &&
            !!(task.tag || task.holder || task.comment || task.status),
    );
    // Closing the holder notice lasts for this set; the next set is a page load.
    let holderNoticeClosed = $state(false);
    // Where focus was before it entered the holder notice; closing returns it there.
    let holderNoticeReturn: HTMLElement | null = null;

    function holderNoticeFocusIn(
        e: FocusEvent & { currentTarget: HTMLElement },
    ) {
        const from = e.relatedTarget as HTMLElement | null;
        if (!e.currentTarget.contains(from)) holderNoticeReturn = from;
    }

    function closeHolderNotice() {
        if (holderNoticeReturn?.isConnected) holderNoticeReturn.focus();
        holderNoticeClosed = true;
    }
    let footerHeight = $state(0);

    onMount(() => {
        if (startOnGrading && narrow) void reopenGrading();
    });

    async function reopenGrading() {
        panel = "forms";
        overlay = "right";
        opener = byControls(`${uid}-forms`);
        await tick();
        (
            document.querySelector<HTMLElement>(
                '[data-set-footer] [data-set-control="primary"]',
            ) ?? document.getElementById(`${uid}-forms-title`)
        )?.focus();
    }
    // Every patient in the catalogue, in view or not.
    const patients = $derived(
        new Set(
            workspace.catalogue
                .map((id) => instanceFor(id)?.patient.id)
                .filter((id) => id !== undefined),
        ).size,
    );
    /** What a right panel follows, and the image there; the panel's title names both. */
    interface Reach {
        where: string;
        image: string;
        /** The image in short, the panel's second line below md. */
        short: string;
    }
    const selectedReach = $derived.by((): Reach => {
        const position = workspace.selected;
        const imageId = workspace.slots[position]?.imageId ?? null;
        const title = imageId ? titleFor(imageId) : null;
        const image = title
            ? titleText({ ...title, demographics: "" })
            : imageId || !workspace.loaded
              ? "Loading…"
              : "Empty";
        return {
            where: `Viewport ${position + 1}`,
            image,
            short: title ? shortTitle(title) : image,
        };
    });
    // While the registration view is open, the layers panels show its targeted viewer.
    const viewReach = $derived.by((): Reach | null => {
        const view = workspace.registrationView;
        if (!view) return null;
        const imageId = view[view.target];
        const title = imageId ? titleFor(imageId) : null;
        const image = title
            ? titleText({ ...title, demographics: "" })
            : "Empty";
        return {
            where: view.target === "fixed" ? "Fixed" : "Moving",
            image,
            short: title ? shortTitle(title) : image,
        };
    });
    const reach = $derived(viewReach ?? selectedReach);
    /** What opened the panel, for Esc below md; null when it wasn't a control. */
    let opener: HTMLElement | null = null;
    /** Where focus was before a docked left panel opened; right-panel icons don't change it. */
    let leftOpener: HTMLElement | null = null;
    // The Magnifier is placed and clamped inside the canvas.
    let canvasWidth = $state(0);
    let canvasHeight = $state(0);

    const LEFT_PANELS = [
        { id: "images", label: "Images", Icon: Image },
        { id: "info", label: "Info", Icon: Information },
        { id: "help", label: "Help", Icon: Help, key: "F1" },
    ] as const;
    // Carbon's UI shell header action: the open one has its panel's fill, so the two read as one shape.
    // It is as wide as the rail, so its fill covers the line between rail and panel.
    const RAIL_PANEL_BUTTON =
        "w-full hover:[&_svg]:text-icon-primary aria-expanded:bg-layer-01 aria-expanded:not-focus-visible:border-y-border-subtle-01 aria-expanded:hover:bg-layer-hover-01 [&_svg]:text-icon-secondary aria-expanded:[&_svg]:text-icon-primary";
    const taskContext = getContext<TaskContext | undefined>("taskContext");
    const taskHide = mergeClientConfig(
        CLIENT_DEFAULTS,
        taskContext?.task.task_definition.config,
    ).layout.hide;
    // A panel the task's layout.hide leaves empty on every image gets no rail button.
    const taskPanels = new Set(
        layerSections({
            is2D: true,
            hasEtdrsSchema: true,
            hasRegistrationSchema: true,
            blend: true,
            projection: true,
            localizer: true,
            angio: true,
            hide: taskHide,
        }).map(panelOf),
    );
    const rightPanels = (
        [
            { id: "segmentations", Icon: Layers },
            { id: "overlays", Icon: Overlay },
            { id: "forms", Icon: Document },
        ] as const
    ).filter((item) => item.id === "forms" || taskPanels.has(item.id));
    const LAYER_PANELS: readonly LayerPanel[] = ["segmentations", "overlays"];
    const LAYER_NAMES: Record<LayerPanel, string> = {
        segmentations: "Segmentations",
        overlays: "Overlays",
    };
    const panelName = (id: RightPanel) =>
        id === "forms" ? formsName : LAYER_NAMES[id];
    /** A right panel's focus target: its heading. */
    const rightTitle = (id: RightPanel) =>
        document.getElementById(`${uid}-${id}-title`);
    /** IconButton's tooltip trigger replaces any id, so buttons are found by what they control. */
    const byControls = (id: string) =>
        document.querySelector<HTMLElement>(`[aria-controls="${id}"]`);

    function setRight(open: boolean) {
        rightChoice = open;
        writeRightOpen(open);
    }

    /** Stay and the header's "couldn't save" bring the grader to the item: selected in a viewport showing its image, the selected one if none does, on its pane's Retry. */
    async function revealItem(target: Extract<RevealTarget, { to: "layers" }>) {
        // The registration open in the view stays there, on the pair that didn't save and its note's Retry. With no such pair, the pane's Retry is the way.
        if (
            workspace.viewSaver?.target === target &&
            workspace.registrationView?.failed
        ) {
            workspace.showPairFailure();
            await tick();
            document.querySelector<HTMLElement>("[data-note-retry]")?.focus();
            return;
        }
        if (!(await workspace.leaveRegistrationView())) return;
        const slotOf = () =>
            workspace.slots.findIndex(
                (slot) => slot.imageId === target.imageId,
            );
        if (slotOf() === -1 && workspace.catalogue.includes(target.imageId)) {
            workspace.load(workspace.selected, target.imageId);
            // Its viewer hands over its layers once it is mounted.
            await tick();
        }
        const position = slotOf();
        // ASSUMPTION: for an image that isn't open, the panel opens without a selection change.
        if (position !== -1) {
            workspace.select(position);
            // Another maximised viewport would hide this one.
            if (workspace.maximised !== null) workspace.maximised = position;
        }
        const layers =
            position !== -1 ? workspace.selectedViewport?.layers : undefined;
        if (layers) {
            const { item, scan } = target;
            if (scan !== undefined && layers.viewerContext.image.is3D)
                layers.viewerContext.setIndex(scan);
            if (item.kind === "segmentation") {
                const { segmentation } = item;
                const { segmentationContext } = layers.mainViewerContext;
                // Shown too, so the next stroke is in sight.
                segmentationContext.activateSegmentationItem(
                    segmentationContext.getSegmentationItem(segmentation),
                );
            } else if (item.kind !== "new registration")
                // A New registration not created yet has no row to select.
                layers.selection.select(item);
        }
        workspace.setLayerSection(target.section, true);
        panel = panelOf(target.section);
        if (narrow) {
            opener = null;
            overlay = "right";
        } else setRight(true);
        await tick();
        // The pane's Retry; while the save still runs there is none, so the selected row's name.
        // With the image not open nothing is selected, so the panel's heading.
        (
            document.querySelector<HTMLElement>("[data-save-retry]") ??
            document.querySelector<HTMLElement>(
                "[data-layers-list] [data-layer-row].selected button",
            ) ??
            rightTitle(panel)
        )?.focus();
    }
    /** The Cursor's bar, Options: the selected object's Selected pane, with its row in sight. */
    async function openPane(selected: Selected) {
        const section = sectionOf(selected);
        workspace.setLayerSection(section, true);
        panel = panelOf(section);
        if (narrow) {
            opener = document.activeElement as HTMLElement | null;
            overlay = "right";
        } else setRight(true);
        // A mouse click leaves the keys with the image, unless the pane covers it.
        if (!narrow && !lastInputWasKeyboard()) return;
        await tick();
        // Never Delete or Remove: a second Enter would take the object away.
        (
            document.querySelector<HTMLElement>(
                '[data-slot=selected-pane] :is(button, input):enabled:not([aria-label="Delete"], [aria-label="Remove"], [tabindex="-1"])',
            ) ??
            document.querySelector<HTMLElement>(
                "[data-slot=selected-pane] h3",
            ) ??
            rightTitle(panel)
        )?.focus();
    }

    /** Undo and Redo from a right panel act on the selected viewport's image, as they do from the image. A text field keeps its own. */
    async function onpanelkeydown(e: KeyboardEvent, id: LayerPanel) {
        const way = historyKey(e);
        const from = e.target as HTMLElement;
        if (!way || from.matches(TEXT_FIELDS)) return;
        e.preventDefault();
        const layers = workspace.selectedViewport?.layers;
        if (!layers || e.repeat) return;
        stepHistory(layers, way);
        await tick();
        // The step can take away the row or pane that had focus.
        if (!from.isConnected) rightTitle(id)?.focus();
    }

    /** Below md the comments and the status live in Grading's footer: show it first. */
    async function reveal(target: Exclude<RevealTarget, { to: "focus" }>) {
        if (target.to === "layers") return revealItem(target);
        if (narrow) {
            panel = "forms";
            opener = null;
            overlay = "right";
            await tick();
        }
        target.focus();
    }
    $effect(() => {
        saveTracker.revealer = reveal;
        return () => {
            if (saveTracker.revealer === reveal) saveTracker.revealer = null;
        };
    });

    /** Opening a left panel moves focus to its heading (overview §3). */
    async function focusPanel(panel: LeftPanel) {
        await tick();
        document.getElementById(`${uid}-${panel}-title`)?.focus();
    }

    function toggleLeft(panel: LeftPanel, e: MouseEvent) {
        opener = e.currentTarget as HTMLElement;
        if (narrow) {
            overlay = leftShown === panel ? null : "left";
            overlayLeft = panel;
            if (overlay) void focusPanel(panel);
            return;
        }
        leftOpener = opener;
        left = left === panel ? null : panel;
        writeLeftPanel(left);
        if (left) void focusPanel(left);
    }

    /** Another panel's icon swaps it in; the shown panel's icon folds the column, or below md closes the panel. */
    function toggleRight(id: RightPanel, e: MouseEvent) {
        opener = e.currentTarget as HTMLElement;
        const open = !(rightShown && panel === id);
        panel = id;
        if (!narrow) {
            setRight(open);
            return;
        }
        overlay = open ? "right" : null;
        if (open) void tick().then(() => rightTitle(id)?.focus());
    }

    /** Below md: Esc or a press on the images. After Esc focus goes back to what opened the panel; after a press, or when that has gone, to the selected viewport. */
    async function closeOverlay(back: "opener" | "viewport") {
        overlay = null;
        // The images stay inert until the DOM updates.
        await tick();
        if (
            back === "opener" &&
            opener?.isConnected &&
            opener !== document.body
        )
            opener.focus();
        else focusViewport();
    }

    /** Below md: arming a tool closes the panel; focus stays on the rail or goes to the tool's list. */
    function closeForTool() {
        overlay = null;
    }

    /** Below md: Grading or Forms closes once the form shows in its window. */
    function formShown() {
        if (overlay === "right" && panel === "forms")
            void closeOverlay("viewport");
    }

    /** Gives the keys to the selected viewport. */
    function focusViewport() {
        // In the registration view an empty or loading cell takes the keys itself.
        frame
            ?.querySelector<HTMLElement>(
                workspace.registrationView
                    ? '[data-view-cell][aria-current="true"][tabindex], [data-view-cell][aria-current="true"] .viewer'
                    : '[aria-current="true"] :is(.viewer, [data-image-placeholder], [data-empty-viewport])',
            )
            ?.focus();
    }

    // A mouse click on a plain button hands the keys back to the selected viewport.
    function onclick(e: MouseEvent) {
        const button = (e.target as Element).closest("button");
        if (!button || e.detail === 0) return;
        // Menus, tool lists and popovers close when they lose focus; a strip tile and a Copy button keep it.
        if (
            button.matches(
                "[aria-haspopup], [aria-expanded]:not([data-panel-button]), [data-tile-index], [data-keep-focus]",
            )
        )
            return;
        if (document.querySelector(OPEN_FLOATING)) return;
        requestAnimationFrame(() => {
            // Safari and Firefox on macOS don't focus a clicked button, so focus is on <body>.
            const active = document.activeElement;
            if (active !== button && active !== document.body) return;
            focusViewport();
        });
    }

    function onkeydown(e: KeyboardEvent) {
        if (e.key !== "Escape") return;
        if (overlayOpen) {
            // An edited field or an open list takes the press first.
            if (e.defaultPrevented || document.querySelector(OPEN_FLOATING))
                return;
            e.preventDefault();
            void closeOverlay("opener");
            return;
        }
        // Wide: Esc inside a docked left panel closes it. A field with text, or an open menu, takes Esc first.
        if (left === null || e.defaultPrevented) return;
        if (!document.getElementById(`${uid}-left`)?.contains(e.target as Node))
            return;
        // An open tooltip takes Esc first (bits-ui closes it on the document); only the next Esc closes the panel.
        if (document.querySelector(OPEN_TOOLTIP)) return;
        e.preventDefault();
        void closeLeft(left);
    }

    /** Back to where focus was before the panel opened; when that has gone or sat in the panel, to the panel's icon. */
    async function closeLeft(closing: LeftPanel) {
        const column = document.getElementById(`${uid}-left`);
        const back =
            leftOpener?.isConnected && !column?.contains(leftOpener)
                ? leftOpener
                : byControls(`${uid}-${closing}`);
        left = null;
        writeLeftPanel(left);
        await tick();
        back?.focus();
    }

    /** Esc from anywhere else in the viewer: whatever took it before has marked it as handled. A field keeps its own. */
    function onwindowescape(e: KeyboardEvent) {
        if (e.defaultPrevented || e.repeat) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (overlayOpen) {
            // A press beside a panel's controls leaves the focus on <body>, outside the frame.
            if (e.target === document.body) void closeOverlay("opener");
            return;
        }
        const target = e.target as Element | null;
        if (
            target?.closest(
                'input:not([type="radio"], [type="checkbox"]), textarea, select, [contenteditable="true"], [role="dialog"]',
            )
        )
            return;
        workspace.escape();
    }

    // F1 opens Help from anywhere but a text field, a dialog or an open ⋯ list.
    function onwindowkeydown(e: KeyboardEvent) {
        if (e.key === "Escape") onwindowescape(e);
        if (e.key !== "F1") return;
        const target = e.target as Element | null;
        if (
            target?.closest(
                'input, textarea, select, [contenteditable="true"], [role="dialog"], [data-slot="overflow-menu"]',
            )
        )
            return;
        e.preventDefault();
        void openHelp();
    }

    async function openHelp() {
        if (narrow) {
            opener = null;
            overlay = "left";
            overlayLeft = "help";
            void focusPanel("help");
            return;
        }
        opener = document.activeElement as HTMLElement | null;
        // A repeat F1 while Help is open keeps the real opener.
        if (left !== "help") leftOpener = opener;
        left = "help";
        writeLeftPanel(left);
        void focusPanel("help");
    }

    async function chooseImage() {
        opener = document.activeElement as HTMLElement | null;
        if (narrow) {
            overlay = "left";
            overlayLeft = "images";
        } else {
            leftOpener = opener;
            left = "images";
            writeLeftPanel(left);
        }
        await tick();
        document
            .getElementById(`${uid}-images`)
            ?.querySelector<HTMLElement>('[data-index][tabindex="0"]')
            ?.focus();
    }

    function imageLoaded() {
        if (narrow) void closeOverlay("viewport");
    }

    // Crossing md closes an open overlay; the wide side reads the stored prefs again,
    // and focus stays in sight: from a panel it moves to the panel's button, from a control the other width doesn't have to the selected viewport.
    let wasNarrow = untrack(() => narrow);
    $effect.pre(() => {
        const now = narrow;
        if (now === wasNarrow) return;
        wasNarrow = now;
        untrack(() => void crossed(now));
    });

    async function crossed(nowNarrow: boolean) {
        const active = document.activeElement;
        const from = [...LEFT_PANELS, ...rightPanels].find(({ id }) =>
            document.getElementById(`${uid}-${id}`)?.contains(active),
        );
        overlay = null;
        if (!nowNarrow) {
            left = initialLeft();
            rightChoice = readRightOpen();
        }
        await tick();
        if (from) byControls(`${uid}-${from.id}`)?.focus();
        else if (
            active !== document.body &&
            document.activeElement === document.body
        )
            focusViewport();
    }
</script>

<svelte:window onkeydown={onwindowkeydown} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
    bind:this={frame}
    class="frame"
    class:narrow
    style="--rail: {RAIL_PX}px; --left: {left && !narrow
        ? `${LEFT_PX}px`
        : '0px'}; --right: {rightOpen && !narrow ? rightPx : RAIL_PX}px;"
    bind:clientWidth={frameWidth}
    {onkeydown}
    {onclick}
>
    <WorkspaceHeader {task} {narrow} {patients} />
    <nav class="rail" aria-label="Tools and panels">
        <ToolPalette onarm={closeForTool} />
        <div class="rail-bottom">
            {#each LEFT_PANELS as panel (panel.id)}
                <IconButton
                    label={panel.label}
                    shortcut={"key" in panel ? panel.key : undefined}
                    side="right"
                    aria-keyshortcuts={"key" in panel ? panel.key : undefined}
                    aria-expanded={leftShown === panel.id}
                    aria-controls="{uid}-{panel.id}"
                    data-panel-button
                    class={RAIL_PANEL_BUTTON}
                    onclick={(e) => toggleLeft(panel.id, e)}
                >
                    <panel.Icon />
                </IconButton>
            {/each}
        </div>
    </nav>
    <div
        id="{uid}-left"
        class="left"
        data-slot="workspace-panel"
        hidden={leftShown === null}
    >
        {#each LEFT_PANELS as panel (panel.id)}
            <section
                id="{uid}-{panel.id}"
                aria-labelledby="{uid}-{panel.id}-title"
                hidden={leftShown !== panel.id}
            >
                <h2
                    id="{uid}-{panel.id}-title"
                    tabindex="-1"
                    class="px-4 pt-3 pb-2 text-heading-compact-01 text-text-primary"
                >
                    {panel.label}
                </h2>
                {#if panel.id === "images"}
                    <ImagesPanel
                        {titleFor}
                        {instanceFor}
                        {onaddimages}
                        onloaded={imageLoaded}
                        onremove={onremoveimage}
                        {unlinksFrom}
                    />
                {:else if panel.id === "info"}
                    <InfoPanel
                        {instanceFor}
                        subtitle="{selectedReach.where} · {selectedReach.image}"
                        shown={leftShown === "info"}
                    />
                {:else if panel.id === "help"}
                    <HelpPanel shown={leftShown === "help"} />
                {/if}
            </section>
        {/each}
    </div>
    <div class="tool-options">
        <ToolOptionsBar onoptions={openPane} {titleFor} />
    </div>
    <main
        class="canvas"
        inert={overlayOpen}
        bind:clientWidth={canvasWidth}
        bind:clientHeight={canvasHeight}
    >
        {#if emptyMessage}
            <p class="m-8 text-body-compact-01 text-text-primary">
                {emptyMessage}
            </p>
        {:else}
            <!-- Over the bottom of the canvas, above the bottom viewports' view bars, so the images don't move. -->
            <div class="notices">
                <SaveFailureToast />
                <!-- Always mounted, so screen readers announce the notice when it appears. -->
                <div role="status">
                    {#if task?.notice}
                        <InlineNotification
                            kind="success"
                            class="shadow-popover"
                            highContrast
                            title={task.notice.title}
                            subtitle={task.notice.subtitle}
                            role="none"
                        />
                    {/if}
                </div>
                <!-- Outside the live region: it is just there; after a lost Claim the holder tag announces the change. -->
                {#if task?.holderNotice && !holderNoticeClosed}
                    <InlineNotification
                        kind="warning"
                        class="shadow-popover"
                        highContrast
                        title={task.holderNotice.title}
                        subtitle={task.holderNotice.subtitle}
                        role={task.holderNotice.alert ? "alert" : "none"}
                        onfocusin={holderNoticeFocusIn}
                        onclose={closeHolderNotice}
                    />
                {/if}
            </div>
            {#if workspace.strip}
                <ThumbnailStrip {tile} {titleFor} {failed} {instanceFor} />
            {/if}
            <ViewportGrid {viewer} {titleFor} onchooseimage={chooseImage} />
            <MagnifierPanel
                width={canvasWidth}
                height={canvasHeight}
                {titleFor}
            />
        {/if}
    </main>
    <div class="pager" inert={overlayOpen}><Pager /></div>
    <aside class="right" aria-label="Right panel">
        <div class="right-rail">
            {#each rightPanels as item (item.id)}
                {#if item.id === "forms" && rightPanels.length > 1}
                    <!-- Grading and Forms follow the set or the window, the panels above it the selected viewport. -->
                    <hr class="my-2 border-border-subtle-01" />
                {/if}
                <IconButton
                    label={panelName(item.id)}
                    side="left"
                    aria-expanded={rightShown && panel === item.id}
                    aria-controls="{uid}-{item.id}"
                    data-panel-button
                    class={RAIL_PANEL_BUTTON}
                    onclick={(e) => toggleRight(item.id, e)}
                >
                    <item.Icon />
                </IconButton>
            {/each}
        </div>
        <div
            id="{uid}-right-panels"
            class="right-panels"
            data-slot="workspace-panel"
            hidden={!rightShown}
            style:scroll-padding-bottom={footer
                ? `${footerHeight}px`
                : undefined}
        >
            {#each LAYER_PANELS as id (id)}
                <!-- Named by its short name: the heading also holds the viewport and the image. -->
                <!-- The panel takes the keys that bubble up from its controls. -->
                <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
                <section
                    id="{uid}-{id}"
                    aria-label={LAYER_NAMES[id]}
                    hidden={panel !== id}
                    onkeydown={(e) => onpanelkeydown(e, id)}
                >
                    <!-- Only the shown panel is mounted, so focus after Delete finds its own list. -->
                    {#if panel === id}
                        <LayersPanel
                            panel={id}
                            name={LAYER_NAMES[id]}
                            {reach}
                            imageLine={narrow ? reach.short : undefined}
                            titleId="{uid}-{id}-title"
                        />
                    {/if}
                </section>
            {/each}
            <section
                id="{uid}-forms"
                aria-label={formsName}
                hidden={panel !== "forms"}
            >
                <h2
                    id="{uid}-forms-title"
                    tabindex="-1"
                    class="px-4 pt-3 pb-2 text-heading-compact-01 text-text-primary"
                >
                    {formsName}{#if task?.show.title}{` · ${task.label}`}{/if}
                </h2>
                {@render forms?.(formShown)}
                {#if footer && task}
                    <!-- Pinned to the bottom of the overlay; the scroll area keeps focused rows above it. -->
                    <div
                        class="footer"
                        data-set-footer
                        bind:offsetHeight={footerHeight}
                    >
                        <!-- At 320 px a tag and "1 form couldn't save" don't fit on one line, so it wraps. -->
                        <div class="flex min-h-6 flex-wrap items-center gap-2">
                            {@render task.tag?.()}{@render task.holder?.()}{@render task.comment?.()}
                            <div class="ms-auto">
                                <SaveStateSlot
                                    iconOnly={false}
                                    live={false}
                                    reserve={false}
                                />
                            </div>
                        </div>
                        {@render task.status?.("stacked")}
                    </div>
                {/if}
            </section>
        </div>
    </aside>
    {#if !narrow && rightOpen}
        <!-- Below md there is no splitter: the panel stays 240 px. -->
        <Splitter
            axis="col"
            label="Right panel width"
            controls="{uid}-right-panels"
            valueNow={rightPx}
            valueMin={RIGHT_MIN_PX}
            valueMax={rightMax(room)}
            style="top: 48px; bottom: 0; right: {rightPx - 4}px;"
            ondragstart={() => {
                rightBefore = savedRight;
                rightStart = rightPx;
            }}
            ondrag={(delta) =>
                (savedRight = rightWidth(Math.round(rightStart - delta), room))}
            ondragend={() => writeRightWidth(savedRight)}
            oncancel={() => (savedRight = rightBefore)}
            onstep={(direction) =>
                keepRight(rightPx - direction * RIGHT_STEP_PX)}
            onlimit={(end) =>
                keepRight(end === "min" ? RIGHT_MIN_PX : rightMax(room))}
            onreset={() => keepRight(RIGHT_MIN_PX)}
        />
    {/if}
    {#if overlayOpen}
        <div
            class="scrim"
            aria-hidden="true"
            onclick={() => closeOverlay("viewport")}
        ></div>
    {/if}
</div>

{#if workspace.leaveQuestion}
    <LeaveViewModal />
{/if}

<style>
    .frame {
        position: relative;
        display: grid;
        flex: 1;
        min-height: 0;
        /* Keeps the viewer's z-indexes below menus portalled to <body>. */
        isolation: isolate;
        grid-template-columns: var(--rail) var(--left) minmax(0, 1fr) var(
                --right
            );
        grid-template-rows: 48px minmax(64px, auto) minmax(0, 1fr) auto;
        /* The options bar spans the rail and the left panel, so the armed tool's icon sits under the tool column. */
        grid-template-areas:
            "header header header header"
            "tools tools tools right"
            "rail left canvas right"
            "rail left pager right";
    }
    .rail {
        grid-area: rail;
        display: flex;
        flex-direction: column;
        overflow-y: auto;
        /* A classic 16 px scrollbar would cover the band chevrons at the rail's edge; wheel, touch and focus still scroll. */
        scrollbar-width: none;
        background: var(--color-layer-01);
        /* Not a border, so the open panel's button can cover it. */
        box-shadow: inset -1px 0 var(--color-border-subtle-01);
    }
    /* At short heights the bottom group joins the top one and they scroll together (S2 side navigation).
       The top border keeps panels and tools apart even then. */
    .rail-bottom {
        display: flex;
        flex-direction: column;
        margin-top: auto;
        background: var(--color-background);
        border-top: 1px solid var(--color-border-subtle-01);
        box-shadow: inset -1px 0 var(--color-border-subtle-01);
    }
    .left {
        grid-area: left;
        overflow-y: auto;
        background: var(--color-layer-01);
    }
    .tool-options {
        grid-area: tools;
        background: var(--color-layer-01);
        border-bottom: 1px solid var(--color-border-subtle-01);
    }
    .canvas {
        grid-area: canvas;
        position: relative;
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
    }
    .notices {
        position: absolute;
        inset-inline: 16px;
        bottom: 40px;
        z-index: 10;
        display: flex;
        flex-direction: column;
        gap: 8px;
        pointer-events: none;
    }
    .notices > :global(*) {
        pointer-events: auto;
    }
    .pager {
        grid-area: pager;
    }
    .right {
        grid-area: right;
        display: flex;
        flex-direction: row-reverse;
        min-height: 0;
        background: var(--color-layer-01);
        border-inline-start: 1px solid var(--color-border-subtle-01);
    }
    .right-rail {
        display: flex;
        flex: none;
        flex-direction: column;
        width: 48px;
        background: var(--color-background);
        box-shadow: inset 1px 0 var(--color-border-subtle-01);
    }
    .right-panels {
        flex: 1;
        min-width: 0;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
    }
    /* The shown panel fills the column; a layers panel shares its height between list and pane, and below 21rem the column scrolls (WCAG 1.4.10). */
    .right-panels > section:not([hidden]) {
        display: flex;
        flex: 1;
        flex-direction: column;
        min-height: 0;
    }
    .right-panels > section:not([id$="-forms"]):not([hidden]) {
        min-height: 21rem;
    }
    .footer {
        position: sticky;
        bottom: 0;
        margin-top: auto;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        padding: 0.5rem 1rem 0.75rem;
        background: var(--color-layer-01);
        border-top: 1px solid var(--color-border-subtle-01);
    }
    /* Below md the rail alone takes the column, and the panels lie over the images and the pager, never wider than the room between the rails. */
    .narrow .right {
        display: contents;
    }
    .narrow .right-rail {
        grid-area: right;
    }
    .narrow :is(.left, .right-panels):not([hidden]),
    .scrim {
        grid-area: canvas-start / canvas-start / pager-end / canvas-end;
        position: absolute;
        inset-block: 0;
    }
    /* The shadows reach only toward the images, not over the options bar. */
    .narrow .left:not([hidden]) {
        inset-inline-start: 0;
        z-index: 20;
        width: min(288px, 100%);
        box-shadow: 6px 0 6px -6px var(--color-shadow);
    }
    .narrow .right-panels:not([hidden]) {
        inset-inline-end: 0;
        z-index: 20;
        width: min(240px, 100%);
        background: var(--color-layer-01);
        box-shadow: -6px 0 6px -6px var(--color-shadow);
    }
    /* See-through: the images keep their colours and don't take the press that closes the panel. */
    .scrim {
        inset-inline: 0;
        z-index: 10;
    }
</style>
