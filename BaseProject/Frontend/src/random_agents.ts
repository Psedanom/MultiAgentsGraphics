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
         update, getAgents, getObstacles } from '../libs/api_connection.js';

// Define the shader code, using GLSL 3.00
import vsColorGLSL from '../assets/shaders/vs_color.glsl?raw';
import fsColorGLSL from '../assets/shaders/fs_color.glsl?raw';
// Shaders for the buildings: they only read the baked texture
import vsTextureGLSL from '../assets/shaders/vs_color_texture.glsl?raw';
import fsBakedGLSL from '../assets/shaders/fs_baked.glsl?raw';

// Low poly Minecraft towers. Each one is an OBJ plus its own baked PNG.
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

// Biggest block of obstacle cells that will hold a single tower
const MAX_TOWER_CELLS = 4;
// Y coordinate of the ground: the bottom face of the obstacle cubes
const GROUND_Y = 0.5;

// A tower placed in the city, with the name of the model it uses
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
    };

    // Duration of the animation in milliseconds
    camera: Camera3D;
    object: Object3DProgram;
    elapsed: number = 0;
    // Towers drawn in place of the obstacle cubes
    buildings: Building[] = [];
    // Size (x, y, z) of each tower model, to fit it to its lot
    modelSize = new Map<string, [number, number, number]>();

    constructor(gl: WebGL2RenderingContext) {
        super(gl, {
            color: {vs: vsColorGLSL, fs: fsColorGLSL},
            tower: {vs: vsTextureGLSL, fs: fsBakedGLSL},
        });

        // Configure the camera for this scene
        this.camera = new Camera3D(
            0,              // ID
            45,             // Distance to target
            0.6,             // Azimut
            0.7,             // Elevation
            [0, 0, 10],
            [14, 0, 14]);
        // Look at the center of the 28x28 city from above
        this.camera.panOffset = [0, 0, 0];
        // Make the camera respond to keyboard events
        this.camera.setupControls();

        // Create a base cube object to be replicated in the scene
        this.object = this.addObject('cube', 'color', cubeFaceColors(0.5), randomColor());

        this.loadTowers();
    }

    // Load every tower model and its baked texture. They are loaded once,
    // and every building in the city shares the same geometry.
    loadTowers(): void {
        const { gl } = this;
        for (const tower of TOWERS) {
            const arrays = new ObjLoader().loadObj(tower.obj);
            const object = this.addObject(tower.name, 'tower', arrays as unknown as twgl.Arrays, [1, 1, 1, 1]);
            object.texture = twgl.createTexture(gl, {
                min: gl.NEAREST,
                mag: gl.NEAREST,
                flipY: true,
                src: tower.png,
            });

            // Bounding box of the model (x and z are centered, y starts at 0)
            const pos = arrays.a_position.data;
            const max = [-Infinity, -Infinity, -Infinity];
            const min = [Infinity, Infinity, Infinity];
            for (let i = 0; i < pos.length; i++) {
                max[i % 3] = Math.max(max[i % 3], pos[i]);
                min[i % 3] = Math.min(min[i % 3], pos[i]);
            }
            this.modelSize.set(tower.name,
                [max[0] - min[0], max[1] - min[1], max[2] - min[2]]);
        }
    }

    // Replace the obstacle cells (one cube each) with towers. Neighbouring
    // cells are grouped into rectangular lots of at most MAX_TOWER_CELLS per
    // side, and one tower is fitted into each lot.
    buildCity(): void {
        this.buildings = [];
        const cells = new Map<string, boolean>();   // key -> already used
        for (const o of obstacles) {
            cells.set(`${o.transforms.t.x},${o.transforms.t.z}`, false);
        }
        const free = (x: number, z: number) => cells.get(`${x},${z}`) === false;

        // Visit the cells in a fixed order, so the city looks the same every time
        const sorted = [...obstacles].sort((a, b) =>
            a.transforms.t.z - b.transforms.t.z || a.transforms.t.x - b.transforms.t.x);

        for (const o of sorted) {
            const x0 = o.transforms.t.x;
            const z0 = o.transforms.t.z;
            if (!free(x0, z0)) continue;

            // Grow the lot to the right, then downwards while the whole row is free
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

    // Put a tower in the lot centered at (cx, cz), with size w x d cells
    placeTower(cx: number, cz: number, w: number, d: number): void {
        // Choose a model from the position, so it is always the same one
        const index = Math.abs(Math.round(cx * 7 + cz * 13)) % TOWERS.length;
        const model = TOWERS[index].name;
        const [sx, , sz] = this.modelSize.get(model)!;

        // Turn the tower a quarter, if that makes its long side match the lot
        const turn = sx !== sz && w !== d && (sx > sz) !== (w > d);
        const [fx, fz] = turn ? [sz, sx] : [sx, sz];

        // Same scale in all axes, so that the blocks are not stretched
        const scale = Math.min(w / fx, d / fz) * 0.95;

        const object = this.duplicateObject(`building${this.buildings.length}`, model);
        object.setPosition(cx, GROUND_Y, cz);
        object.transforms.s = { x: scale, y: scale, z: scale };
        object.transforms.rr.y = turn ? Math.PI / 2 : 0;
        this.buildings.push({ model, object });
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
        }
        // Set the global uniforms for all the programs used
        for (const [_name, program] of this.programs) {
            gl.useProgram(program.program);
            twgl.setUniforms(program, globalUniforms);
        }

        // Check for camera keys and update the camera position
        this.camera.checkKeys();
        const viewProjectionMatrix = this.camera.setupViewProjection(gl);

        this.renderObstacles(viewProjectionMatrix, deltaTime);
        this.renderAgents(viewProjectionMatrix, deltaTime);

        // Update the scene after the elapsed duration
        if (this.elapsed >= this.settings.updateDelay) {
            this.elapsed = 0;
            await update(this, 'cube');
        } else {
            this.elapsed += deltaTime;
        }

        return 0;
    }

    renderObstacles(
        viewProjectionMatrix: Mat4,
        _deltaTime: number
    ): void {
        for (const building of this.buildings) {
            this.prepareBuilding(building, viewProjectionMatrix);
        }
    }

    // Draw one tower using the texture of its model
    prepareBuilding(building: Building, viewProjectionMatrix: Mat4): void {
        const object = building.object;
        let transforms: Mat4 = M4.identity();
        transforms = M4.multiply(M4.scale(object.scaArray), transforms);
        transforms = M4.multiply(M4.rotationY(object.transforms.rr.y), transforms);
        transforms = M4.multiply(M4.translation(object.posArray), transforms);

        this.drawObject(building.model, {
            u_worldViewProjection: M4.multiply(viewProjectionMatrix, transforms),
            u_texture: object.texture,
        });
    }

    renderAgents(
        viewProjectionMatrix: Mat4,
        deltaTime: number
    ): void {
        for (const object of agents) {
                this.prepareObject(object, viewProjectionMatrix);
        }

    }

    // Setup UI controls to transform the object
    setupUI() {
        const gui = new GUI();

        const animFolder = gui.addFolder('Animation:')

        animFolder.add( this.settings, 'updateDelay', 0, 2000)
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

    // Initialize the agents model
    await initAgentsModel();

    // Get the agents and obstacles
    await getAgents(scene, 'cube');
    await getObstacles(scene, 'cube');
    // Turn the obstacle cells into towers
    scene.buildCity();

    scene.setupUI();
    scene.draw(0);

    return 0;
}

main()
