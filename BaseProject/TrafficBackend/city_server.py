# TC2008B. Sistemas Multiagentes y Gráficas Computacionales
# Python flask server to interact with webGL.
# Octavio Navarro. 2024

import os
import json
import requests
from flask import Flask, request, jsonify
from flask_cors import CORS, cross_origin
from traffic_base.agent import *
from traffic_base.model import CityModel

# Size of the board:
number_agents = 10
width = 28
height = 28
cityModel = None
currentStep = 0

# This application will be used to interact with WebGL
app = Flask("Traffic example")
cors = CORS(app, origins=["http://localhost"])


# This route will be used to send the parameters of the simulation to the server.
# The servers expects a POST request with the parameters in a.json.
@app.route("/init", methods=["GET", "POST"])
@cross_origin()
def initModel():
    global currentStep, cityModel, number_agents, width, height

    if request.method == "POST":
        try:
            number_agents = int(request.json.get("NAgents"))
            width = int(request.json.get("width"))
            height = int(request.json.get("height"))
            currentStep = 0

        except Exception as e:
            print(e)
            return jsonify({"message": "Error initializing the model"}), 500

    print(f"Model parameters:{number_agents, width, height}")

    # Create the model using the parameters sent by the application
    cityModel = CityModel(N=number_agents, seed=42)
    

    # Return a message to saying that the model was created successfully
    return jsonify(
        {"message": f"Parameters recieved, model initiated.\nSize: {width}x{height}"}
    )


# This route will be used to get the positions of the agents
@app.route("/getAgents", methods=["GET"])
@cross_origin()
def getAgents():
    global cityModel

    if request.method == "GET":
        # Get the positions of the agents and return them to WebGL in JSON.json.t.
        # Note that the positions are sent as a list of dictionaries, where each dictionary has the id and position of an agent.
        # The y coordinate is set to 1, since the agents are in a 3D world. The z coordinate corresponds to the row (y coordinate) of the grid in mesa.
        try:
            agentCells = cityModel.grid.all_cells.select(
                lambda cell: any(isinstance(obj, Car) for obj in cell.agents)
            ).cells
            # print(f"CELLS: {agentCells}")

            agents = [
                (cell.coordinate, agent)
                for cell in agentCells
                for agent in cell.agents
                if isinstance(agent, Car)
            ]
            # print(f"AGENTS: {agents}")

            agentPositions = [
                {"id": str(a.unique_id), "x": coordinate[0], "y": 1, "z": coordinate[1]}
                for (coordinate, a) in agents
            ]
            # print(f"AGENT POSITIONS: {agentPositions}")

            return jsonify({"positions": agentPositions})
        except Exception as e:
            print(e)
            return jsonify({"message": "Error with the agent positions"}), 500


# This route will be used to get the positions of the obstacles
@app.route("/getObstacles", methods=["GET"])
@cross_origin()
def getObstacles():
    global cityModel

    if request.method == "GET":
        try:
            # Get the positions of the obstacles and return them to WebGL in JSON.json.t.
            # Same as before, the positions are sent as a list of dictionaries, where each dictionary has the id and position of an obstacle.

            obstacleCells = cityModel.grid.all_cells.select(
                lambda cell: any(isinstance(obj, Obstacle) for obj in cell.agents)
            )
            # print(f"CELLS: {agentCells}")

            agents = [
                (cell.coordinate, agent)
                for cell in obstacleCells
                for agent in cell.agents
                if isinstance(agent, Obstacle)
            ]
            # print(f"AGENTS: {agents}")

            obstaclePositions = [
                {"id": str(a.unique_id), "x": coordinate[0], "y": 1, "z": coordinate[1]}
                for (coordinate, a) in agents
            ]
            # print(f"OBSTACLE POSITIONS: {obstaclePositions}")

            return jsonify({"positions": obstaclePositions})
        except Exception as e:
            print(e)
            return jsonify({"message": "Error with obstacle positions"}), 500


