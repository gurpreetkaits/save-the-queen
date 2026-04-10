import * as THREE from 'three';
import { generateDungeon, TILE } from './dungeon.js';
import {
    createPlayer, createSkeleton, createOrc, createDarkKnight,
    createQueen, createKey, createDoor, createTorch,
    animateEnemy, animateTorch, animatePlayer,
    preloadCharacters,
} from './entities.js';

// Start loading models immediately
const modelsPromise = preloadCharacters();

// ─── RENDERER ───────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.LinearToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6ab4e8);
scene.fog = new THREE.Fog(0x9ed3f0, 18, 45);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 50);

// ─── GAME STATE ─────────────────────────────────────────
const game = {
    phase: 'title',
    floor: 1,
    maxFloors: 3,
    hp: 5,
    maxHp: 5,
    kills: 0,
    hasKey: false,
    playerX: 0,
    playerZ: 0,
    playerAngle: 0,
    speed: 5,
    dashCooldown: 0,
    dashTimer: 0,
    isDashing: false,
    attackCooldown: 0,
    attackRange: 1.8,
    attackDamage: 1,
    invincible: 0,
    dungeon: null,
    enemies: [],
    torches: [],
    pickups: [],
    doors: [],
    queenMesh: null,
    playerMesh: null,
    wallMeshes: [],
    floorMeshes: [],
    nearInteract: null,
};

const isMobile = 'ontouchstart' in window;
const touchMove = { x: 0, z: 0 };
const keys = {};
const mouse = { x: 0, y: 0 };
const raycaster = new THREE.Raycaster();
const mouseNDC = new THREE.Vector2();

// ─── INPUT ──────────────────────────────────────────────
document.addEventListener('keydown', e => { keys[e.code] = true; });
document.addEventListener('keyup', e => { keys[e.code] = false; });
document.addEventListener('mousemove', e => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
});
document.addEventListener('mousedown', e => {
    if (game.phase === 'playing') playerAttack();
});

// ─── MOBILE INPUT ───────────────────────────────────────
if (isMobile) {
    document.getElementById('mobile-controls').style.display = 'block';

    const joystickZone = document.getElementById('joystick-zone');
    const joystickThumb = document.getElementById('joystick-thumb');
    let joystickTouchId = null;
    const RADIUS = 39;
    let jBaseX = 0, jBaseY = 0;

    const getBaseCenter = () => {
        const r = document.getElementById('joystick-base').getBoundingClientRect();
        jBaseX = r.left + r.width / 2;
        jBaseY = r.top + r.height / 2;
    };

    function updateJoystick(cx, cy) {
        const dx = cx - jBaseX;
        const dy = cy - jBaseY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const clamped = Math.min(dist, RADIUS);
        const angle = Math.atan2(dy, dx);
        const nx = Math.cos(angle) * clamped / RADIUS;
        const ny = Math.sin(angle) * clamped / RADIUS;
        touchMove.x = nx;
        touchMove.z = ny;
        joystickThumb.style.transform = `translate(${nx * RADIUS}px, ${ny * RADIUS}px)`;
    }

    joystickZone.addEventListener('touchstart', e => {
        e.preventDefault();
        if (joystickTouchId !== null) return;
        getBaseCenter();
        const t = e.changedTouches[0];
        joystickTouchId = t.identifier;
        updateJoystick(t.clientX, t.clientY);
    }, { passive: false });

    joystickZone.addEventListener('touchmove', e => {
        e.preventDefault();
        for (const t of e.changedTouches) {
            if (t.identifier === joystickTouchId) updateJoystick(t.clientX, t.clientY);
        }
    }, { passive: false });

    const endJoystick = e => {
        for (const t of e.changedTouches) {
            if (t.identifier === joystickTouchId) {
                joystickTouchId = null;
                touchMove.x = 0;
                touchMove.z = 0;
                joystickThumb.style.transform = '';
            }
        }
    };
    joystickZone.addEventListener('touchend', endJoystick, { passive: false });
    joystickZone.addEventListener('touchcancel', endJoystick, { passive: false });

    document.getElementById('btn-mobile-attack').addEventListener('touchstart', e => {
        e.preventDefault();
        if (game.phase === 'playing') playerAttack();
    }, { passive: false });

    const dashBtn = document.getElementById('btn-mobile-dash');
    dashBtn.addEventListener('touchstart', e => {
        e.preventDefault();
        keys['ShiftLeft'] = true;
    }, { passive: false });
    dashBtn.addEventListener('touchend', () => { keys['ShiftLeft'] = false; });
    dashBtn.addEventListener('touchcancel', () => { keys['ShiftLeft'] = false; });

    document.getElementById('btn-mobile-interact').addEventListener('touchstart', e => {
        e.preventDefault();
        keys['KeyE'] = true;
        setTimeout(() => { keys['KeyE'] = false; }, 150);
    }, { passive: false });
}

