#version 300 es
precision highp float;
/*
 * Plain texture lookup for models with a baked texture (CYBERPUNK_BAKED).
 * Pairs with vs_color_texture.glsl.
 */

in vec2 v_texCoord;

uniform sampler2D u_texture;

out vec4 outColor;

void main() {
    vec4 texel = texture(u_texture, v_texCoord);
    if (texel.a < 0.05) discard;
    outColor = vec4(texel.rgb, 1.0);
}
