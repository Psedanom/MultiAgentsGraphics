#version 300 es
precision highp float;
/*
Fragment shader con luz ambiente y spotlights (los semaforos).
Creado con ayuda de Claude, y utilizando como referencia el tutorial de 
"WebGL2 3D - Spot Lighting" by WebGL2 Fundamentals:
 https://webgl2fundamentals.org/webgl/lessons/webgl-3d-lighting-spot.html

 */
 

const int MAX_LIGHTS = 64;

in vec3 v_worldPosition;
in vec3 v_normal;
in vec2 v_texCoord;
in vec4 v_color;

uniform sampler2D u_texture;

uniform int u_useTexture;

uniform float u_colorScale;

uniform vec3 u_emissive;

uniform vec3 u_viewWorldPosition;
uniform float u_shininess;

uniform vec3 u_ambientLight;

uniform int u_numLights;
uniform vec3 u_lightPosition[MAX_LIGHTS];
uniform vec3 u_lightDirection[MAX_LIGHTS];
uniform vec3 u_lightColor[MAX_LIGHTS];

uniform float u_innerLimit;
uniform float u_outerLimit;


uniform float u_constant;
uniform float u_linear;
uniform float u_quadratic;

out vec4 outColor;

void main() {
    vec4 base;
    if (u_useTexture == 1) {
        base = texture(u_texture, v_texCoord);
    } else {
        base = v_color;
    }
    if (base.a < 0.05) discard;

    vec3 albedo = base.rgb * u_colorScale;
    vec3 normal = normalize(v_normal);
    vec3 surfaceToViewDirection = normalize(u_viewWorldPosition - v_worldPosition);

    vec3 result = albedo * u_ambientLight;

    for (int i = 0; i < MAX_LIGHTS; i++) {
        if (i >= u_numLights) break;

        // Mismos nombres que en la leccion: surfaceToLight / surfaceToView
        vec3 toLight = u_lightPosition[i] - v_worldPosition;
        float distance = length(toLight);
        vec3 surfaceToLightDirection = toLight / distance;
        vec3 halfVector = normalize(surfaceToLightDirection + surfaceToViewDirection);

        // El punto esta dentro del cono? (leccion: dotFromDirection + smoothstep)
        float dotFromDirection = dot(surfaceToLightDirection,
                                     -normalize(u_lightDirection[i]));
        float inLight = smoothstep(u_outerLimit, u_innerLimit, dotFromDirection);
        if (inLight <= 0.0) continue;

        // Atenuacion (no esta en la leccion): la luz se debilita con la distancia
        float attenuation = 1.0 / (u_constant + u_linear * distance
                                   + u_quadratic * distance * distance);

        // Leccion: light = inLight * dot(normal, surfaceToLight); el max()
        // evita luz negativa en las caras que miran lejos del lente
        float diffuse = max(dot(normal, surfaceToLightDirection), 0.0);
        // Leccion: specular = inLight * pow(dot(normal, halfVector), shininess)
        float specular = 0.0;
        if (diffuse > 0.0) {
            specular = pow(max(dot(normal, halfVector), 0.0), u_shininess);
        }

        vec3 light = u_lightColor[i] * attenuation * inLight;
        result += albedo * diffuse * light + 0.2 * specular * light;
    }

    result += u_emissive;
    outColor = vec4(result, 1.0);
}
