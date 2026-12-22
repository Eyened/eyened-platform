<script lang="ts">
    // A label's words, whose " (required)" at the end stands out. The label itself stays one string.
    const REQUIRED = " (required)";
    let { text }: { text: string } = $props();
</script>

{#if text.endsWith(REQUIRED)}{text.slice(0, -REQUIRED.length)}
    <span
        class="font-(--text-heading-compact-01--font-weight) text-text-primary"
        >(required)</span
    >{:else}{text}{/if}
