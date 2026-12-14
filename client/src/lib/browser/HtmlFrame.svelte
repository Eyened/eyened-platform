<script lang="ts">
    let { html, title }: { html: string; title: string } = $props();

    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`;

    function fitContent(event: Event) {
        const frame = event.currentTarget as HTMLIFrameElement;
        const contentHeight =
            frame.contentDocument?.documentElement.scrollHeight ?? 0;
        if (contentHeight > 0) {
            frame.style.height = `${Math.max(contentHeight, 256)}px`;
        }
    }
</script>

<!-- Same-origin lets the parent measure the document. Scripts and network access stay blocked. -->
<iframe
    class="min-h-64 w-full border-0 bg-layer-01"
    {title}
    sandbox="allow-same-origin"
    referrerpolicy="no-referrer"
    srcdoc={csp + html}
    onload={fitContent}
></iframe>
