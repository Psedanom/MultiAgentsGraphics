import csv
import numpy
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mesa import Model
from mesa.discrete_space import OrthogonalMooreGrid
from .agent import *
import json

#Uso de IA para mejorar el spawn de coches el prompt esta en el pdf
class CityModel(Model):
    """
    Creates a model based on a city map.

    Args:
        N: Number of agents in the simulation
        seed: Random seed for the model
    """

    def __init__(self, N=1, seed=42):

        super().__init__(seed=seed)

        # Load the map dictionary. The dictionary maps the characters in the map file to the corresponding agent.
        dataDictionary = json.load(open("city_files/mapDictionary.json"))

        self.num_agents = N
        self.traffic_lights = []
        self.destinations = []
        self.road_cells = []

        # Datos del intento
        self.year = 2026
        self.classroom = 322
        self.team_name = "Ciudad Gotica 2"
        self.total_spawned = 0
        self.total_arrived = 0

        # Load the map file. The map file is a text file where each character represents an agent.
        with open("city_files/2025_base.txt") as baseFile:
            lines = baseFile.readlines()
            self.width = len(lines[0].strip())
            self.height = len(lines)

            self.grid = OrthogonalMooreGrid(
                [self.width, self.height], capacity=100, torus=False
            )

            # Goes through each character in the map file and creates the corresponding agent.
            for r, row in enumerate(lines):
                for c, col in enumerate(row.strip()):

                    cell = self.grid[(c, self.height - r - 1)]

                    if col in ["v", "^", ">", "<"]:
                        agent = Road(self, cell, dataDictionary[col])
                        self.road_cells.append((c, self.height - r - 1))

                    elif col in ["S", "s"]:
                        agent = Traffic_Light(
                            self,
                            cell,
                            False if col == "S" else True,
                            int(dataDictionary[col]),
                        )
                        self.traffic_lights.append(agent)

                    elif col == "#":
                        agent = Obstacle(self, cell)

                    elif col == "D":
                        agent = Destination(self, cell)
                        self.destinations.append(agent)

        # Pasos de carros por celda
        self.heatmap = numpy.zeros((self.width, self.height), dtype=int)

        self.spawn_points = self.find_corner_spawns()

        # The first cars start at the beginning of the simulation
        self.spawn_cars()

        self.running = True
    #Funcion que encuentra los puntos de spawn de los coches en las esquinas del mapa, buscando la celda de carretera más cercana a cada esquina.
    def find_corner_spawns(self):
        corners = [
            (0, 0),
            (self.width - 1, 0),
            (0, self.height - 1),
            (self.width - 1, self.height - 1),
        ]
        # Encontrar la celda de carretera más cercana a cada esquina para cuando se spawneen los coches, se spawneen en la celda de carretera más cercana a cada esquina.
        #Funcion hecha por IA, el prompt esta en el pdf, la IA me dio la idea de usar min y una funcion lambda para encontrar la celda de carretera más cercana a cada esquina.
        spawns = []
        for cx, cy in corners:
            nearest = min(
                self.road_cells,
                key=lambda p: abs(p[0] - cx) + abs(p[1] - cy),
            )
            spawns.append(nearest)
        return spawns
    
    def spawn_cars(self):
        for pos in self.spawn_points:
            cell = self.grid[pos]
            if any(isinstance(a, Car) for a in cell.agents):
                continue
            car = Car(self, cell)
            self.total_spawned += 1
            self.assign_destination(car)

    # Gives the car a random destination. If A* cannot find a path to it, it
    # tries with another one.
    def assign_destination(self, car):
        options = list(self.destinations)
        self.random.shuffle(options)

        for destination in options:
            car.destination = destination
            if car.plan():
                return

        print(f"Car {car.unique_id} has no destination that it can reach")

    def current_cars(self):
        return sum(1 for a in self.agents if isinstance(a, Car))

    # Datos para validate_attempt
    def get_attempt_data(self):
        return {
            "year": self.year,
            "classroom": self.classroom,
            "name": self.team_name,
            "current_cars": self.current_cars(),
            "total_arrived": self.total_arrived,
            "total_spawned": self.total_spawned,
        }

    # Heatmap a csv
    def save_heatmap_csv(self, path="heatmap.csv"):
        with open(path, "w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["index", "x", "y", "count"])
            for x in range(self.width):
                for y in range(self.height):
                    index = int(numpy.ravel_multi_index([x, y], self.heatmap.shape))
                    writer.writerow([index, x, y, int(self.heatmap[x, y])])
        return path

    # Heatmap a png
    def save_heatmap_png(self, path="heatmap.png"):
        plt.figure()
        plt.imshow(self.heatmap.T, cmap="viridis", interpolation="nearest", origin="lower")
        plt.colorbar(label="Pasos de carros")
        plt.title("Heatmap de la ciudad")
        plt.xlabel("x")
        plt.ylabel("y")
        plt.savefig(path)
        plt.close()
        return path

    def step(self):
        """Advance the model by one step."""
        self.agents.shuffle_do("step")

        for a in self.agents:
            if isinstance(a, Car):
                x, y = a.cell.coordinate
                self.heatmap[x, y] += 1

        # Every 10 steps 4 new cars appear
        if self.steps > 0 and self.steps % 10 == 0:
            self.spawn_cars()