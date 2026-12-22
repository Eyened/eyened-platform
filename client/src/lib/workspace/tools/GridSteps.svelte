<!--
@component
The two steps of placing an ETDRS grid as text: the current one's number is in a filled circle. Screen readers get a list, with each step's state in its label.
-->
<script lang="ts">
    import ChevronRight from "carbon-icons-svelte/lib/ChevronRight.svelte";

    let { current }: { current: 1 | 2 } = $props();
</script>

<ol
    aria-label="Steps"
    class="flex shrink-0 items-center gap-1 text-body-compact-01 text-text-secondary"
>
    {#each ["Fovea", "Disc edge"] as name, i (name)}
        {@const step = i + 1}
        {@const isCurrent = step === current}
        <li
            class={[
                "flex items-center gap-1",
                isCurrent && "text-text-primary",
            ]}
            aria-current={isCurrent ? "step" : undefined}
        >
            {#if i > 0}<ChevronRight aria-hidden="true" />{/if}
            <span
                class={[
                    "flex size-5 items-center justify-center rounded-full text-label-01",
                    isCurrent && "bg-background-brand text-text-on-color",
                ]}>{step}</span
            >
            {name}<span class="sr-only"
                >, {isCurrent
                    ? "current"
                    : step < current
                      ? "done"
                      : "to do"}</span
            >
        </li>
    {/each}
</ol>
