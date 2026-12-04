/*
 * Functions to connect to an external API to get the coordinates of agents
 *
 * Gilberto Echeverria
 * 2026-09-04
 */


'use strict';

import { randomColor } from '../libs/color.ts';
import { Object3DProgram } from './object3d_multi_shader';
import { Scene } from '../libs/scene_multi_shader.js';

// Define the agent server URI
const agent_server_uri = "http://localhost:8585/";

// Initialize arrays to store agents and obstacles
export const agents: Object3DProgram[] = [];
export const obstacles: Object3DProgram[] = [];

// Una celda de calle, con la direccion del trafico (null en los semaforos)
export interface RoadCell {
    x: number;
    z: number;
    direction: string | null;
    isTrafficLight: boolean;
}
export const roads: RoadCell[] = [];

// Estado de cada semaforo, por su celda ("x,z"): true es verde, false es rojo
export const trafficLightStates = new Map<string, boolean>();

// Define the data object to send to the server
const initData = {
    NAgents: 20,
    width: 28,
    height: 28
};


/* FUNCTIONS FOR THE INTERACTION WITH THE MESA SERVER */

/*
 * Initializes the agents model by sending a POST request to the agent server.
 */
export async function initAgentsModel() {
    try {
        // Send a POST request to the agent server to initialize the model
        let response = await fetch(agent_server_uri + "init", {
            method: 'POST',
            headers: { 'Content-Type':'application/json' },
            body: JSON.stringify(initData)
        });

        // Check if the response was successful
        if (response.ok) {
            // Parse the response as JSON and log the message
            let result = await response.json();
            console.log(result.message);
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/*
 * Retrieves the current positions of all agents from the agent server.
 */
export async function getAgents(
    scene: Scene,
    name: string,
) {
    try {
        // Send a GET request to the agent server to retrieve the agent positions
        let response = await fetch(agent_server_uri + "getAgents");

        // Check if the response was successful
        if (response.ok) {
            // Parse the response as JSON
            let result = await response.json();

            // Log the agent positions
            //console.log("getAgents positions: ", result.positions)

            for (const agent of result.positions) {
                const current_agent = agents.find((object3d) => object3d.id == agent.id);

                if (current_agent == undefined) {
                    // New agent (at the start or spawned later): create its object
                    const newAgent = scene.duplicateObject(name + agent.id, name, randomColor());
                    newAgent.id = agent.id;
                    newAgent.setPosition(agent.x, agent.y, agent.z);
                    // Store the initial position
                    newAgent['oldPosArray'] = newAgent.posArray;
                    agents.push(newAgent);
                } else {
                    // Existing agent: update its position
                    current_agent.oldPosArray = current_agent.posArray;
                    current_agent.setPosition(agent.x, agent.y, agent.z);
                }
            }

            // Remove the agents that the server no longer sends,
            // they arrived to their destination. Goes backwards so that
            // removing one does not change the position of the next ones.
            for (let i = agents.length - 1; i >= 0; i--) {
                const stillExists = result.positions.some((p: any) => p.id == agents[i].id);
                if (!stillExists) {
                    agents.splice(i, 1);
                }
            }
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/*
 * Retrieves the current positions of all obstacles from the agent server.
 */
export async function getObstacles(
    scene: Scene,
    name: string,
) {
    try {
        // Send a GET request to the agent server to retrieve the obstacle positions
        let response = await fetch(agent_server_uri + "getObstacles");

        // Check if the response was successful
        if (response.ok) {
            // Parse the response as JSON
            let result = await response.json();

            // Create new obstacles and add them to the obstacles array
            for (const obstacle of result.positions) {
                const newObstacle = scene.duplicateObject(name + obstacle.id, name, randomColor());
                newObstacle.id = obstacle.id;
                newObstacle.setPosition(obstacle.x, obstacle.y, obstacle.z);
                obstacles.push(newObstacle);
            }
            // Log the obstacles array
            //console.log("Obstacles:", obstacles);
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/*
 * Obtiene del servidor las celdas que son calle (o semaforo).
 * Solo se guardan, la escena decide como dibujarlas.
 */
export async function getRoads() {
    try {
        let response = await fetch(agent_server_uri + "getRoads");

        if (response.ok) {
            let result = await response.json();

            roads.length = 0;
            for (const road of result.positions) {
                roads.push({
                    x: road.x,
                    z: road.z,
                    direction: road.direction,
                    isTrafficLight: road.isTrafficLight,
                });
            }
        }

    } catch (error) {
        console.log(error);
    }
}

/*
 * Obtiene del servidor el estado (verde o rojo) de cada semaforo.
 */
export async function getTrafficLights() {
    try {
        let response = await fetch(agent_server_uri + "getTrafficLights");

        if (response.ok) {
            let result = await response.json();

            for (const light of result.positions) {
                trafficLightStates.set(`${light.x},${light.z}`, light.state);
            }
        }

    } catch (error) {
        console.log(error);
    }
}

/*
 * Updates the agent positions by sending a request to the agent server.
 */
export async function update(
    scene: Scene,
    name: string,
) {
    try {
        // Send a request to the agent server to update the agent positions
        let response = await fetch(agent_server_uri + "update");

        // Check if the response was successful
        if (response.ok) {
            // Retrieve the updated agent positions
            await getAgents(scene, name);
            // Los semaforos tambien cambian en cada paso
            await getTrafficLights();
            await showStats();
            // Manda el intento sin esperar la respuesta
            fetch(agent_server_uri + "api/send_attempt").catch(console.log);
            // Log a message indicating that the agents have been updated
            //console.log("Updated agents");
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}


// Pide al backend guardar el heatmap
export async function saveHeatmap() {
    await fetch(agent_server_uri + "api/heatmap");
}


// Muestra los contadores del intento
async function showStats() {
    const response = await fetch(agent_server_uri + "api/attempt_data");
    const d = await response.json();
    document.getElementById("stats")!.textContent =
        `Carros: ${d.current_cars} | Llegaron: ${d.total_arrived} | Generados: ${d.total_spawned}`;
}
