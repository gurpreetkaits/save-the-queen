// Procedural dungeon generator
// Returns a 2D grid: 0=wall, 1=floor, 2=door, 3=key, 4=queen, 5=spawn, 6=enemy_spawn

const TILE = {
    WALL: 0,
    FLOOR: 1,
    DOOR: 2,
    KEY: 3,
    QUEEN: 4,
    SPAWN: 5,
    ENEMY: 6,
    CHEST: 7,
    TORCH: 8,
};

export { TILE };

export function generateDungeon(floor) {
    const W = 40 + floor * 5;
    const H = 40 + floor * 5;
    const grid = Array.from({ length: H }, () => Array(W).fill(TILE.WALL));

    const rooms = [];
    const roomCount = 6 + floor * 2;
    const minRoom = 4;
    const maxRoom = 8 + floor;

    // Place rooms
    for (let attempt = 0; attempt < 300 && rooms.length < roomCount; attempt++) {
        const rw = minRoom + Math.floor(Math.random() * (maxRoom - minRoom));
        const rh = minRoom + Math.floor(Math.random() * (maxRoom - minRoom));
        const rx = 2 + Math.floor(Math.random() * (W - rw - 4));
        const ry = 2 + Math.floor(Math.random() * (H - rh - 4));

        // Check overlap
        let overlap = false;
        for (const r of rooms) {
            if (rx < r.x + r.w + 2 && rx + rw + 2 > r.x &&
                ry < r.y + r.h + 2 && ry + rh + 2 > r.y) {
                overlap = true;
                break;
            }
        }
        if (overlap) continue;

        rooms.push({ x: rx, y: ry, w: rw, h: rh, cx: Math.floor(rx + rw / 2), cy: Math.floor(ry + rh / 2) });

        // Carve room
        for (let y = ry; y < ry + rh; y++) {
            for (let x = rx; x < rx + rw; x++) {
                grid[y][x] = TILE.FLOOR;
            }
        }

        // Torches in corners of bigger rooms
        if (rw >= 6 && rh >= 6) {
            grid[ry][rx] = TILE.TORCH;
            grid[ry][rx + rw - 1] = TILE.TORCH;
            grid[ry + rh - 1][rx] = TILE.TORCH;
            grid[ry + rh - 1][rx + rw - 1] = TILE.TORCH;
        }
    }

    // Connect rooms with corridors
    for (let i = 1; i < rooms.length; i++) {
        const a = rooms[i - 1];
        const b = rooms[i];
        carveCorridor(grid, a.cx, a.cy, b.cx, b.cy);
    }
    // Extra corridors for connectivity
    for (let i = 0; i < rooms.length - 2; i += 2) {
        const a = rooms[i];
        const b = rooms[i + 2] || rooms[0];
        carveCorridor(grid, a.cx, a.cy, b.cx, b.cy);
    }

    // Place spawn in first room
    const spawnRoom = rooms[0];
    grid[spawnRoom.cy][spawnRoom.cx] = TILE.SPAWN;

    // Place queen in last room
    const queenRoom = rooms[rooms.length - 1];
    grid[queenRoom.cy][queenRoom.cx] = TILE.QUEEN;

    // Place door near queen room entrance
    // Find a corridor tile adjacent to queen room
    const doorPlaced = placeDoor(grid, queenRoom);

    // Place key in a mid room
    const keyRoom = rooms[Math.floor(rooms.length / 2)];
    grid[keyRoom.cy][keyRoom.cx] = TILE.KEY;

    // Place enemies in rooms (not spawn room, not queen room)
    const enemyCount = 3 + floor * 3;
    let placed = 0;
    for (let i = 1; i < rooms.length - 1 && placed < enemyCount; i++) {
        const r = rooms[i];
        const numInRoom = 1 + Math.floor(Math.random() * (1 + floor));
        for (let j = 0; j < numInRoom && placed < enemyCount; j++) {
            const ex = r.x + 1 + Math.floor(Math.random() * (r.w - 2));
            const ey = r.y + 1 + Math.floor(Math.random() * (r.h - 2));
            if (grid[ey][ex] === TILE.FLOOR) {
                grid[ey][ex] = TILE.ENEMY;
                placed++;
            }
        }
    }

    return { grid, W, H, rooms, spawnRoom, queenRoom };
}

function carveCorridor(grid, x1, y1, x2, y2) {
    let x = x1, y = y1;
    // Go horizontal first, then vertical (L-shaped)
    while (x !== x2) {
        if (y >= 0 && y < grid.length && x >= 0 && x < grid[0].length) {
            if (grid[y][x] === TILE.WALL) grid[y][x] = TILE.FLOOR;
        }
        x += x < x2 ? 1 : -1;
    }
    while (y !== y2) {
        if (y >= 0 && y < grid.length && x >= 0 && x < grid[0].length) {
            if (grid[y][x] === TILE.WALL) grid[y][x] = TILE.FLOOR;
        }
        y += y < y2 ? 1 : -1;
    }
}

function placeDoor(grid, room) {
    // Place door on one edge of the queen room
    const { x, y, w, h } = room;
    // Check each edge for a corridor connection
    const edges = [];

    // Top edge
    for (let dx = 0; dx < w; dx++) {
        if (y - 1 >= 0 && grid[y - 1][x + dx] === TILE.FLOOR) {
            edges.push({ dx: x + dx, dy: y });
        }
    }
    // Bottom edge
    for (let dx = 0; dx < w; dx++) {
        if (y + h < grid.length && grid[y + h][x + dx] === TILE.FLOOR) {
            edges.push({ dx: x + dx, dy: y + h - 1 });
        }
    }
    // Left edge
    for (let dy = 0; dy < h; dy++) {
        if (x - 1 >= 0 && grid[y + dy][x - 1] === TILE.FLOOR) {
            edges.push({ dx: x, dy: y + dy });
        }
    }
    // Right edge
    for (let dy = 0; dy < h; dy++) {
        if (x + w < grid[0].length && grid[y + dy][x + w] === TILE.FLOOR) {
            edges.push({ dx: x + w - 1, dy: y + dy });
        }
    }

    if (edges.length > 0) {
        const e = edges[0];
        grid[e.dy][e.dx] = TILE.DOOR;
        return true;
    }
    return false;
}
