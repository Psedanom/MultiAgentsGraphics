/*
 * Drawing multiple objects to represent the agents from the Python server
 * Using the custom Object3D class.
 *
 * The scene shows colored cubes.
 *
 * Requires running the server from the TC2008B repo:
 * TC2008B/BaseProject/Backend/agents_server.py
 *
 * Gilberto Echeverria
 * 2026-09-04
 */


'use strict';

import * as twgl from 'twgl-base.js';
import GUI from 'lil-gui';
import { M4, V3, type Mat4, type Vec3 } from '../libs/3d-lib';
import { Scene } from '../libs/scene_multi_shader.js';
import { randomColor } from '../libs/color.ts';
import { Object3DProgram } from '../libs/object3d_multi_shader.ts';
import { Camera3D } from '../libs/camera3d.ts';
import { cubeFaceColors } from '../libs/shapes.ts';
import { ObjLoader } from '../libs/obj_loader.ts';

// Functions and arrays for the communication with the API
import { agents, obstacles, initAgentsModel,
         update, getAgents, getObstacles, getRoads, roads,
         getTrafficLights, trafficLightStates, saveHeatmap } from '../libs/api_connection.js';

// Define the shader code, using GLSL 3.00
import vsColorGLSL from '../assets/shaders/vs_color.glsl?raw';
import fsColorGLSL from '../assets/shaders/fs_color.glsl?raw';
// Shaders for the buildings: they only read the baked texture
import vsTextureGLSL from '../assets/shaders/vs_color_texture.glsl?raw';
import fsBakedGLSL from '../assets/shaders/fs_baked.glsl?raw';
// Shaders con iluminacion (luz ambiente y spotlights de los semaforos)
import vsLitGLSL from '../assets/shaders/vs_lit.glsl?raw';
import fsLitGLSL from '../assets/shaders/fs_lit.glsl?raw';

// Objetos de minecraft Ayuda de Claude para poder cargar edificios
import twr1Obj from '../assets/models/MC_CyPk_TWR_1.obj?raw';
import twr2Obj from '../assets/models/MC_CyPk_TWR_2.obj?raw';
import twr3Obj from '../assets/models/MC_CyPk_TWR_3.obj?raw';
import twr4Obj from '../assets/models/MC_CyPk_TWR_4.obj?raw';
import twr5Obj from '../assets/models/MC_CyPk_TWR_5.obj?raw';
import twr6Obj from '../assets/models/MC_CyPk_TWR_6.obj?raw';
import twr7Obj from '../assets/models/MC_CyPk_TWR_7.obj?raw';
import towerObj from '../assets/models/CYBERPUNK_BAKED.obj?raw';
import towerPng from '../assets/textures/cyberpunk_baked.png';
import twr1Png from '../assets/textures/MC_CyPk_TWR_1.png';
import twr2Png from '../assets/textures/MC_CyPk_TWR_2.png';
import twr3Png from '../assets/textures/MC_CyPk_TWR_3.png';
import twr4Png from '../assets/textures/MC_CyPk_TWR_4.png';
import twr5Png from '../assets/textures/MC_CyPk_TWR_5.png';
import twr6Png from '../assets/textures/MC_CyPk_TWR_6.png';
import twr7Png from '../assets/textures/MC_CyPk_TWR_7.png';

// Minecart
import minecartObj from '../assets/models/minecart.obj?raw';
import minecartPng from '../assets/textures/minecart.png';

// Cielo nocturno (imagen equirectangular) que se ve por dentro de una esfera grande
import skyPng from '../assets/textures/night_sky.jpg';

// Textura de la calle: linea amarilla discontinua, se repite a lo largo de la calle
import roadPng from '../assets/textures/road.jpg';

// Textura gris oscura para el suelo que rellena los huecos de la ciudad
import groundPng from '../assets/textures/ground.webp';

// Semaforo: no usa textura, cada parte tiene un color (material del MTL)
import trafficLightObj from '../assets/models/traffic_light.obj?raw';
import trafficLightMtl from '../assets/models/traffic_light.mtl?raw';

// Tipos de torres
const TOWERS = [
    { name: 'cyberpunk', obj: towerObj, png: towerPng },
    { name: 'tower1', obj: twr1Obj, png: twr1Png },
    { name: 'tower2', obj: twr2Obj, png: twr2Png },
    { name: 'tower3', obj: twr3Obj, png: twr3Png },
    { name: 'tower4', obj: twr4Obj, png: twr4Png },
    { name: 'tower5', obj: twr5Obj, png: twr5Png },
    { name: 'tower6', obj: twr6Obj, png: twr6Png },
    { name: 'tower7', obj: twr7Obj, png: twr7Png },
];

// Tamaño maximo de una torre en celdas
const MAX_TOWER_CELLS = 4;

// Escalado del minecart
const CART_SCALE = 0.7;