// ─── LIGHTING ───────────────────────────────────────────
const ambientLight = new THREE.AmbientLight(0xfff4e0, 1.8);
scene.add(ambientLight);

// Sun directional light
const sunLight = new THREE.DirectionalLight(0xfff5cc, 2.5);
sunLight.position.set(10, 20, 10);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 80;
sunLight.shadow.camera.left = -30;
sunLight.shadow.camera.right = 30;
sunLight.shadow.camera.top = 30;
sunLight.shadow.camera.bottom = -30;
scene.add(sunLight);

// Soft sky fill
const playerLight = new THREE.PointLight(0xffffff, 0.5, 12);
playerLight.castShadow = false;
scene.add(playerLight);

const fillLight = new THREE.PointLight(0xc8e8ff, 0.4, 20);
scene.add(fillLight);

// ─── MATERIALS ──────────────────────────────────────────
const wallMat = new THREE.MeshStandardMaterial({ color: 0x6b8f52, roughness: 0.9, metalness: 0.0 });
const wallTopMat = new THREE.MeshStandardMaterial({ color: 0x5a7a42, roughness: 0.9 });
const floorMat = new THREE.MeshStandardMaterial({ color: 0x7ab050, roughness: 0.95, metalness: 0.0 });

// Prebuilt geometries
const wallGeo = new THREE.BoxGeometry(1, 1.5, 1);
const floorGeo = new THREE.PlaneGeometry(1, 1);
floorGeo.rotateX(-Math.PI / 2);

// ─── BUILD LEVEL ────────────────────────────────────────
function buildLevel() {
    // Clear old
    clearScene();

    const d = generateDungeon(game.floor);
    game.dungeon = d;
    game.hasKey = false;
    game.enemies = [];
    game.torches = [];
    game.pickups = [];
    game.doors = [];
    game.nearInteract = null;

    const { grid, W, H, spawnRoom } = d;

    // Use instanced meshes for walls and floors for performance
    let wallCount = 0;
    let floorCount = 0;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            if (grid[y][x] === TILE.WALL) wallCount++;
            else floorCount++;
        }
    }

    const wallInstanced = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
    wallInstanced.castShadow = true;
    wallInstanced.receiveShadow = true;
    const floorInstanced = new THREE.InstancedMesh(floorGeo, floorMat, floorCount);
    floorInstanced.receiveShadow = true;

    const mat4 = new THREE.Matrix4();
    let wi = 0, fi = 0;

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const tile = grid[y][x];
            const wx = x - W / 2;
            const wz = y - H / 2;

            if (tile === TILE.WALL) {
                mat4.makeTranslation(wx, 0.75, wz);
                wallInstanced.setMatrixAt(wi++, mat4);
            } else {
                // Floor under everything
                mat4.makeTranslation(wx, 0, wz);
                floorInstanced.setMatrixAt(fi++, mat4);

                if (tile === TILE.SPAWN) {
                    game.playerX = wx;
                    game.playerZ = wz;
                } else if (tile === TILE.KEY) {
                    const keyMesh = createKey();
                    keyMesh.position.set(wx, 0, wz);
                    scene.add(keyMesh);
                    game.pickups.push({ mesh: keyMesh, type: 'key', x: wx, z: wz, collected: false });
                } else if (tile === TILE.QUEEN) {
                    const queen = createQueen();
                    queen.position.set(wx, 0, wz);
                    scene.add(queen);
                    game.queenMesh = queen;
                    game.queenPos = { x: wx, z: wz };
                } else if (tile === TILE.ENEMY) {
                    spawnEnemy(wx, wz);
                } else if (tile === TILE.DOOR) {
                    const door = createDoor();
                    door.position.set(wx, 0, wz);
                    scene.add(door);
                    game.doors.push({ mesh: door, x: wx, z: wz, locked: true });
                } else if (tile === TILE.TORCH) {
                    const torch = createTorch();
                    torch.position.set(wx, 0, wz);
                    scene.add(torch);
                    game.torches.push(torch);
                }
            }
        }
    }

    scene.add(wallInstanced);
    scene.add(floorInstanced);
    game.wallMeshes = [wallInstanced];
    game.floorMeshes = [floorInstanced];

    // Player
    if (!game.playerMesh) {
        game.playerMesh = createPlayer();
        scene.add(game.playerMesh);
    }
    game.playerMesh.position.set(game.playerX, 0, game.playerZ);
}

