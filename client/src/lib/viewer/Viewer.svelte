<script lang="ts">
    import type {
        EventName,
        ViewerModifiers,
        ViewerWheelData,
    } from "./viewer-utils";
    import type { ViewerContext } from "./viewerContext.svelte";
    import { OPEN_FLOATING } from "./viewer-utils";
    import { getContext, onDestroy, onMount } from "svelte";
    import { ViewerWindowContext } from "$lib/viewer-window/viewerWindowContext.svelte";
    import { keepViewOnResize, sameTransform } from "./viewportGeometry";

    export interface Props {
        /** False keeps the viewer out of the Tab order, as in a strip tile; a press still focuses it. */
        tabbable?: boolean;
    }
    let { tabbable = true }: Props = $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    const viewerWindowContext = getContext<ViewerWindowContext>(
        "viewerWindowContext",
    );
    // ViewportGrid's box; drawing outside it (a scrolled strip tile) is clipped.
    const getClip = getContext<(() => DOMRect | null) | undefined>(
        "viewportClip",
    );

    // add viewer to viewerWindowContext
    // this registers the viewerContext for repaint callbacks
    onDestroy(viewerWindowContext.addViewer(viewerContext));

    let viewerElement: HTMLDivElement;

    // A viewport keeps its view (centre and scale) when it resizes; only a viewport at fit stays at fit.
    // The first callback still fits: viewerSize starts at 100 × 100 with the fit transform.
    onMount(() => {
        const resizeObserver = new ResizeObserver(() => {
            const viewingRect = viewerElement.getBoundingClientRect();
            const { width, height } = viewingRect;
            if (width === 0 || height === 0) return;
            const atFit = sameTransform(
                viewerContext.transform,
                viewerContext.getInitTransform(),
            );
            const from = viewerContext.viewerSize;
            viewerContext.viewingRect = viewingRect;
            // The 2D canvas has a pixel per device pixel, so thin lines stay sharp on a high-density screen.
            // A DPR change without a resize (another screen) applies on the next resize.
            const dpr = window.devicePixelRatio || 1;
            viewerContext.dpr = dpr;
            viewerContext.canvas2D.width = Math.round(width * dpr);
            viewerContext.canvas2D.height = Math.round(height * dpr);
            viewerContext.canvas2D.style.width = `${width}px`;
            viewerContext.canvas2D.style.height = `${height}px`;
            viewerContext.viewerSize = { width, height };
            if (atFit) viewerContext.initTransform();
            else
                viewerContext.transform = keepViewOnResize(
                    viewerContext.transform,
                    from,
                    { width, height },
                );
        });

        resizeObserver.observe(viewerElement);
        viewerContext.measure = () => ({
            box: viewerElement.getBoundingClientRect(),
            clip: getClip?.() ?? null,
        });

        return () => {
            resizeObserver.disconnect();
            viewerContext.measure = null;
        };
    });

    //
    onMount(() => {
        // canvas2D is a raw <canvas> created and owned by ViewerContext
        // (document.createElement, used directly for 2D rendering outside
        // Svelte's reactivity); it must be attached imperatively.
        // eslint-disable-next-line svelte/no-dom-manipulating -- canvas2D is owned by ViewerContext, not Svelte-managed
        viewerElement.appendChild(viewerContext.canvas2D);
        // A page step onto a loading image focused its placeholder; the viewer takes that focus when the image arrives.
        if (
            tabbable &&
            viewerWindowContext.focusOnArrival === viewerContext.image.image_id
        ) {
            viewerWindowContext.focusOnArrival = null;
            const active = document.activeElement;
            if (
                active === document.body ||
                active?.matches("[data-image-placeholder]")
            )
                viewerElement.focus();
        }
    });

    // event handling
    let cursor = {
        x: 0,
        y: 0,
    };

    const keyboardCursor = viewerContext.keyboardCursor;
    // The cursor's pointer events carry no modifiers, so Shift+arrow never reads as Shift+drag.
    const NO_MODIFIERS: ViewerModifiers = {
        shift: false,
        ctrl: false,
        alt: false,
        meta: false,
    };
    let pointerInside = false;
    let announcement = $state("");

    onMount(() => {
        keyboardCursor.host = {
            size: () => viewerContext.viewerSize,
            send: (name, event) => {
                cursor = { ...keyboardCursor.position };
                forwardEvent(name, event, NO_MODIFIERS);
            },
            changed: (on) => {
                viewerContext.active = on || pointerInside;
                announcement = on
                    ? "Keyboard cursor on"
                    : "Keyboard cursor off";
            },
        };
        return () => {
            keyboardCursor.leave();
            keyboardCursor.host = undefined;
        };
    });

    let dismissing = false;

    let pointerDown = false;
    let modifierState: ViewerModifiers = {
        shift: false,
        ctrl: false,
        alt: false,
        meta: false,
    };

    function wheelDeltaToPixels(event: WheelEvent, value: number): number {
        switch (event.deltaMode) {
            case WheelEvent.DOM_DELTA_LINE:
                return value * 16;
            case WheelEvent.DOM_DELTA_PAGE:
                return value * window.innerHeight;
            default:
                return value;
        }
    }

    function buildModifiers(event: Event): ViewerModifiers {
        const eventWithModifiers = event as
            | KeyboardEvent
            | MouseEvent
            | WheelEvent
            | PointerEvent;
        if (typeof eventWithModifiers.shiftKey === "boolean") {
            return {
                shift: modifierState.shift || eventWithModifiers.shiftKey,
                ctrl: modifierState.ctrl || eventWithModifiers.ctrlKey,
                alt: modifierState.alt || eventWithModifiers.altKey,
                meta: modifierState.meta || eventWithModifiers.metaKey,
            };
        }
        return modifierState;
    }

    function buildWheelData(
        event: WheelEvent,
        modifiers: ViewerModifiers,
    ): ViewerWheelData {
        const deltaXPx = wheelDeltaToPixels(event, event.deltaX);
        const deltaYPx = wheelDeltaToPixels(event, event.deltaY);
        const primaryDeltaPx = Math.abs(deltaYPx) > 0.001 ? deltaYPx : deltaXPx;
        return {
            deltaXPx,
            deltaYPx,
            primaryDeltaPx,
            zoomIntent: modifiers.shift || modifiers.ctrl || modifiers.meta,
        };
    }

    function updateModifierState(event: KeyboardEvent, value: boolean) {
        if (event.key === "Shift") modifierState.shift = value;
        if (event.key === "Control") modifierState.ctrl = value;
        if (event.key === "Alt") modifierState.alt = value;
        if (event.key === "Meta") modifierState.meta = value;
    }

    function resetModifierState() {
        modifierState = { shift: false, ctrl: false, alt: false, meta: false };
    }

    function forwardEvent(
        eventName: EventName,
        event: Event,
        modifiers: ViewerModifiers = buildModifiers(event),
    ) {
        const position = viewerContext.viewerToImageCoordinates(cursor);
        const wheel =
            event instanceof WheelEvent
                ? buildWheelData(event, modifiers)
                : undefined;
        viewerContext.forwardEvent(eventName, {
            event,
            viewerContext,
            cursor,
            position,
            modifiers,
            wheel,
        });
    }

    function onpointerenter(e: PointerEvent) {
        pointerInside = true;
        viewerContext.active = true;
        forwardEvent("pointerenter", e);
    }

    function onpointerleave(e: PointerEvent) {
        pointerInside = false;
        // The keyboard cursor keeps the viewport active after the mouse has gone.
        if (!pointerDown && !keyboardCursor.on) {
            viewerContext.active = false;
        }
        resetModifierState();
        forwardEvent("pointerleave", e);
    }

    function onpointerdown(e: PointerEvent) {
        dismissing = !!document.querySelector(OPEN_FLOATING);
        if (dismissing) return;
        // Capture the pointer to ensure we get all events even if the pointer moves outside the viewer until the pointer is released
        viewerElement.setPointerCapture(e.pointerId);
        pointerDown = true;
        forwardEvent("pointerdown", e);
    }

    function onpointerup(e: PointerEvent) {
        if (dismissing) {
            dismissing = false;
            return;
        }
        // Release the pointer
        viewerElement.releasePointerCapture(e.pointerId);
        pointerDown = false;
        forwardEvent("pointerup", e);
    }

    // A pen leaving the screen mid-stroke ends the press as a release would.
    function onpointercancel(e: PointerEvent) {
        pointerDown = false;
        dismissing = false;
        forwardEvent("pointercancel", e);
    }

    function onkeydown(e: KeyboardEvent) {
        updateModifierState(e, true);
        // A strip tile has no keyboard cursor.
        if (!viewerContext.isStripTile && keyboardCursor.keydown(e)) return;
        forwardEvent("keydown", e);
    }

    function onkeyup(e: KeyboardEvent) {
        updateModifierState(e, false);
        if (keyboardCursor.keyup(e)) return;
        forwardEvent("keyup", e);
    }

    function onpointermove(e: PointerEvent) {
        cursor = {
            x: e.x - viewerContext.viewingRect.left,
            y: e.y - viewerContext.viewingRect.top,
        };
        keyboardCursor.follow(cursor);
        forwardEvent("pointermove", e);
    }

    function onwheel(e: WheelEvent) {
        forwardEvent("wheel", e);
    }

    function ondblclick(e: MouseEvent) {
        forwardEvent("dblclick", e);
    }

    function oncontextmenu(e: MouseEvent) {
        e.preventDefault();
    }

    function onblur(e: FocusEvent) {
        resetModifierState();
        // The H keyup never arrives once focus has left, so end the hold here.
        viewerContext.hideHeld = false;
        // Before the keyboard cursor releases its press, so a tool can drop it.
        forwardEvent("blur", e);
        keyboardCursor.leave();
    }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="main">
    <div
        class="viewer"
        tabindex={tabbable ? 0 : -1}
        bind:this={viewerElement}
        {onpointerdown}
        {onpointerup}
        {onpointercancel}
        {onpointermove}
        {onpointerenter}
        {onpointerleave}
        {onwheel}
        {ondblclick}
        {onkeydown}
        {onkeyup}
        {onblur}
        {oncontextmenu}
    ></div>
    <span role="status" class="sr-only">{announcement}</span>
</div>

<style>
    div.main {
        display: flex;
        flex: 1;
        /* The viewer never grows past its container; the WebGL drawing follows this box. */
        min-width: 0;
        position: relative;
        flex-direction: column;
        align-items: center;
    }
    div.viewer {
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        right: 0;
        user-select: none;
        touch-action: none;
        outline: none;
        /* https://stackoverflow.com/questions/59010779/pointer-event-issue-pointercancel-with-pressure-input-pen */
    }
</style>