const GROUND_Y = 0.5;

// Radio de la esfera del cielo. Debe ser menor que el plano lejano de la camara (200)
const SKY_RADIUS = 100;

// Cuantas celdas de calle abarca una repeticion de la textura (a lo largo de la calle)
const ROAD_TILE_CELLS = 4;

// Cuanto mas abajo que las calles y los edificios va el suelo, para que
// no se encimen sus texturas
const GROUND_DEPTH = 0.02;
// Celdas extra que se agregan alrededor de la ciudad
const GROUND_MARGIN = 1;

// Cuanto se corre el semaforo hacia la orilla de la calle, desde el centro de su celda
const LIGHT_CURB_OFFSET = 0.35;
// Vector (x, z) hacia donde avanzan los carros en cada direccion
const DIRECTION_VECTOR: Record<string, [number, number]> = {
    Up: [0, 1],
    Down: [0, -1],
    Left: [-1, 0],
    Right: [1, 0],
};

// ---- Luces de los semaforos ----
// Maximo de spotlights que calcula el shader (debe ser igual a MAX_LIGHTS en fs_lit.glsl).
// Si hay mas semaforos, se usan los que estan mas cerca de lo que mira la camara.
const MAX_LIGHTS = 64;
// Altura de cada lente respecto al suelo (el modelo mide 1.63 de alto)
const LENS_HEIGHT = { red: 1.52, yellow: 1.36, green: 1.20 };
// Cuanto se adelanta la luz respecto al centro del semaforo (0 = dentro del cuerpo, a la altura del lente)
const LENS_FORWARD = 0.03;
// Cuanto se inclina la luz hacia abajo (radianes), para que caiga sobre la calle
const LIGHT_TILT = 0.35;
// Atenuacion: la luz se debilita con la distancia (1 / (c + l*d + q*d^2))
const ATTENUATION = { constant: 1.0, linear: 0.2, quadratic: 0.2 };
// Color de la luz y brillo propio del lente encendido
const RED_LIGHT: [number, number, number] = [1.0, 0.12, 0.08];
const GREEN_LIGHT: [number, number, number] = [0.1, 1.0, 0.25];
// Cuanto se oscurece un lente apagado
const LENS_OFF = 0.12;
// Colores (Kd del MTL) con los que se reconoce cada lente dentro del modelo
const LENS_COLORS: Record<'red' | 'yellow' | 'green', [number, number, number]> = {
    red: [0.800119, 0.019102, 0.014517],
    yellow: [0.800266, 0.361073, 0.022665],
    green: [0.000672, 0.800315, 0.017383],
};

// Un semaforo ya colocado: donde esta y hacia donde mira (angulo alrededor de Y)
interface TrafficLight {
    // Celda del mapa del semaforo ("x,z"), para buscar su estado en el servidor
    key: string;
    x: number;
    z: number;
    angle: number;
}

// Modelo para cada edificio
interface Building {
    model: string;
    object: Object3DProgram;
}

class APIConnectionScene extends Scene {

    // Variable for the scene settings
    settings = {
        // Speed in degrees
        rotationSpeed: {
            x: 10,
            y: 10,
            z: 10,
        },
        updateDelay: 1000,
        // Iluminacion: luz ambiente (noche) y spotlights de los semaforos
        lighting: {
            ambient: 0.35,
            intensity: 3,
            // Medio angulo del cono: lleno dentro del interno, se apaga en el externo
            innerAngle: 18,
            outerAngle: 38,
        },
    };

    // Duration of the animation in milliseconds
    camera: Camera3D;
    object: Object3DProgram;
    elapsed: number = 0;
    buildings: Building[] = [];
    // Se vuelve true cuando la malla de las calles ya fue creada
    hasRoads = false;
    // Se vuelve true cuando el suelo de concreto ya fue creado
    hasGround = false;
    // Semaforos de la ciudad
    trafficLights: TrafficLight[] = [];
    // Textura blanca de 1x1, para los objetos que usan el color de sus vertices
    whiteTexture: WebGLTexture;
    // Direccion de cada minecart
    headings = new Map<string, number>();
    // Tamano de cada modelo de edificio, para escalarlo
    modelSize = new Map<string, [number, number, number]>();

    constructor(gl: WebGL2RenderingContext) {
        super(gl, {
            color: {vs: vsColorGLSL, fs: fsColorGLSL},
            textured: {vs: vsTextureGLSL, fs: fsBakedGLSL}, // Claude ayudo a meter la parte de las texturas Baked
            lit: {vs: vsLitGLSL, fs: fsLitGLSL},
        });

        this.whiteTexture = twgl.createTexture(gl, {
            src: [255, 255, 255, 255],
            width: 1,
            height: 1,
            min: gl.NEAREST,
            mag: gl.NEAREST,
        });

        // Configure the camera for this scene
        this.camera = new Camera3D(
            0,              // ID
            45,             // Distance to target
            0.6,             // Azimut
            0.7,             // Elevation
            [0, 0, 10],
            [14, 0, 14]);
       
        this.camera.panOffset = [0, 0, 0];
        
        this.camera.setupControls();

        // Create a base cube object to be replicated in the scene
        this.object = this.addObject('cube', 'color', cubeFaceColors(0.5), randomColor());

        this.loadTowers();
        this.loadModel('minecart', minecartObj, minecartPng);
        this.createSkybox();
        this.loadTrafficLight();
    }