function clearScene() {
    // Remove all game objects
    const keep = [ambientLight, playerLight, fillLight];
    const toRemove = [];
    scene.traverse(c => {
        if (!keep.includes(c) && c !== scene && c.type !== 'Scene') {
            toRemove.push(c);
        }
    });
    toRemove.forEach(c => {
        if (c.parent === scene) scene.remove(c);
    });
    if (game.playerMesh) {
        scene.add(game.playerMesh);
    }
}

function spawnEnemy(x, z) {
    let mesh;
    const roll = Math.random();
    let type, hp, speed, damage;

    if (game.floor >= 3 && roll < 0.2) {
        mesh = createDarkKnight();
        type = 'darkKnight';
        hp = 4;
        speed = 2;
        damage = 2;
    } else if (roll < 0.5) {
        mesh = createOrc();
        type = 'orc';
        hp = 3;
        speed = 1.8;
        damage = 1;
    } else {
        mesh = createSkeleton();
        type = 'skeleton';
        hp = 2;
        speed = 2.2;
        damage = 1;
    }

    mesh.position.set(x, 0, z);
    scene.add(mesh);

    game.enemies.push({
        mesh,
        type,
        hp,
        maxHp: hp,
        speed,
        damage,
        x, z,
        state: 'idle',
        attackCooldown: 0,
        hitFlash: 0,
        aggroRange: 6,
        knockback: 0,
        kbx: 0,
        kbz: 0,
    });
}

// ─── PLAYER ATTACK ──────────────────────────────────────
function playerAttack() {
    if (game.attackCooldown > 0) return;
    game.attackCooldown = 0.35;
    game.playerMesh.userData.attackTime = 0;

    // Screen shake
    shakeAmount = 2;

    // Check enemies in range and facing direction
    const px = game.playerX;
    const pz = game.playerZ;
    const angle = game.playerAngle;
    const fx = -Math.sin(angle);
    const fz = -Math.cos(angle);

    for (const enemy of game.enemies) {
        if (enemy.hp <= 0) continue;
        const dx = enemy.x - px;
        const dz = enemy.z - pz;
        const dist = Math.sqrt(dx * dx + dz * dz);

        if (dist > game.attackRange) continue;

        // Check if enemy is in front (dot product)
        const ndx = dx / dist, ndz = dz / dist;
        const dot = fx * ndx + fz * ndz;
        if (dot < 0.3) continue;

        // HIT!
        enemy.hp -= game.attackDamage;
        enemy.hitFlash = 0.2;
        enemy.knockback = 0.2;
        enemy.kbx = ndx * 6;
        enemy.kbz = ndz * 6;
        shakeAmount = 4;

        // Spawn hit particles
        spawnHitParticles(enemy.x, 0.8, enemy.z, 0xff8844);

        if (enemy.hp <= 0) {
            game.kills++;
            document.getElementById('kill-count').textContent = game.kills;
            spawnHitParticles(enemy.x, 0.8, enemy.z, 0xff2200, 20);
            shakeAmount = 6;
        }
    }

    // Sword slash effect
    spawnSlashEffect(px + fx * 0.8, 0.9, pz + fz * 0.8);
}

