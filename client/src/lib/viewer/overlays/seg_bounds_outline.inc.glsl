// Requires: uniform bool u_show_seg_bounds; in vec2 v_uv;

// Screen pixels from the plane's nearest edge. Read once, because fwidth isn't defined inside a branch.
float segPlaneEdgePx;

// A 1 px light line between two 1 px dark ones, so it shows on bright and dark images.
bool isSegPlaneOutlineScreen() {
    vec2 edge = min(v_uv, 1.0 - v_uv) / fwidth(v_uv);
    segPlaneEdgePx = min(edge.x, edge.y);
    return u_show_seg_bounds && segPlaneEdgePx < 3.0;
}

// After isSegPlaneOutlineScreen.
vec4 segPlaneOutlineColor() {
    return segPlaneEdgePx >= 1.0 && segPlaneEdgePx < 2.0
        ? vec4(0.78, 0.78, 0.78, 0.38)
        : vec4(0.0, 0.0, 0.0, 0.6);
}

void applySegPlaneOutline(inout vec4 color) {
    if (!isSegPlaneOutlineScreen()) {
        return;
    }
    vec4 outline = segPlaneOutlineColor();
    color = mix(color, outline, outline.a);
}