    // Construye una esfera cuyas caras apuntan hacia adentro y la cubre con la imagen del cielo.
    // La imagen es equirectangular: u da la vuelta a la esfera y v va del
    // polo de abajo (0) al polo de arriba (1).
    createSkybox(): void {
        const { gl } = this;
        const lonSteps = 64;
        const latSteps = 32;
        const position: number[] = [];
        const texCoord: number[] = [];
        const indices: number[] = [];

        for (let j = 0; j <= latSteps; j++) {
            const v = j / latSteps;
            const lat = (v - 0.5) * Math.PI;            // de -90 (abajo) a +90 (arriba)
            for (let i = 0; i <= lonSteps; i++) {
                const u = i / lonSteps;
                const lon = (u - 0.5) * 2 * Math.PI;    // de -180 a +180
                // lon = 0 es la direccion -Z, y +X esta a +90 grados
                position.push(
                    SKY_RADIUS * Math.cos(lat) * Math.sin(lon),
                    SKY_RADIUS * Math.sin(lat),
                    -SKY_RADIUS * Math.cos(lat) * Math.cos(lon));
                texCoord.push(u, v);
            }
        }

        // Dos triangulos por cuadro de la malla. Este orden hace que la cara frontal de
        // cada triangulo mire al interior de la esfera, donde esta la camara.
        const row = lonSteps + 1;
        for (let j = 0; j < latSteps; j++) {
            for (let i = 0; i < lonSteps; i++) {
                const a = j * row + i;
                const b = a + 1;
                const c = a + row;
                const d = c + 1;
                indices.push(a, b, c, b, d, c);
            }
        }

        const sky = this.addObject('skybox', 'textured', {
            a_position: { numComponents: 3, data: position },
            a_texCoord: { numComponents: 2, data: texCoord },
            indices: { numComponents: 3, data: indices },
        }, [1, 1, 1, 1]);
        sky.texture = twgl.createTexture(gl, {
            min: gl.LINEAR,
            mag: gl.LINEAR,
            wrap: gl.CLAMP_TO_EDGE,
            flipY: true,
            src: skyPng,
        });
    }

    // Dibuja el cielo centrado en la camara, para que nunca se acerque ni se
    // aleje. Va primero y no escribe profundidad, asi que todo lo demas
    // se dibuja encima.
    renderSkybox(viewProjectionMatrix: Mat4): void {
        const { gl } = this;
        const sky = this.getObject('skybox');
        const transforms = M4.translation(this.camera.posArray);

        gl.depthMask(false);
        this.drawObject('skybox', {
            u_worldViewProjection: M4.multiply(viewProjectionMatrix, transforms),
            u_texture: sky.texture,
        });
        gl.depthMask(true);
    }

    // Cargar cada modelo de torre para poder duplicarlo
    loadTowers(): void {
        for (const tower of TOWERS) {
            this.loadModel(tower.name, tower.obj, tower.png);
        }
    }

    
    loadModel(name: string, obj: string, png: string): void {
        const { gl } = this;
        const arrays = new ObjLoader().loadObj(obj);
        const object = this.addObject(name, 'lit', arrays as unknown as twgl.Arrays, [1, 1, 1, 1]);
        object.texture = twgl.createTexture(gl, {
            min: gl.NEAREST,
            mag: gl.NEAREST,
            flipY: true,
            src: png,
        });

        
        const pos = arrays.a_position.data;
        const max = [-Infinity, -Infinity, -Infinity];
        const min = [Infinity, Infinity, Infinity];
        for (let i = 0; i < pos.length; i++) {
            max[i % 3] = Math.max(max[i % 3], pos[i]);
            min[i % 3] = Math.min(min[i % 3], pos[i]);
        }
        this.modelSize.set(name, [max[0] - min[0], max[1] - min[1], max[2] - min[2]]);
    }

   