// ─── PARTICLES ──────────────────────────────────────────
const activeParticles = [];

function spawnHitParticles(x, y, z, color, count = 8) {
    for (let i = 0; i < count; i++) {
        const geo = new THREE.SphereGeometry(0.04 + Math.random() * 0.04, 4, 4);
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
        const p = new THREE.Mesh(geo, mat);
        p.position.set(x, y, z);
        scene.add(p);
        activeParticles.push({
            mesh: p,
            vx: (Math.random() - 0.5) * 5,
            vy: 1 + Math.random() * 3,
            vz: (Math.random() - 0.5) * 5,
            life: 0.5,
        });
    }
}

function spawnSlashEffect(x, y, z) {
    const geo = new THREE.RingGeometry(0.3, 0.6, 8, 1, 0, Math.PI);
    const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
    });
    const slash = new THREE.Mesh(geo, mat);
    slash.position.set(x, y, z);
    slash.rotation.y = game.playerAngle;
    slash.rotation.x = Math.random() * 0.5;
    scene.add(slash);
    activeParticles.push({
        mesh: slash,
        vx: 0, vy: 0, vz: 0,
        life: 0.15,
        scaleUp: true,
    });
}

function updateParticles(dt) {
    for (let i = activeParticles.length - 1; i >= 0; i--) {
        const p = activeParticles[i];
        p.life -= dt;
        if (p.life <= 0) {
            scene.remove(p.mesh);
            p.mesh.geometry.dispose();
            p.mesh.material.dispose();
            activeParticles.splice(i, 1);
            continue;
        }
        p.mesh.position.x += (p.vx || 0) * dt;
        p.mesh.position.y += (p.vy || 0) * dt;
        p.mesh.position.z += (p.vz || 0) * dt;
        if (p.vy) p.vy -= 10 * dt;
        p.mesh.material.opacity = Math.max(0, p.life * 2);
        if (p.scaleUp) {
            const s = 1 + (0.15 - p.life) * 5;
            p.mesh.scale.set(s, s, s);
        }
    }
}

// ─── MOVEMENT & COLLISION ───────────────────────────────
function isWall(x, z) {
    const d = game.dungeon;
    const gx = Math.round(x + d.W / 2);
    const gz = Math.round(z + d.H / 2);
    if (gx < 0 || gx >= d.W || gz < 0 || gz >= d.H) return true;
    const tile = d.grid[gz][gx];
    if (tile === TILE.WALL) return true;
    if (tile === TILE.DOOR) {
        // Check if door is still locked
        for (const door of game.doors) {
            if (Math.abs(door.x - x) < 0.8 && Math.abs(door.z - z) < 0.8 && door.locked) {
                return true;
            }
        }
    }
    return false;
}

