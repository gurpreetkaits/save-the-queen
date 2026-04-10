import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
export const loadedModels = {};

// ─── PRELOAD ─────────────────────────────────────────────
export async function preloadCharacters() {
    const load = url => new Promise((res, rej) => loader.load(url, res, null, rej));
    const [soldier, michelle] = await Promise.all([
        load('models/soldier.glb'),
        load('models/michelle.glb'),
    ]);
    loadedModels.soldier = soldier;
    loadedModels.michelle = michelle;
}

// ─── HELPERS ─────────────────────────────────────────────
function applyTint(scene, tintHex, emissiveHex = null, emissiveIntensity = 0) {
    const tint = new THREE.Color(tintHex);
    scene.traverse(c => {
        if (!c.isMesh) return;
        c.castShadow = true;
        c.receiveShadow = true;
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        const newMats = mats.map(m => {
            const mat = m.clone();
            mat.color.lerp(tint, 0.65);
            if (emissiveHex && emissiveIntensity > 0) {
                mat.emissive = new THREE.Color(emissiveHex);
                mat.emissiveIntensity = emissiveIntensity;
            }
            return mat;
        });
        c.material = Array.isArray(c.material) ? newMats : newMats[0];
    });
}

function buildCharacter(gltf, tintHex, emissiveHex = null, emissiveIntensity = 0, scale = 1) {
    const group = SkeletonUtils.clone(gltf.scene);
    applyTint(group, tintHex, emissiveHex, emissiveIntensity);
    group.scale.set(scale, scale, scale);

    const mixer = new THREE.AnimationMixer(group);
    const animations = {};
    gltf.animations.forEach(clip => { animations[clip.name] = mixer.clipAction(clip); });

    group.userData.mixer = mixer;
    group.userData.animations = animations;
    group.userData.currentAnim = null;
    group.userData.animTime = 0;
    group.userData.attackTime = -1;

    playAnim(group, 'Idle');
    return group;
}

// Animation name aliases — Soldier.glb uses these exact names
const ANIM_IDLE = ['Idle', 'idle', 'Stand', 'Armature|Idle', 'mixamo.com'];
const ANIM_WALK = ['Walk', 'walk', 'Walking', 'Run', 'Armature|Walk', 'Armature|Run'];

function findAnim(animations, candidates) {
    for (const name of candidates) {
        if (animations[name]) return animations[name];
    }
    // fallback: first animation that isn't TPose
    return Object.entries(animations).find(([k]) => !k.includes('TPose') && !k.includes('Tpose'))?.[1];
}

function playAnim(group, intent) {
    const d = group.userData;
    if (d.currentAnim === intent) return;
    const candidates = intent === 'Walk' ? ANIM_WALK : ANIM_IDLE;
    const next = findAnim(d.animations, candidates);
    if (!next) return;
    const prev = d.animations[d.currentAnim] || findAnim(d.animations, intent === 'Walk' ? ANIM_IDLE : ANIM_WALK);
    if (prev && prev !== next) next.reset().crossFadeFrom(prev, 0.18, true);
    else { next.reset(); next.play(); }
    d.currentAnim = intent;
}

// ─── PLAYER ─────────────────────────────────────────────
export function createPlayer() {
    return buildCharacter(loadedModels.soldier, 0x3366cc, 0x1133aa, 0.03);
}

// ─── ENEMIES ────────────────────────────────────────────
export function createSkeleton() {
    return buildCharacter(loadedModels.soldier, 0xddccaa, 0xffffff, 0.06, 0.9);
}

export function createOrc() {
    return buildCharacter(loadedModels.soldier, 0x2d5a20, 0x113300, 0.02, 1.15);
}

export function createDarkKnight() {
    return buildCharacter(loadedModels.soldier, 0x110d22, 0x8800ff, 0.1, 1.2);
}

