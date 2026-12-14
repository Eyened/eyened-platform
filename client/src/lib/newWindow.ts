import type { Component } from "svelte";

import { mount, unmount } from "svelte";

export function windowFeatures(): string {
    const screenWidth = window.screen.availWidth;
    const screenHeight = window.screen.availHeight;
    const width = 0.5 * screenWidth; // 50% of screen width
    const height = 0.8 * screenHeight; // 80% of screen height
    const left = (screenWidth - width) / 2;
    const top = (screenHeight - height) / 2;
    return [
        `width=${width}`,
        `height=${height}`,
        `left=${left}`,
        `top=${top}`,
        "resizable=yes",
        "scrollbars=yes",
        "toolbar=no",
        "menubar=no",
        "status=no",
        "location=no",
    ].join(",");
}

/** A blank window centred on the screen; call it inside the click, or the browser blocks it. */
export function openBlankWindow(): Window | null {
    const newWin = window.open("", "_blank", windowFeatures());
    if (!newWin) alert("Popup blocked! Please allow popups for this site.");
    return newWin;
}

/** Copies the page's stylesheets into another window's document, marked so a later copy can replace them. */
export function copyStyles(doc: Document): void {
    document
        .querySelectorAll<
            HTMLLinkElement | HTMLStyleElement
        >("link[rel='stylesheet'], style")
        .forEach((node) => {
            let copy: HTMLElement;
            if (node instanceof HTMLLinkElement) {
                const link = doc.createElement("link");
                link.rel = "stylesheet";
                link.href = node.href;
                copy = link;
            } else {
                copy = doc.createElement("style");
                copy.textContent = node.textContent;
            }
            copy.dataset.eyenedStyle = "";
            doc.head.append(copy);
        });
}

/** Applies the browser window's resolved theme to a popup document. */
export function copyTheme(doc: Document): void {
    const selected = document.documentElement.dataset.theme;
    if (selected) {
        doc.documentElement.dataset.theme = selected;
    } else {
        delete doc.documentElement.dataset.theme;
    }
}

/** Copies the page's styles into the window and mounts the component; it unmounts when the window goes. */
export function mountInWindow(
    newWin: Window,
    Component: Component,
    props: any,
    title: string,
): void {
    newWin.document.title = title;
    copyTheme(newWin.document);

    // Inject the same CSS styles used in the main window
    document
        .querySelectorAll("link[rel='stylesheet'], style")
        .forEach((styleNode) => {
            const newStyle = newWin.document.createElement(styleNode.tagName);
            if (styleNode.tagName.toLowerCase() === "link") {
                // Clone <link> elements (stylesheets)
                newStyle.href = (styleNode as HTMLLinkElement).href;
                newStyle.rel = "stylesheet";
            } else {
                // Clone <style> elements (internal styles)
                newStyle.innerHTML = (styleNode as HTMLStyleElement).innerHTML;
            }
            newWin.document.head.appendChild(newStyle);
        });

    const app = mount(Component, {
        target: newWin.document.body,
        props,
    });

    // Cleanup when the window is closed
    newWin.addEventListener("beforeunload", () => {
        unmount(app);
    });
}

export function openNewWindow(
    Component: Component,
    props: any,
    title: string,
): Window | null {
    const newWin = openBlankWindow();
    if (newWin) mountInWindow(newWin, Component, props, title);
    return newWin;
}