function updatePlayer(dt) {
    // Aiming
    if (!isMobile) {
        raycaster.setFromCamera(mouseNDC, camera);
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);
        const intersection = new THREE.Vector3();
        raycaster.ray.intersectPlane(plane, intersection);
        if (intersection) {
            game.playerAngle = Math.atan2(
                game.playerX - intersection.x,
                game.playerZ - intersection.z
            );
        }
    }

    // Movement
    let mx = 0, mz = 0;
    if (keys['KeyW'] || keys['ArrowUp']) mz = -1;
    if (keys['KeyS'] || keys['ArrowDown']) mz = 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mx = -1;
    if (keys['KeyD'] || keys['ArrowRight']) mx = 1;
    if (isMobile) { mx += touchMove.x; mz += touchMove.z; }

    const moving = mx !== 0 || mz !== 0;
    if (isMobile && moving) {
        game.playerAngle = Math.atan2(-mx, -mz);
    }
    if (moving) {
        const len = Math.sqrt(mx * mx + mz * mz);
        mx /= len;
        mz /= len;
    }

    // Dash
    game.dashCooldown -= dt;
    if (keys['ShiftLeft'] || keys['ShiftRight']) {
        if (game.dashCooldown <= 0 && moving) {
            game.isDashing = true;
            game.dashTimer = 0.15;
            game.dashCooldown = 1;
            shakeAmount = 3;
        }
    }

    let spd = game.speed;
    if (game.isDashing) {
        spd = 18;
        game.dashTimer -= dt;
        if (game.dashTimer <= 0) game.isDashing = false;
    }

    const newX = game.playerX + mx * spd * dt;
    const newZ = game.playerZ + mz * spd * dt;

    // Collision with walls (sliding)
    if (!isWall(newX, game.playerZ)) game.playerX = newX;
    if (!isWall(game.playerX, newZ)) game.playerZ = newZ;

    // Update mesh
    game.playerMesh.position.set(game.playerX, 0, game.playerZ);
    game.playerMesh.rotation.y = game.playerAngle;

    // Light follows player
    playerLight.position.set(game.playerX, 2, game.playerZ);
    fillLight.position.set(game.playerX, 1, game.playerZ + 2);

    // Attack cooldown
    game.attackCooldown -= dt;
    game.invincible -= dt;

    // Animate
    animatePlayer(game.playerMesh, dt, moving);

    // Dash HUD
    const dashPct = Math.max(0, 1 - game.dashCooldown);
    document.getElementById('dash-fill').style.width = (dashPct * 100) + '%';

    // Check pickups
    for (const p of game.pickups) {
        if (p.collected) continue;
        const dist = Math.sqrt((game.playerX - p.x) ** 2 + (game.playerZ - p.z) ** 2);
        if (dist < 1) {
            p.collected = true;
            scene.remove(p.mesh);
            if (p.type === 'key') {
                game.hasKey = true;
                document.getElementById('key-display').style.display = 'block';
                document.getElementById('objective').textContent = 'Key found! Open the gate to the Queen.';
                shakeAmount = 5;
                spawnHitParticles(p.x, 0.5, p.z, 0xffcc00, 15);
            }
        } else {
            // Float animation
            p.mesh.rotation.y += dt * 2;
            p.mesh.position.y = 0.1 + Math.sin(Date.now() * 0.003) * 0.15;
        }
    }

    // Check doors
    game.nearInteract = null;
    for (const door of game.doors) {
        const dist = Math.sqrt((game.playerX - door.x) ** 2 + (game.playerZ - door.z) ** 2);
        if (dist < 1.5 && door.locked) {
            if (game.hasKey) {
                game.nearInteract = { type: 'door', door };
                document.getElementById('interact-prompt').style.display = 'block';
                if (isMobile) document.getElementById('btn-mobile-interact').style.display = 'flex';
            }
        }
    }
    if (!game.nearInteract) {
        document.getElementById('interact-prompt').style.display = 'none';
        if (isMobile) document.getElementById('btn-mobile-interact').style.display = 'none';
    }

    // Interact
    if (keys['KeyE'] && game.nearInteract) {
        if (game.nearInteract.type === 'door') {
            const door = game.nearInteract.door;
            door.locked = false;
            door.mesh.userData.locked = false;
            door.mesh.userData.lockLight.color.set(0x44ff44);
            // Open door — remove the mesh
            scene.remove(door.mesh);
            document.getElementById('interact-prompt').style.display = 'none';
            if (isMobile) document.getElementById('btn-mobile-interact').style.display = 'none';
            document.getElementById('objective').textContent = 'The gate is open! Save the Queen!';
            shakeAmount = 6;
            spawnHitParticles(door.x, 0.8, door.z, 0x44ff44, 15);
            game.nearInteract = null;
            keys['KeyE'] = false;
        }
    }

    // Check queen rescue
    if (game.queenPos) {
        const dist = Math.sqrt((game.playerX - game.queenPos.x) ** 2 + (game.playerZ - game.queenPos.z) ** 2);
        if (dist < 1.5) {
            if (game.floor < game.maxFloors) {
                // Next floor
                game.floor++;
                showFloorTransition(game.floor, () => {
                    buildLevel();
                    updateHPDisplay();
                    document.getElementById('floor-num').textContent = game.floor;
                    document.getElementById('objective').textContent = 'Find the key. Open the gate.';
                    document.getElementById('key-display').style.display = 'none';
                });
            } else {
                // VICTORY
                victory();
            }
        }
    }
}