    // Pone los edificios en su lugar con el maximo tamaño de celdas.
    // Ayuda de claude para poder tener edificios escalables a numero de celdas irregulares
    buildCity(): void {
        this.buildings = [];
        const cells = new Map<string, boolean>();   
        for (const o of obstacles) {
            cells.set(`${o.transforms.t.x},${o.transforms.t.z}`, false);
        }
        const free = (x: number, z: number) => cells.get(`${x},${z}`) === false;

       
        const sorted = [...obstacles].sort((a, b) =>
            a.transforms.t.z - b.transforms.t.z || a.transforms.t.x - b.transforms.t.x);

        for (const o of sorted) {
            const x0 = o.transforms.t.x;
            const z0 = o.transforms.t.z;
            if (!free(x0, z0)) continue;

            
            let w = 1;
            while (w < MAX_TOWER_CELLS && free(x0 + w, z0)) w++;
            let d = 1;
            const rowFree = (z: number) => {
                for (let i = 0; i < w; i++) if (!free(x0 + i, z)) return false;
                return true;
            };
            while (d < MAX_TOWER_CELLS && rowFree(z0 + d)) d++;

            for (let i = 0; i < w; i++)
                for (let j = 0; j < d; j++)
                    cells.set(`${x0 + i},${z0 + j}`, true);

            this.placeTower(x0 + (w - 1) / 2, z0 + (d - 1) / 2, w, d);
        }
    }

    // Pone un edificio en el centro de la celda dependiendo del tamaño de las celdas
    placeTower(cx: number, cz: number, w: number, d: number): void {
        // Choose a model from the position, so it is always the same one
        const index = Math.abs(Math.round(cx * 7 + cz * 13)) % TOWERS.length; // Ayuda a que el edificio sea el mismo dependiendo de la celda en la que esta
        const model = TOWERS[index].name;
        const [sx, , sz] = this.modelSize.get(model)!;

        // Ayuda de claude
        // revisa si el edificio tiene que girar
        const turn = sx !== sz && w !== d && (sx > sz) !== (w > d);
        const [fx, fz] = turn ? [sz, sx] : [sx, sz];

        // Escala el modelo para mantener la proporcion.
        const scale = Math.min(w / fx, d / fz) * 0.95;

        const object = this.duplicateObject(`building${this.buildings.length}`, model);
        object.setPosition(cx, GROUND_Y, cz);
        object.transforms.s = { x: scale, y: scale, z: scale };
        object.transforms.rr.y = turn ? Math.PI / 2 : 0;
        this.buildings.push({ model, object });
    }

    // Construye una malla con un cuadrado por cada celda de calle. Las celdas vienen
    // del servidor (getRoads). La textura tiene una linea discontinua a lo largo de su alto,
    // asi que cada cuadrado se gira para que la linea siga la direccion de la calle.
    buildRoads(): void {
        if (roads.length === 0) return;

        const isVertical = (d: string | null | undefined) => d === 'Up' || d === 'Down';
        const isHorizontal = (d: string | null | undefined) => d === 'Left' || d === 'Right';
        const directionAt = new Map<string, string | null>();
        for (const road of roads) {
            directionAt.set(`${road.x},${road.z}`, road.direction);
        }

        const position: number[] = [];
        const texCoord: number[] = [];
        const normal: number[] = [];
        const indices: number[] = [];

        for (const road of roads) {
            let vertical: boolean;
            if (road.direction) {
                vertical = isVertical(road.direction);
            } else {
                // Semaforo: no tiene direccion, asi que sigue la de las calles
                // que tiene al lado, en linea con el
                let v = 0;
                let h = 0;
                for (const dz of [-1, 1]) {
                    if (isVertical(directionAt.get(`${road.x},${road.z + dz}`))) v++;
                }
                for (const dx of [-1, 1]) {
                    if (isHorizontal(directionAt.get(`${road.x + dx},${road.z}`))) h++;
                }
                vertical = v >= h;
            }

            const x0 = road.x - 0.5;
            const x1 = road.x + 0.5;
            const z0 = road.z - 0.5;
            const z1 = road.z + 0.5;

            // Coordenadas de textura: la linea de la textura va a lo largo de v. A lo ancho
            // de la calle, u cubre toda la textura (la linea queda en medio de
            // la celda). A lo largo de la calle, v usa la posicion en el mundo, asi que
            // las rayas continuan de una celda a la siguiente.
            const uv = (x: number, z: number) => vertical
                ? [x - x0, z / ROAD_TILE_CELLS]
                : [z - z0, x / ROAD_TILE_CELLS];

            const base = position.length / 3;
            for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
                position.push(x, GROUND_Y, z);
                texCoord.push(...uv(x, z));
                normal.push(0, 1, 0);   // la calle mira hacia arriba
            }
            // a = 0, b = 1, c = 2, d = 3. La cara frontal mira hacia arriba.
            indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }

        const { gl } = this;
        const road = this.addObject('road', 'lit', {
            a_position: { numComponents: 3, data: position },
            a_texCoord: { numComponents: 2, data: texCoord },
            a_normal: { numComponents: 3, data: normal },
            indices: { numComponents: 3, data: indices },
        }, [1, 1, 1, 1]);
        road.texture = twgl.createTexture(gl, {
            min: gl.LINEAR_MIPMAP_LINEAR,
            mag: gl.LINEAR,
            wrap: gl.REPEAT,
            flipY: true,
            src: roadPng,
        });
        this.hasRoads = true;
    }

    renderRoads(viewProjectionMatrix: Mat4): void {
        if (!this.hasRoads) return;
        // Los vertices ya estan en coordenadas del mundo
        this.drawLit('road', M4.identity(), viewProjectionMatrix,
            { texture: this.getObject('road').texture });
    }

    // Carga el semaforo. Sus colores vienen de los materiales del archivo
    // MTL (un color por cada parte), no de una textura.
    // El modelo se divide en cuatro mallas: el cuerpo y una por cada lente
    // (rojo, amarillo, verde). Asi cada lente se dibuja por separado:
    // el que esta encendido brilla y los demas quedan oscuros. Los lentes se
    // reconocen por el color de su material (LENS_COLORS).
    loadTrafficLight(): void {
        const loader = new ObjLoader();
        loader.loadMtl(trafficLightMtl);    // Primero hay que leer los materiales
        const arrays = loader.loadObj(trafficLightObj);

        type Part = 'body' | 'red' | 'yellow' | 'green';
        const parts: Record<Part, { pos: number[], col: number[], nrm: number[] }> = {
            body: { pos: [], col: [], nrm: [] },
            red: { pos: [], col: [], nrm: [] },
            yellow: { pos: [], col: [], nrm: [] },
            green: { pos: [], col: [], nrm: [] },
        };
        const { a_position: pos, a_color: col, a_normal: nrm } = arrays;

        // Cada 3 vertices son un triangulo, y todos tienen el mismo material
        for (let v = 0; v < pos.data.length / 3; v += 3) {
            let part: Part = 'body';
            for (const lens of ['red', 'yellow', 'green'] as const) {
                const kd = LENS_COLORS[lens];
                if (Math.abs(col.data[v * 4] - kd[0]) < 0.001 &&
                    Math.abs(col.data[v * 4 + 1] - kd[1]) < 0.001 &&
                    Math.abs(col.data[v * 4 + 2] - kd[2]) < 0.001) {
                    part = lens;
                }
            }
            for (let k = v; k < v + 3; k++) {
                parts[part].pos.push(...pos.data.slice(k * 3, k * 3 + 3));
                parts[part].col.push(...col.data.slice(k * 4, k * 4 + 4));
                parts[part].nrm.push(...nrm.data.slice(k * 3, k * 3 + 3));
            }
        }

        for (const [name, data] of Object.entries(parts)) {
            this.addObject(`trafficLight_${name}`, 'lit', {
                a_position: { numComponents: 3, data: data.pos },
                a_color: { numComponents: 4, data: data.col },
                a_normal: { numComponents: 3, data: data.nrm },
            }, [1, 1, 1, 1]);
        }
    }

    // Coloca un semaforo en cada celda del mapa que tenga uno. Cada semaforo
    // mira a los carros que le llegan: su frente es lo contrario de
    // la direccion del trafico.
    buildTrafficLights(): void {
        this.trafficLights = [];

        const directionAt = new Map<string, string | null>();
        for (const road of roads) {
            directionAt.set(`${road.x},${road.z}`, road.direction);
        }

        for (const light of roads) {
            if (!light.isTrafficLight) continue;

            // El semaforo no tiene direccion propia (el servidor manda null),
            // asi que toma la de las calles que tiene al lado, en linea con el
            const vertical: string[] = [];
            const horizontal: string[] = [];
            for (const dz of [1, -1]) {
                const d = directionAt.get(`${light.x},${light.z + dz}`);
                if (d === 'Up' || d === 'Down') vertical.push(d);
            }
            for (const dx of [-1, 1]) {
                const d = directionAt.get(`${light.x + dx},${light.z}`);
                if (d === 'Left' || d === 'Right') horizontal.push(d);
            }
            let direction = 'Down';
            if (vertical.length > 0 && vertical.length >= horizontal.length) direction = vertical[0];
            else if (horizontal.length > 0) direction = horizontal[0];

            const [dx, dz] = DIRECTION_VECTOR[direction];
            const goesVertical = dx === 0;

            // Se mueve el semaforo hacia el lado de la calle que no tiene calle
            // (la orilla), para que no quede en medio de un carril
            const free = [-1, 1].filter(side => !directionAt.has(goesVertical
                ? `${light.x + side},${light.z}`
                : `${light.x},${light.z + side}`));
            const side = free.length > 0 ? free[0] : 0;

            this.trafficLights.push({
                key: `${light.x},${light.z}`,
                x: light.x + (goesVertical ? side * LIGHT_CURB_OFFSET : 0),
                z: light.z + (goesVertical ? 0 : side * LIGHT_CURB_OFFSET),
                // El modelo mira hacia +Z. rotationY(a) convierte +Z en (sin a, 0, cos a),
                // y tiene que mirar a los carros: contra la direccion del trafico
                angle: Math.atan2(-dx, -dz),
            });
        }
    }

    // Dibuja cada semaforo: el cuerpo y los tres lentes. El lente que
    // esta encendido (rojo o verde, segun el estado que manda el servidor)
    // brilla con su color. Los demas quedan oscuros.
    renderTrafficLights(viewProjectionMatrix: Mat4): void {
        for (const light of this.trafficLights) {
            const green = trafficLightStates.get(light.key) ?? false;

            let transforms: Mat4 = M4.rotationY(light.angle);
            transforms = M4.multiply(M4.translation(V3.create(light.x, GROUND_Y, light.z)), transforms);

            this.drawLit('trafficLight_body', transforms, viewProjectionMatrix);
            this.drawLit('trafficLight_red', transforms, viewProjectionMatrix,
                green ? { colorScale: LENS_OFF } : { emissive: RED_LIGHT });
            this.drawLit('trafficLight_yellow', transforms, viewProjectionMatrix,
                { colorScale: LENS_OFF });
            this.drawLit('trafficLight_green', transforms, viewProjectionMatrix,
                green ? { emissive: GREEN_LIGHT } : { colorScale: LENS_OFF });
        }
    }

    // Dibuja un objeto con el programa que tiene luz. Asigna todos los uniforms
    // cada vez, porque los valores se quedan en el programa entre un dibujo y otro.
    //  - texture: textura del objeto. Sin ella, se usa el color de los vertices.
    //  - colorScale: multiplica el color (para oscurecer el objeto).
    //  - emissive: color que emite el objeto, sin importar la luz.
    drawLit(
        name: string,
        world: Mat4,
        viewProjectionMatrix: Mat4,
        options: {
            texture?: WebGLTexture | null,
            colorScale?: number,
            emissive?: [number, number, number],
        } = {}
    ): void {
        this.drawObject(name, {
            u_world: world,
            u_worldInverseTransform: M4.transpose(M4.inverse(world)),
            u_worldViewProjection: M4.multiply(viewProjectionMatrix, world),
            u_texture: options.texture ?? this.whiteTexture,
            u_useTexture: options.texture ? 1 : 0,
            u_colorScale: options.colorScale ?? 1,
            u_emissive: options.emissive ?? [0, 0, 0],
        });
    }

    // Uniforms de la iluminacion, iguales para todo el cuadro: la luz ambiente
    // y los spotlights. Cada semaforo es un spotlight que sale de
    // su lente (rojo o verde, segun el estado), mirando hacia donde
    // mira el semaforo, un poco hacia abajo. Si hay mas luces que MAX_LIGHTS, se usan
    // las mas cercanas al punto que mira la camara.
    lightingUniforms(): Record<string, unknown> {
        const settings = this.settings.lighting;
        const target = this.camera.targetArray;
        const tiltCos = Math.cos(LIGHT_TILT);
        const tiltSin = Math.sin(LIGHT_TILT);

        const lights = this.trafficLights.map(light => {
            const green = trafficLightStates.get(light.key) ?? false;
            const sin = Math.sin(light.angle);
            const cos = Math.cos(light.angle);
            const color = green ? GREEN_LIGHT : RED_LIGHT;
            const x = light.x + sin * LENS_FORWARD;
            const y = GROUND_Y + (green ? LENS_HEIGHT.green : LENS_HEIGHT.red);
            const z = light.z + cos * LENS_FORWARD;
            return {
                position: [x, y, z],
                // Mira al frente del semaforo, inclinada hacia abajo
                direction: [sin * tiltCos, -tiltSin, cos * tiltCos],
                color: color.map(c => c * settings.intensity),
                distance: (x - target[0]) ** 2 + (z - target[2]) ** 2,
            };
        });
        lights.sort((a, b) => a.distance - b.distance);
        const used = lights.slice(0, MAX_LIGHTS);

        // Arreglos de tamano fijo, como los espera el shader
        const position = new Float32Array(MAX_LIGHTS * 3);
        const direction = new Float32Array(MAX_LIGHTS * 3);
        const color = new Float32Array(MAX_LIGHTS * 3);
        used.forEach((light, i) => {
            position.set(light.position, i * 3);
            direction.set(light.direction, i * 3);
            color.set(light.color, i * 3);
        });

        // El angulo exterior debe ser mayor que el interior
        const inner = settings.innerAngle;
        const outer = Math.max(settings.outerAngle, inner + 1);
        const toCos = (degrees: number) => Math.cos(degrees * Math.PI / 180);

        return {
            u_ambientLight: [settings.ambient, settings.ambient, settings.ambient],
            u_shininess: 32,
            u_numLights: used.length,
            u_lightPosition: position,
            u_lightDirection: direction,
            u_lightColor: color,
            u_innerLimit: toCos(inner),
            u_outerLimit: toCos(outer),
            u_constant: ATTENUATION.constant,
            u_linear: ATTENUATION.linear,
            u_quadratic: ATTENUATION.quadratic,
        };
    }

    // Construye un gran cuadrado plano de suelo gris bajo toda la ciudad, para que las
    // celdas que no tienen ni calle ni edificio no dejen ver el cielo. Va un poco
    // mas abajo que las calles y los edificios (GROUND_DEPTH), para que
    // las texturas nunca peleen por los mismos pixeles.
    buildGround(): void {
        const cells = [...obstacles.map(o => ({ x: o.transforms.t.x, z: o.transforms.t.z })), ...roads];
        if (cells.length === 0) return;

        // Area de la ciudad: el rectangulo mas pequeno que contiene todas las celdas
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const c of cells) {
            minX = Math.min(minX, c.x);
            maxX = Math.max(maxX, c.x);
            minZ = Math.min(minZ, c.z);
            maxZ = Math.max(maxZ, c.z);
        }
        // Cada celda va de -0.5 a +0.5 alrededor de su centro
        const x0 = minX - 0.5 - GROUND_MARGIN;
        const x1 = maxX + 0.5 + GROUND_MARGIN;
        const z0 = minZ - 0.5 - GROUND_MARGIN;
        const z1 = maxZ + 0.5 + GROUND_MARGIN;
        const y = GROUND_Y - GROUND_DEPTH;

        // La textura no se repite: se estira sobre todo el cuadrado,
        // asi que u y v van de 0 a 1 entre las esquinas
        const corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]];
        const { gl } = this;
        const ground = this.addObject('ground', 'lit', {
            a_position: { numComponents: 3, data: corners.flatMap(([x, z]) => [x, y, z]) },
            a_texCoord: { numComponents: 2, data: corners.flatMap(([x, z]) =>
                [(x - x0) / (x1 - x0), (z - z0) / (z1 - z0)]) },
            a_normal: { numComponents: 3, data: corners.flatMap(() => [0, 1, 0]) },
            // a = 0, b = 1, c = 2, d = 3. La cara frontal mira hacia arriba.
            indices: { numComponents: 3, data: [0, 2, 1, 1, 2, 3] },
        }, [1, 1, 1, 1]);
        ground.texture = twgl.createTexture(gl, {
            min: gl.LINEAR_MIPMAP_LINEAR,
            mag: gl.LINEAR,
            wrap: gl.CLAMP_TO_EDGE,
            flipY: true,
            src: groundPng,
        });
        this.hasGround = true;
    }

    renderGround(viewProjectionMatrix: Mat4): void {
        if (!this.hasGround) return;
        // Los vertices ya estan en coordenadas del mundo
        this.drawLit('ground', M4.identity(), viewProjectionMatrix,
            { texture: this.getObject('ground').texture });
    }

    prepareObject(object: Object3DProgram, viewProjectionMatrix: Mat4): void {
        // Get the WebGL context and program info

        // Prepare the vector for translation and scale
        const v3_tra: Vec3 = object.posArray;
        const v3_sca: Vec3 = object.scaArray;

        // Create the individual transform matrices
        const scaMat: Mat4 = M4.scale(v3_sca);
        const rotXMat: Mat4 = M4.rotationX(object.transforms.rr.x);
        const rotYMat: Mat4 = M4.rotationY(object.transforms.rr.y);
        const rotZMat: Mat4 = M4.rotationZ(object.transforms.rr.z);
        const traMat: Mat4 = M4.translation(v3_tra);

        // Create the composite matrix with all transformations
        let transforms: Mat4 = M4.identity();
        transforms = M4.multiply(scaMat, transforms);
        transforms = M4.multiply(rotXMat, transforms);
        transforms = M4.multiply(rotYMat, transforms);
        transforms = M4.multiply(rotZMat, transforms);
        transforms = M4.multiply(traMat, transforms);

        // Apply the projection to the final matrix for the
        // World-View-Projection
        const wvpMat: Mat4 = M4.multiply(viewProjectionMatrix, transforms);

        // The matrix to be used for normal transformations
        const normalMat = M4.transpose(M4.inverse(transforms));

        let uniforms = {
            u_world: transforms,
            u_worldViewProjection: wvpMat,
            u_worldInverseTransform: normalMat,
            u_ambientColor: object.color,
            u_diffuseColor: object.color,
            u_specularColor: object.color,
            u_shininess: object.shininess,
        }

        this.drawObject('cube', uniforms);
    }

    // Function to do the actual display of the scene
    async render(deltaTime: number): Promise<number> {
        const { gl } = this;

        // Clear the canvas
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        // Tell webgl to cull faces
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);

        // Scene uniforms
        const globalUniforms = {
            u_viewWorldPosition: this.camera.posArray,
            ...this.lightingUniforms(),
        }
        // Set the global uniforms for all the programs used
        for (const [_name, program] of this.programs) {
            gl.useProgram(program.program);
            twgl.setUniforms(program, globalUniforms);
        }

        // Check for camera keys and update the camera position
        this.camera.checkKeys();
        const viewProjectionMatrix = this.camera.setupViewProjection(gl);

        this.renderSkybox(viewProjectionMatrix);
        this.renderGround(viewProjectionMatrix);
        this.renderRoads(viewProjectionMatrix);
        this.renderTrafficLights(viewProjectionMatrix);
        this.renderObstacles(viewProjectionMatrix, deltaTime);
        this.renderAgents(viewProjectionMatrix, deltaTime);

        // Update the scene after the elapsed duration
        if (this.elapsed >= this.settings.updateDelay) {
            this.elapsed = 0;
            await update(this, 'minecart');
        } else {
            this.elapsed += deltaTime;
        }

        return 0;
    }

    // Ahora renderiza los edificios en la escena en lugar de cuadrados
    renderObstacles(
        viewProjectionMatrix: Mat4,
        _deltaTime: number
    ): void {
        for (const building of this.buildings) {
            this.prepareBuilding(building, viewProjectionMatrix);
        }
    }

   // Dibuja un minecart en la escena dependiendo de su direccion y posicion
    prepareCart(object: Object3DProgram, viewProjectionMatrix: Mat4): void {
        const pos = object.posArray;
        const old = object.oldPosArray as unknown as Vec3;
        const dx = pos[0] - old[0]; 
        const dz = pos[2] - old[2];
        // unicamente cambia de direccion si se mueve, si no mantiene su direccion.
        if (dx !== 0 || dz !== 0) {
            this.headings.set(object.id, Math.atan2(-dz, dx));
        }
        const heading = this.headings.get(object.id) ?? 0;

        let transforms: Mat4 = M4.identity();
        transforms = M4.multiply(M4.scale(V3.create(CART_SCALE, CART_SCALE, CART_SCALE)), transforms);
        transforms = M4.multiply(M4.rotationY(heading), transforms);
        transforms = M4.multiply(M4.translation(V3.create(pos[0], GROUND_Y, pos[2])), transforms);

        this.drawLit('minecart', transforms, viewProjectionMatrix,
            { texture: this.getObject('minecart').texture });
    }

    // Se dibuja un edificio en la escena dependiendo de su posicion y tamaño
    prepareBuilding(building: Building, viewProjectionMatrix: Mat4): void {
        const object = building.object;
        let transforms: Mat4 = M4.identity();
        transforms = M4.multiply(M4.scale(object.scaArray), transforms);
        transforms = M4.multiply(M4.rotationY(object.transforms.rr.y), transforms);
        transforms = M4.multiply(M4.translation(object.posArray), transforms);

        this.drawLit(building.model, transforms, viewProjectionMatrix,
            { texture: object.texture });
    }

    renderAgents(
        viewProjectionMatrix: Mat4,
        deltaTime: number
    ): void {
        for (const object of agents) {
            this.prepareCart(object, viewProjectionMatrix);
        }

    }

    // Setup UI controls to transform the object
    setupUI() {
        const gui = new GUI();

        const animFolder = gui.addFolder('Animation:')

        animFolder.add( this.settings, 'updateDelay', 0, 2000)

        const lightFolder = gui.addFolder('Lighting:')
        lightFolder.add(this.settings.lighting, 'ambient', 0, 1).name('ambient light')
        lightFolder.add(this.settings.lighting, 'intensity', 0, 10).name('traffic light power')
        lightFolder.add(this.settings.lighting, 'innerAngle', 1, 60).name('cone: full light')
        lightFolder.add(this.settings.lighting, 'outerAngle', 2, 80).name('cone: edge')
    }
}

/*
 * Main function to initialize the WebGL context, create the scene, and set up the UI.
 */
async function main(): Promise<number> {
    const canvas = document.querySelector('canvas');
    if (!canvas) {
        throw new Error('No canvas element found in the document');
    }

    const gl = canvas.getContext('webgl2');
    if (!gl) {
        throw new Error('WebGL2 is not supported by this browser');
    }

    const scene = new APIConnectionScene(gl);

    document.getElementById('heatmapBtn')!.addEventListener('click', saveHeatmap);

    // Initialize the agents model
    await initAgentsModel();

    // Get the agents and obstacles
    await getAgents(scene, 'minecart');
    await getObstacles(scene, 'cube');
    await getRoads();
    await getTrafficLights();
    scene.buildRoads();
    scene.buildTrafficLights();
    scene.buildGround();
    
    // Crea la ciudad basada en los obstaculos y sus celdas
    scene.buildCity();

    scene.setupUI();
    scene.draw(0);

    return 0;
}

main()
