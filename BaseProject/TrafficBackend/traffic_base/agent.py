import heapq
from mesa.discrete_space import CellAgent, FixedAgent

MOVE_NAMES = ["Up", "Down", "Left", "Right"]
MOVE_X = [0, 0, -1, 1]
MOVE_Y = [1, -1, 0, 0]
OPPOSITE = {"Up": "Down", "Down": "Up", "Left": "Right", "Right": "Left"}

CAR_PENALTY = 5
REPLAN_EVERY = 3

#Uso de IA para traducir el codigo de A* en c++ hecho en clase de victor
#Heuristica de A* es la distancia Manhattan
def manhattan(x1, y1, x2, y2):
    return abs(x1 - x2) + abs(y1 - y2)


#Funcion que regresa la direccion de la celda
def get_direction(cell):
    for agent in cell.agents:
        if isinstance(agent, Road) or isinstance(agent, Traffic_Light):
            return agent.direction
    return None

#Funcion que regresa si la celda tiene un obstaculo
def has_obstacle(cell):
    for agent in cell.agents:
        if isinstance(agent, Obstacle):
            return True
    return False


def has_destination(cell):
    for agent in cell.agents:
        if isinstance(agent, Destination):
            return True
    return False


def has_car(cell):
    for agent in cell.agents:
        if isinstance(agent, Car):
            return True
    return False

#Funcion que checa si el coche puede moverse a la celda target
def can_move(cell, move_name, target):
    if has_obstacle(target):
        return False

    direction_here = get_direction(cell)
    if direction_here is not None and OPPOSITE[direction_here] == move_name:
        return False

    direction_target = get_direction(target)
    if direction_target is not None and OPPOSITE[direction_target] == move_name:
        return False

    return True


class Car(CellAgent):
    def __init__(self, model, cell, destination = None):
        super().__init__(model)
        self.cell = cell
        self.destination = destination
        self.steps_taken = 0
        self.steps_since_plan = 0
        self.path = []
    #Funcion que planea el camino del coche usando A* y la heuristica de distancia Manhattan
    def plan(self):
        if self.destination is None:
            return False

        width = self.model.width
        height = self.model.height
        start_x, start_y = self.cell.coordinate
        goal_x, goal_y = self.destination.cell.coordinate
        #inicializa la matriz de costos, la matriz de anteriores y la matriz de visitados
        cost = [[float("inf")] * height for i in range(width)]
        previous = [[None] * height for i in range(width)]
        visited = [[False] * height for i in range(width)]
        cost[start_x][start_y] = 0

        pq = []
        heapq.heappush(pq, (manhattan(start_x, start_y, goal_x, goal_y), (start_x, start_y)))
        #mientras haya elementos en la cola de prioridad, se saca el elemento con menor costo y se revisa si es el objetivo, si no lo es, se revisan las celdas adyacentes y se actualizan los costos y los anteriores
        while len(pq) > 0:
            f, position = heapq.heappop(pq)
            x = position[0]
            y = position[1]

            if visited[x][y]:
                continue
            visited[x][y] = True

            if x == goal_x and y == goal_y:
                path = []
                while x != start_x or y != start_y:
                    path.append((x, y))
                    x, y = previous[x][y]
                path.reverse()
                self.path = path
                return True

            current_cell = self.model.grid[(x, y)]

            for d in range(4):
                new_x = x + MOVE_X[d]
                new_y = y + MOVE_Y[d]

                if new_x < 0 or new_x >= width or new_y < 0 or new_y >= height:
                    continue
                if visited[new_x][new_y]:
                    continue

                target = self.model.grid[(new_x, new_y)]
                # Una casilla Destination es un edificio: solo se entra si es la meta
                if has_destination(target) and (new_x, new_y) != (goal_x, goal_y):
                    continue
                if not can_move(current_cell, MOVE_NAMES[d], target):
                    continue

                step_cost = 1
                if has_car(target):
                    step_cost += CAR_PENALTY

                new_cost = cost[x][y] + step_cost
                if new_cost < cost[new_x][new_y]:
                    cost[new_x][new_y] = new_cost
                    previous[new_x][new_y] = (x, y)
                    heapq.heappush(pq, (new_cost + manhattan(new_x, new_y, goal_x, goal_y), (new_x, new_y)))

        return False
    #funcion que checa si el coche puede entrar a la celda target
    def can_enter(self, target):
        on_light = False
        for agent in self.cell.agents:
            if isinstance(agent, Traffic_Light):
                on_light = True

        for agent in target.agents:
            if isinstance(agent, Car):
                return False
            if isinstance(agent, Traffic_Light) and not agent.state and not on_light:
                return False

        return True

    def move(self):
        if len(self.path) == 0:
            return

        target = self.model.grid[self.path[0]]

        if not self.can_enter(target):
            return

        self.cell = target
        self.path.pop(0)
        self.steps_taken += 1

        if len(self.path) == 0:
            self.model.total_arrived += 1
            self.remove()

    def step(self):
        if len(self.path) == 0:
            self.model.assign_destination(self)
            if len(self.path) == 0:
                self.remove()
                return
        #aqui se checa si el coche debe replanear su camino cada REPLAN_EVERY pasos
        self.steps_since_plan += 1
        if self.steps_since_plan >= REPLAN_EVERY:
            self.plan()
            self.steps_since_plan = 0

        self.move()


class Traffic_Light(FixedAgent):
    def __init__(self, model, cell, state = False, timeToChange = 10):
        super().__init__(model)
        self.cell = cell
        self.state = state
        self.timeToChange = timeToChange
        self.direction = None

    def step(self):
        if self.model.steps % self.timeToChange == 0:
            self.state = not self.state


class Destination(FixedAgent):
    def __init__(self, model, cell):
        super().__init__(model)
        self.cell = cell
        self.steps_taken = 0

    def step(self):
        pass


class Obstacle(FixedAgent):
    def __init__(self, model, cell):
        super().__init__(model)
        self.cell = cell

    def step(self):
        pass


class Road(FixedAgent):
    def __init__(self, model, cell, direction = "Left"):
        super().__init__(model)
        self.cell = cell
        self.direction = direction

    def step(self):
        pass