// ─── ENEMY AI ───────────────────────────────────────────
function updateEnemies(dt) {
    for (let i = game.enemies.length - 1; i >= 0; i--) {
        const e = game.enemies[i];

        // Dead enemies
        if (e.hp <= 0) {
            e.mesh.scale.multiplyScalar(0.9);
            e.mesh.position.y -= dt * 2;
            if (e.mesh.position.y < -1) {
                scene.remove(e.mesh);
                game.enemies.splice(i, 1);
            }
            continue;
        }

        // Hit flash
        if (e.hitFlash > 0) {
            e.hitFlash -= dt;
            e.mesh.traverse(c => {
                if (c.isMesh && c.material) {
                    c.material.emissive = c.material.emissive || new THREE.Color();
                    c.material.emissiveIntensity = e.hitFlash > 0 ? 2 : 0;
                    c.material.emissive.set(e.hitFlash > 0 ? 0xff4444 : 0x000000);
                }
            });
        }

        // Knockback
        if (e.knockback > 0) {
            e.knockback -= dt;
            const kx = e.x + e.kbx * dt;
            const kz = e.z + e.kbz * dt;
            if (!isWall(kx, e.z)) e.x = kx;
            if (!isWall(e.x, kz)) e.z = kz;
            e.mesh.position.set(e.x, e.mesh.position.y, e.z);
            continue;
        }

        // AI
        const dx = game.playerX - e.x;
        const dz = game.playerZ - e.z;
        const dist = Math.sqrt(dx * dx + dz * dz);

        e.attackCooldown -= dt;

        if (dist < e.aggroRange) {
            e.state = 'chase';

            if (dist > 1) {
                // Move toward player
                const speed = e.speed * dt;
                const ndx = dx / dist, ndz = dz / dist;
                const nx = e.x + ndx * speed;
                const nz = e.z + ndz * speed;
                if (!isWall(nx, e.z)) e.x = nx;
                if (!isWall(e.x, nz)) e.z = nz;

                // Face player
                e.mesh.rotation.y = Math.atan2(-dx, -dz);
            } else if (e.attackCooldown <= 0) {
                // Attack player
                e.attackCooldown = 1.2;
                if (game.invincible <= 0) {
                    game.hp -= e.damage;
                    game.invincible = 0.5;
                    updateHPDisplay();
                    flashDamage();
                    shakeAmount = 8;
                    spawnHitParticles(game.playerX, 0.8, game.playerZ, 0xff0000, 10);

                    if (game.hp <= 0) {
                        die();
                        return;
                    }
                }
            }
        } else {
            e.state = 'idle';
        }

        e.mesh.position.set(e.x, e.mesh.position.y, e.z);
        animateEnemy(e.mesh, dt, e.state);
    }
}

// ─── MINIMAP ────────────────────────────────────────────
const minimapCanvas = document.getElementById('minimap');
const mctx = minimapCanvas.getContext('2d');

