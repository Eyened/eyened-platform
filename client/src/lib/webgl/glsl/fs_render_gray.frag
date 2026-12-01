#version 300 es
precision highp float;
precision highp usampler2D;

// Integer gray. u_gray_levels is 65535 for R16UI, so the sample is 0–1
// before the same window an RGBA texture uses.
uniform usampler2D u_image;
uniform vec2 u_window_level;
uniform float u_gray_levels;

in vec2 v_uv;

layout(location = 0) out vec4 color_out;

void main() {
    float g = float(texture(u_image, v_uv).r) / u_gray_levels;
    float v = (g - u_window_level.x) / (u_window_level.y - u_window_level.x);
    color_out = vec4(vec3(v), 1.0);
}