// ─── QUEEN ──────────────────────────────────────────────
export function createQueen() {
    const group = buildCharacter(loadedModels.michelle, 0xdd55aa, 0xff44bb, 0.06, 0.95);

    const aura = new THREE.PointLight(0xff66aa, 1.5, 5);
    aura.position.y = 1;
    group.add(aura);

    const glowMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.8, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff66aa, transparent: true, opacity: 0.08, side: THREE.DoubleSide })
    );
    glowMesh.position.y = 0.8;
    group.add(glowMesh);

    group.userData.glowMesh = glowMesh;
    group.userData.aura = aura;
    return group;
}

// ─── KEY PICKUP ─────────────────────────────────────────
export function createKey() {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffcc00, metalness: 0.9, roughness: 0.1, emissive: 0xaa8800, emissiveIntensity: 0.3 });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 6), mat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.y = 0.5;
    group.add(shaft);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 8), mat);
    ring.position.set(-0.25, 0.5, 0);
    group.add(ring);

    for (let i = 0; i < 3; i++) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.03), mat);
        tooth.position.set(0.1 + i * 0.06, 0.44, 0);
        group.add(tooth);
    }

    const light = new THREE.PointLight(0xffcc00, 1, 4);
    light.position.y = 0.5;
    group.add(light);

    group.userData = { animTime: 0 };
    return group;
}

// ─── DOOR ───────────────────────────────────────────────
export function createDoor() {
    const group = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x553322, roughness: 0.8 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x666666, metalness: 0.8, roughness: 0.3 });

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.15), woodMat);
    door.position.y = 0.8;
    group.add(door);

    for (let i = 0; i < 3; i++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.17), metalMat);
        band.position.y = 0.3 + i * 0.5;
        group.add(band);
    }

    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.2), metalMat);
    lock.position.set(0.3, 0.8, -0.08);
    group.add(lock);

    const lockLight = new THREE.PointLight(0xff2200, 0.5, 3);
    lockLight.position.set(0.3, 0.8, -0.2);
    group.add(lockLight);

    group.userData = { door, lockLight, locked: true };
    return group;
}

// ─── TORCH ──────────────────────────────────────────────
export function createTorch() {
    const group = new THREE.Group();

    const stick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.04, 0.5, 6),
        new THREE.MeshStandardMaterial({ color: 0x553311 })
    );
    stick.position.y = 0.5;
    group.add(stick);

    const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.2, 6),
        new THREE.MeshBasicMaterial({ color: 0xff8800, transparent: true, opacity: 0.8 })
    );
    flame.position.y = 0.85;
    group.add(flame);

    const flame2 = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.15, 6),
        new THREE.MeshBasicMaterial({ color: 0xffcc44, transparent: true, opacity: 0.6 })
    );
    flame2.position.y = 0.9;
    group.add(flame2);

    const light = new THREE.PointLight(0xff8844, 1.5, 6);
    light.position.y = 0.9;
    light.castShadow = true;
    light.shadow.mapSize.set(256, 256);
    group.add(light);

    group.userData = { flame, flame2, light, animTime: Math.random() * 10 };
    return group;
}

// ─── ANIMATE ─────────────────────────────────────────────
export function animatePlayer(group, dt, moving) {
    const d = group.userData;
    if (d.mixer) d.mixer.update(dt);
    playAnim(group, moving ? 'Walk' : 'Idle');
}

export function animateEnemy(group, dt, state) {
    const d = group.userData;
    if (d.mixer) d.mixer.update(dt);
    playAnim(group, state === 'chase' ? 'Walk' : 'Idle');
}

export function animateTorch(group, dt) {
    const d = group.userData;
    d.animTime += dt;
    d.flame.scale.y = 0.8 + Math.sin(d.animTime * 10) * 0.3;
    d.flame.scale.x = 0.8 + Math.sin(d.animTime * 8 + 1) * 0.2;
    d.flame2.scale.y = 0.7 + Math.sin(d.animTime * 12) * 0.3;
    d.light.intensity = 1.2 + Math.sin(d.animTime * 8) * 0.4;
}