function drawMinimap() {
    const d = game.dungeon;
    if (!d) return;
    const { grid, W, H } = d;

    mctx.clearRect(0, 0, 180, 180);

    const scale = Math.min(180 / W, 180 / H);
    const offX = (180 - W * scale) / 2;
    const offY = (180 - H * scale) / 2;

    // Tiles — only show explored (within fog range)
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const wx = x - W / 2;
            const wz = y - H / 2;
            const distToPlayer = Math.sqrt((wx - game.playerX) ** 2 + (wz - game.playerZ) ** 2);
            if (distToPlayer > 12) continue;

            const tile = grid[y][x];
            const px = offX + x * scale;
            const py = offY + y * scale;

            if (tile === TILE.WALL) {
                mctx.fillStyle = '#332820';
                mctx.fillRect(px, py, scale, scale);
            } else {
                const alpha = Math.max(0.2, 1 - distToPlayer / 12);
                mctx.fillStyle = `rgba(40,32,25,${alpha})`;
                mctx.fillRect(px, py, scale, scale);

                if (tile === TILE.DOOR) {
                    const door = game.doors.find(d => Math.abs(d.x - wx) < 0.5 && Math.abs(d.z - wz) < 0.5);
                    mctx.fillStyle = door && door.locked ? '#ff4422' : '#44ff44';
                    mctx.fillRect(px, py, scale, scale);
                }
            }
        }
    }

    // Enemies
    mctx.fillStyle = '#ff3322';
    for (const e of game.enemies) {
        if (e.hp <= 0) continue;
        const dist = Math.sqrt((e.x - game.playerX) ** 2 + (e.z - game.playerZ) ** 2);
        if (dist > 10) continue;
        const px = offX + (e.x + W / 2) * scale;
        const py = offY + (e.z + H / 2) * scale;
        mctx.beginPath();
        mctx.arc(px, py, 2, 0, Math.PI * 2);
        mctx.fill();
    }

    // Key
    if (!game.hasKey) {
        for (const p of game.pickups) {
            if (p.collected) continue;
            const dist = Math.sqrt((p.x - game.playerX) ** 2 + (p.z - game.playerZ) ** 2);
            if (dist > 10) continue;
            const px = offX + (p.x + game.dungeon.W / 2) * scale;
            const py = offY + (p.z + game.dungeon.H / 2) * scale;
            mctx.fillStyle = '#ffcc00';
            mctx.beginPath();
            mctx.arc(px, py, 3, 0, Math.PI * 2);
            mctx.fill();
        }
    }

    // Queen
    if (game.queenPos) {
        const dist = Math.sqrt((game.queenPos.x - game.playerX) ** 2 + (game.queenPos.z - game.playerZ) ** 2);
        if (dist < 15) {
            const px = offX + (game.queenPos.x + W / 2) * scale;
            const py = offY + (game.queenPos.z + H / 2) * scale;
            mctx.fillStyle = '#ff66aa';
            mctx.beginPath();
            mctx.arc(px, py, 3, 0, Math.PI * 2);
            mctx.fill();
        }
    }

    // Player (always visible, on top)
    const ppx = offX + (game.playerX + W / 2) * scale;
    const ppy = offY + (game.playerZ + H / 2) * scale;
    mctx.fillStyle = '#44aaff';
    mctx.beginPath();
    mctx.arc(ppx, ppy, 3, 0, Math.PI * 2);
    mctx.fill();

    // Player direction indicator
    const dirLen = 5;
    const dirX = ppx - Math.sin(game.playerAngle) * dirLen;
    const dirY = ppy - Math.cos(game.playerAngle) * dirLen;
    mctx.strokeStyle = '#44aaff';
    mctx.lineWidth = 1.5;
    mctx.beginPath();
    mctx.moveTo(ppx, ppy);
    mctx.lineTo(dirX, dirY);
    mctx.stroke();
}

// ─── HUD ────────────────────────────────────────────────
function updateHPDisplay() {
    const el = document.getElementById('hp-hearts');
    el.innerHTML = '';
    for (let i = 0; i < game.maxHp; i++) {
        const heart = document.createElement('span');
        heart.textContent = i < game.hp ? '❤️' : '🖤';
        el.appendChild(heart);
    }
}

function flashDamage() {
    const el = document.getElementById('damage-flash');
    el.classList.add('hit');
    setTimeout(() => el.classList.remove('hit'), 200);
}

// ─── CAMERA ─────────────────────────────────────────────
let shakeAmount = 0;

function updateCamera(dt) {
    const targetX = game.playerX;
    const targetZ = game.playerZ + 5;
    const targetY = 8;

    camera.position.x += (targetX - camera.position.x) * 5 * dt;
    camera.position.z += (targetZ - camera.position.z) * 5 * dt;
    camera.position.y += (targetY - camera.position.y) * 5 * dt;

    // Shake
    if (shakeAmount > 0) {
        camera.position.x += (Math.random() - 0.5) * shakeAmount * 0.05;
        camera.position.z += (Math.random() - 0.5) * shakeAmount * 0.05;
        shakeAmount *= 0.85;
        if (shakeAmount < 0.1) shakeAmount = 0;
    }

    camera.lookAt(game.playerX, 0.5, game.playerZ);
}