# Esta ruta sirve para obtener las calles de la ciudad y poder dibujarlas.
# Cada elemento tiene la celda (x, z) y la direccion de la calle en ella
# ("Up", "Down", "Left" o "Right"). Los semaforos no tienen direccion
# (None), y el frontend decide hacia donde los gira.
@app.route("/getRoads", methods=["GET"])
@cross_origin()
def getRoads():
    global cityModel

    if request.method == "GET":
        try:
            roads = [
                {
                    "x": a.cell.coordinate[0],
                    "y": 1,
                    "z": a.cell.coordinate[1],
                    "direction": a.direction,
                    "isTrafficLight": isinstance(a, Traffic_Light),
                }
                for a in cityModel.agents
                if isinstance(a, (Road, Traffic_Light))
            ]
            return jsonify({"positions": roads})
        except Exception as e:
            print(e)
            return jsonify({"message": "Error with the road positions"}), 500


# Esta ruta sirve para obtener el estado de los semaforos.
# state es True cuando el semaforo esta en verde (los carros pasan) y False
# cuando esta en rojo (los carros se detienen). La celda (x, z) identifica a cada semaforo.
@app.route("/getTrafficLights", methods=["GET"])
@cross_origin()
def getTrafficLights():
    global cityModel

    if request.method == "GET":
        try:
            lights = [
                {
                    "id": str(a.unique_id),
                    "x": a.cell.coordinate[0],
                    "y": 1,
                    "z": a.cell.coordinate[1],
                    "state": bool(a.state),
                }
                for a in cityModel.agents
                if isinstance(a, Traffic_Light)
            ]
            return jsonify({"positions": lights})
        except Exception as e:
            print(e)
            return jsonify({"message": "Error with the traffic lights"}), 500


# Manda el intento a validate_attempt
@app.route("/api/send_attempt", methods=["GET"])
@cross_origin()
def sendAttempt():
    if cityModel is None:
        return jsonify({"message": "Model not initialized"}), 400

    url = "http://10.49.12.56:5000/api/"
    endpoint = "attempt"

    data = cityModel.get_attempt_data()

    headers = {
        "Content-Type": "application/json"
    }

    try:
        response = requests.post(url + endpoint, data=json.dumps(data), headers=headers, timeout=5)
    except Exception as e:
        print(e)
        return jsonify({"message": "Could not reach validate_attempt"}), 502

    print("Request " + "successful" if response.status_code == 200 else "failed", "Status code:", response.status_code)
    print("Response:", response.json())
    return jsonify({"status": response.status_code, "response": response.json()})


# Datos del intento actual
@app.route("/api/attempt_data", methods=["GET"])
@cross_origin()
def attemptData():
    if cityModel is None:
        return jsonify({"message": "Model not initialized"}), 400
    return jsonify(cityModel.get_attempt_data())


# Heatmap en csv y png
@app.route("/api/heatmap", methods=["GET"])
@cross_origin()
def heatmap():
    if cityModel is None:
        return jsonify({"message": "Model not initialized"}), 400
    cityModel.save_heatmap_csv("heatmap.csv")
    cityModel.save_heatmap_png("heatmap.png")
    return jsonify({"message": "Heatmap saved"})


# This route will be used to update the model
@app.route("/update", methods=["GET"])
@cross_origin()
def updateModel():
    global currentStep, cityModel
    if request.method == "GET":
        try:
            # Update the model and return a message to WebGL saying that the model was updated successfully
            cityModel.step()
            currentStep += 1
            return jsonify(
                {
                    "message": f"Model updated to step {currentStep}.",
                    "currentStep": currentStep,
                }
            )
        except Exception as e:
            print(e)
            return jsonify({"message": "Error during step."}), 500


if __name__ == "__main__":
    # Run the flask server in port 8585
    host = os.environ.get("FLASK_HOST", "localhost")
    port = int(os.environ.get("FLASK_PORT", "8585"))
    debug = os.environ.get("FLASK_DEBUG", "true").lower() in ("1", "true", "yes")
    app.run(host=host, port=port, debug=debug)
