<script lang="ts">
    import type { WindowLevel } from "$lib/viewer/viewer-utils";
    import DoubleRangeSlider from "../DoubleRangeSlider.svelte";
    import Brightness from "../icons/Brightness.svelte";

    interface Props {
        /** 0–1 */
        windowLevel: WindowLevel;
        iconSize?: string;
        /** Stretch to the container instead of a fixed 10em slider. */
        fill?: boolean;
    }

    let {
        windowLevel = $bindable(),
        iconSize = "2em",
        fill = false,
    }: Props = $props();
</script>

<div class="container" class:fill>
    <Brightness size={iconSize} />
    <div class="slider">
        <DoubleRangeSlider
            bind:start={windowLevel.min}
            bind:end={windowLevel.max}
        />
    </div>
</div>

<style>
    div.container {
        display: flex;
    }
    div.slider {
        margin: 0em 1em;
        width: 10em;
    }
    div.fill {
        align-items: center;
    }
    div.fill div.slider {
        flex: 1;
        width: auto;
        min-width: 0;
    }
</style>