// ─── SCREEN MANAGEMENT ─────────────────────────────────
function switchScreen(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const el = document.getElementById(`screen-${name}`);
    if (el) el.classList.add('active');
}

function showFloorTransition(floor, callback) {
    const el = document.getElementById('floor-transition');
    el.querySelector('.floor-number').textContent = `FLOOR ${floor}`;
    const names = ['', 'THE CATACOMBS', 'THE DARK HALLS', 'THE THRONE ROOM'];
    el.querySelector('.floor-name').textContent = names[floor] || `FLOOR ${floor}`;
    el.style.display = 'flex';
    setTimeout(() => {
        el.style.display = 'none';
        if (callback) callback();
    }, 2000);
}

function victory() {
    game.phase = 'result';
    document.getElementById('victory-stats').textContent = `Enemies slain: ${game.kills} | Floors cleared: ${game.maxFloors}`;
    switchScreen('victory');
}

function die() {
    game.phase = 'dead';
    document.getElementById('death-floor').textContent = `Fell on Floor ${game.floor}  |  ${game.kills} enemies slain`;
    switchScreen('death');
}

// ─── TORCHES / QUEEN ANIMATION ──────────────────────────
function updateWorldAnims(dt) {
    for (const torch of game.torches) {
        animateTorch(torch, dt);
    }
    if (game.queenMesh) {
        const d = game.queenMesh.userData;
        if (d.mixer) d.mixer.update(dt);
        d.animTime += dt;
        d.glowMesh.scale.set(
            1 + Math.sin(d.animTime * 2) * 0.1,
            1 + Math.sin(d.animTime * 2) * 0.1,
            1 + Math.sin(d.animTime * 2) * 0.1
        );
        d.glowMesh.material.opacity = 0.06 + Math.sin(d.animTime * 3) * 0.03;
        game.queenMesh.rotation.y = Math.sin(d.animTime * 0.5) * 0.2;
    }
}

// ─── GAME LOOP ──────────────────────────────────────────
const clock = new THREE.Clock();

function gameLoop() {
    requestAnimationFrame(gameLoop);
    const dt = Math.min(clock.getDelta(), 0.05);

    if (game.phase === 'playing') {
        updatePlayer(dt);
        updateEnemies(dt);
        updateCamera(dt);
        updateParticles(dt);
        updateWorldAnims(dt);
        drawMinimap();
    }

    renderer.render(scene, camera);
}

// ─── START ──────────────────────────────────────────────
async function startGame() {
    // Wait for models if still loading
    const btn = document.getElementById('btn-start');
    if (btn) { btn.textContent = 'LOADING...'; btn.disabled = true; }
    await modelsPromise;
    if (btn) { btn.textContent = 'BEGIN QUEST'; btn.disabled = false; }

    game.phase = 'playing';
    game.floor = 1;
    game.hp = 5;
    game.maxHp = 5;
    game.kills = 0;
    game.hasKey = false;

    switchScreen(null);
    document.getElementById('hud').style.display = 'block';
    document.getElementById('floor-num').textContent = '1';
    document.getElementById('kill-count').textContent = '0';
    document.getElementById('key-display').style.display = 'none';
    document.getElementById('objective').textContent = 'Find the key. Open the gate.';
    updateHPDisplay();

    // Remove old player mesh for fresh start
    if (game.playerMesh) {
        scene.remove(game.playerMesh);
        game.playerMesh = null;
    }

    showFloorTransition(1, () => {
        buildLevel();
    });
}

document.getElementById('btn-start').addEventListener('click', startGame);
document.getElementById('btn-retry').addEventListener('click', startGame);
document.getElementById('btn-restart').addEventListener('click', startGame);

// Resize
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Start render loop
gameLoop();
