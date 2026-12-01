import heapq
from mesa.discrete_space import CellAgent, FixedAgent

# The four possible movements. The map is flipped in the model, so "Up" is y + 1.
# The three lists use the same index: 0 = Up, 1 = Down, 2 = Left, 3 = Right
MOVE_NAMES = ["Up", "Down", "Left", "Right"]
MOVE_X = [0, 0, -1, 1]
MOVE_Y = [1, -1, 0, 0]
OPPOSITE = {"Up": "Down", "Down": "Up", "Left": "Right", "Right": "Left"}


# Distance in blocks between two cells, used as the heuristic of A*
def manhattan(x1, y1, x2, y2):
    return abs(x1 - x2) + abs(y1 - y2)


# Returns the direction of a road or traffic light cell. None for the rest
def get_direction(cell):
    for agent in cell.agents:
        if isinstance(agent, Road) or isinstance(agent, Traffic_Light):
            return agent.direction
    return None


def has_obstacle(cell):
    for agent in cell.agents:
        if isinstance(agent, Obstacle):
            return True
    return False


# Rules that never change during the simulation, to go from a cell to the one
# next to it. A car can go forward or to the sides (to change lane or cross a
# street), but never against the arrow of the cell it is in or the one it enters.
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
    """
    Car that goes to its destination following a path found with A*.
    When it arrives it is removed from the simulation.
    """
    def __init__(self, model, cell, destination = None):
        """
        Creates a new car.
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
            destination: Destination agent where the car has to arrive
        """
        super().__init__(model)
        self.cell = cell
        self.destination = destination
        self.steps_taken = 0
        # Coordinates (x, y) that the car still has to visit
        self.path = []

    # A* from the current cell to the destination, with Manhattan distance.
    # It only uses the fixed rules (can_move). The traffic lights and the other
    # cars are checked later, when the car tries to move.
    # Returns True if it found a path, and saves it in self.path
    def plan(self):
        if self.destination is None:
            return False

        width = self.model.width
        height = self.model.height
        start_x, start_y = self.cell.coordinate
        goal_x, goal_y = self.destination.cell.coordinate

        cost = [[float("inf")] * height for i in range(width)]
        previous = [[None] * height for i in range(width)]
        visited = [[False] * height for i in range(width)]
        cost[start_x][start_y] = 0

        pq = []
        heapq.heappush(pq, (manhattan(start_x, start_y, goal_x, goal_y), (start_x, start_y)))

        while len(pq) > 0:
            f, position = heapq.heappop(pq)
            x = position[0]
            y = position[1]

            if visited[x][y]:
                continue
            visited[x][y] = True

            # Arrived: go back using the previous cells to build the path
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
                if not can_move(current_cell, MOVE_NAMES[d], target):
                    continue

                new_cost = cost[x][y] + 1
                if new_cost < cost[new_x][new_y]:
                    cost[new_x][new_y] = new_cost
                    previous[new_x][new_y] = (x, y)
                    heapq.heappush(pq, (new_cost + manhattan(new_x, new_y, goal_x, goal_y), (new_x, new_y)))

        self.path = []
        return False

    # Rules that change during the simulation: other cars and traffic lights.
    # A red light stops every car that enters its cell, from behind or from the
    # side (perpendicular street). The only exception is a car that is already
    # on a traffic light cell and just moves along the same stop line.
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

        # If something blocks the way the car waits and keeps its path
        if not self.can_enter(target):
            return

        self.cell = target
        self.path.pop(0)
        self.steps_taken += 1

        # The car arrived to its destination, so it disappears
        if len(self.path) == 0:
            self.remove()

    def step(self):
        self.move()


class Traffic_Light(FixedAgent):
    """
    Traffic light. Where the traffic lights are in the grid.
    """
    def __init__(self, model, cell, state = False, timeToChange = 10):
        """
        Creates a new Traffic light.
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
            state: Whether the traffic light is green or red
            timeToChange: After how many step should the traffic light change color
        """
        super().__init__(model)
        self.cell = cell
        self.state = state
        self.timeToChange = timeToChange
        # Direction of the traffic that it controls. It is not in the map file,
        # the model finds it using the streets around the light.
        self.direction = None

    def step(self):
        """
        To change the state (green or red) of the traffic light in case you consider the time to change of each traffic light.
        """
        if self.model.steps % self.timeToChange == 0:
            self.state = not self.state

class Destination(FixedAgent):
    """
    Destination agent. Where each car should go.
    """
    def __init__(self,model, cell):
        """
        Creates a new destination agent
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell
        # self.unique_id = unique_id
        self.steps_taken = 0
    def step(self):
        pass

class Obstacle(FixedAgent):
    """
    Obstacle agent. Just to add obstacles to the grid.
    """
    def __init__(self, model, cell):
        """
        Creates a new obstacle.

        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell
    def step(self):
        pass


class Road(FixedAgent):
    """
    Road agent. Determines where the cars can move, and in which direction.
    """
    def __init__(self, model, cell, direction= "Left"):
        """
        Creates a new road.
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell
        self.direction = direction
    def step(self):
        pass
