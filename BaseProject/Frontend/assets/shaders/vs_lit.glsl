#version 300 es
/*
 Vertex shader para objetos que reciben luz.
 */

in vec4 a_position;
in vec3 a_normal;
in vec2 a_texCoord;
in vec4 a_color;

uniform mat4 u_world;
uniform mat4 u_worldInverseTransform;
uniform mat4 u_worldViewProjection;

out vec3 v_worldPosition;
out vec3 v_normal;
out vec2 v_texCoord;
out vec4 v_color;

void main() {
    gl_Position = u_worldViewProjection * a_position;

    // Posicion del punto en el mundo (sin proyectar), para medir la
    // distancia y la direccion hacia cada luz
    v_worldPosition = (u_world * a_position).xyz;
    v_normal = mat3(u_worldInverseTransform) * a_normal;

    v_texCoord = a_texCoord;
    v_color = a_color;
}
