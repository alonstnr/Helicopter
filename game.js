"use strict";

// ---------------------------------------------------------------------------
// Canvas & DOM
// ---------------------------------------------------------------------------

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const hudEl = document.getElementById("hud");
const scoreEl = document.getElementById("score");
const waveEl = document.getElementById("wave");
const livesEl = document.getElementById("lives");
const startScreenEl = document.getElementById("start-screen");
const gameoverScreenEl = document.getElementById("gameover-screen");
const pauseScreenEl = document.getElementById("pause-screen");
const finalScoreEl = document.getElementById("final-score");
const bestScoreEl = document.getElementById("best-score");

let W = 0;
let H = 0;

function resize() {
  W = canvas.width = window.innerWidth;
  H = canvas.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

// ---------------------------------------------------------------------------
// Audio (Web Audio synth, no asset files)
// ---------------------------------------------------------------------------

const audio = {
  ctx: null,
  muted: false,

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  },

  blip({ type = "square", from = 600, to = 200, dur = 0.12, vol = 0.12 }) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  },

  noise({ dur = 0.3, vol = 0.25 }) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(gain).connect(this.ctx.destination);
    src.start(t);
  },

  shoot() { this.blip({ type: "square", from: 900, to: 250, dur: 0.08, vol: 0.07 }); },
  alienShoot() { this.blip({ type: "sawtooth", from: 300, to: 700, dur: 0.12, vol: 0.05 }); },
  explosion() { this.noise({ dur: 0.35, vol: 0.3 }); this.blip({ type: "triangle", from: 200, to: 40, dur: 0.3, vol: 0.2 }); },
  playerHit() { this.noise({ dur: 0.5, vol: 0.35 }); this.blip({ type: "sawtooth", from: 400, to: 60, dur: 0.45, vol: 0.25 }); },
};

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

const keys = new Set();

window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
    e.preventDefault();
  }
  keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  audio.ensure();

  if (e.key === "Enter" && (game.state === "start" || game.state === "gameover")) {
    startGame();
  }
  if ((e.key === "m" || e.key === "M") && !e.repeat) {
    audio.muted = !audio.muted;
  }
  if ((e.key === "p" || e.key === "P") && !e.repeat && game.state !== "start" && game.state !== "gameover") {
    game.state = game.state === "paused" ? "playing" : "paused";
    pauseScreenEl.classList.toggle("hidden", game.state !== "paused");
  }
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
});

const pressed = (...names) => names.some((n) => keys.has(n));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const rand = (min, max) => min + Math.random() * (max - min);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function circlesHit(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const r = a.radius + b.radius;
  return dx * dx + dy * dy < r * r;
}

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

const game = {
  state: "start", // start | playing | paused | gameover
  score: 0,
  best: Number(localStorage.getItem("heli-best") || 0),
  wave: 1,
  time: 0,
  waveTimer: 0,
  spawnTimer: 0,
  spawnedThisWave: 0,
  shake: 0,
};

const player = {
  x: 0, y: 0, vx: 0, vy: 0,
  radius: 26,
  lives: 3,
  fireCooldown: 0,
  invuln: 0,
  rotorAngle: 0,
};

let playerBullets = [];
let enemyBullets = [];
let enemies = [];
let particles = [];

// Parallax background layers
const stars = Array.from({ length: 120 }, () => ({
  x: Math.random(), y: Math.random(),
  size: rand(0.6, 2.2),
  depth: rand(0.15, 1),
}));

let terrainSeed = Math.random() * 1000;
let terrainScroll = 0;

function startGame() {
  game.state = "playing";
  game.score = 0;
  game.wave = 1;
  game.time = 0;
  game.waveTimer = 0;
  game.spawnTimer = 1;
  game.spawnedThisWave = 0;
  game.shake = 0;

  player.x = W * 0.18;
  player.y = H * 0.5;
  player.vx = 0;
  player.vy = 0;
  player.lives = 3;
  player.fireCooldown = 0;
  player.invuln = 2;

  playerBullets = [];
  enemyBullets = [];
  enemies = [];
  particles = [];

  startScreenEl.classList.add("hidden");
  gameoverScreenEl.classList.add("hidden");
  pauseScreenEl.classList.add("hidden");
  hudEl.classList.remove("hidden");
  updateHud();
}

function endGame() {
  game.state = "gameover";
  game.best = Math.max(game.best, game.score);
  localStorage.setItem("heli-best", String(game.best));
  finalScoreEl.textContent = `Final score: ${game.score}`;
  bestScoreEl.textContent = `Best score: ${game.best}`;
  hudEl.classList.add("hidden");
  gameoverScreenEl.classList.remove("hidden");
}

function updateHud() {
  scoreEl.textContent = `SCORE ${game.score}`;
  waveEl.textContent = `WAVE ${game.wave}`;
  livesEl.textContent = "❤".repeat(Math.max(player.lives, 0)) || "☠";
}

// ---------------------------------------------------------------------------
// Enemies
// ---------------------------------------------------------------------------

const ENEMY_TYPES = {
  scout: {
    radius: 20, hp: 1, speed: 130, fireEvery: 2.6, bulletSpeed: 260,
    score: 100, color: "#7dff6e", glow: "#39ff14", waveAmp: 60, waveFreq: 2.2,
  },
  cruiser: {
    radius: 32, hp: 3, speed: 75, fireEvery: 1.9, bulletSpeed: 230,
    score: 250, color: "#c07dff", glow: "#a23bff", waveAmp: 30, waveFreq: 1.1,
  },
};

function waveEnemyCount(wave) {
  return 4 + wave * 2;
}

function spawnEnemy() {
  const wave = game.wave;
  const type = ENEMY_TYPES[Math.random() < Math.min(0.15 + wave * 0.05, 0.45) ? "cruiser" : "scout"];
  const difficulty = 1 + (wave - 1) * 0.12;
  enemies.push({
    type,
    x: W + type.radius + 20,
    y: rand(H * 0.12, H * 0.72),
    baseY: 0,
    radius: type.radius,
    hp: type.hp + Math.floor((wave - 1) / 4),
    speed: type.speed * difficulty,
    fireTimer: rand(0.5, type.fireEvery),
    fireEvery: Math.max(type.fireEvery / difficulty, 0.7),
    bulletSpeed: type.bulletSpeed * (1 + (wave - 1) * 0.06),
    phase: rand(0, Math.PI * 2),
    age: 0,
    flash: 0,
  });
  enemies[enemies.length - 1].baseY = enemies[enemies.length - 1].y;
  game.spawnedThisWave++;
}

function updateEnemies(dt) {
  // Wave progression: once the whole wave has spawned and died, next wave begins.
  const waveSize = waveEnemyCount(game.wave);
  if (game.spawnedThisWave < waveSize) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnEnemy();
      game.spawnTimer = Math.max(rand(0.7, 1.6) - game.wave * 0.04, 0.35);
    }
  } else if (enemies.length === 0) {
    game.wave++;
    game.spawnedThisWave = 0;
    game.spawnTimer = 1.5;
    updateHud();
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    e.age += dt;
    e.x -= e.speed * dt;
    e.y = e.baseY + Math.sin(e.age * e.type.waveFreq + e.phase) * e.type.waveAmp;
    e.flash = Math.max(e.flash - dt, 0);

    // Slipped past the player: loop back around from the right.
    if (e.x < -e.radius - 30) {
      e.x = W + e.radius + 20;
      e.baseY = rand(H * 0.12, H * 0.72);
    }

    // Fire an aimed shot at the helicopter.
    e.fireTimer -= dt;
    if (e.fireTimer <= 0 && e.x > player.x + 60 && e.x < W - 10) {
      e.fireTimer = e.fireEvery * rand(0.8, 1.2);
      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const len = Math.hypot(dx, dy) || 1;
      enemyBullets.push({
        x: e.x - e.radius * 0.7,
        y: e.y,
        vx: (dx / len) * e.bulletSpeed,
        vy: (dy / len) * e.bulletSpeed,
        radius: 6,
      });
      audio.alienShoot();
    }
  }
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

const PLAYER_ACCEL = 1700;
const PLAYER_DRAG = 5.2;
const PLAYER_MAX_SPEED = 420;
const FIRE_RATE = 0.18;

function updatePlayer(dt) {
  let ax = 0;
  let ay = 0;
  if (pressed("ArrowLeft", "a")) ax -= 1;
  if (pressed("ArrowRight", "d")) ax += 1;
  if (pressed("ArrowUp", "w")) ay -= 1;
  if (pressed("ArrowDown", "s")) ay += 1;

  player.vx += ax * PLAYER_ACCEL * dt;
  player.vy += ay * PLAYER_ACCEL * dt;
  player.vx -= player.vx * PLAYER_DRAG * dt;
  player.vy -= player.vy * PLAYER_DRAG * dt;
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > PLAYER_MAX_SPEED) {
    player.vx = (player.vx / speed) * PLAYER_MAX_SPEED;
    player.vy = (player.vy / speed) * PLAYER_MAX_SPEED;
  }

  player.x = clamp(player.x + player.vx * dt, 50, W * 0.66);
  player.y = clamp(player.y + player.vy * dt, 50, H - 90);

  player.rotorAngle += dt * 30;
  player.invuln = Math.max(player.invuln - dt, 0);
  player.fireCooldown -= dt;

  if (pressed(" ") && player.fireCooldown <= 0) {
    player.fireCooldown = FIRE_RATE;
    playerBullets.push({
      x: player.x + 38,
      y: player.y + 6,
      vx: 760,
      vy: 0,
      radius: 4,
    });
    audio.shoot();
  }
}

// ---------------------------------------------------------------------------
// Bullets, particles, collisions
// ---------------------------------------------------------------------------

function updateBullets(dt) {
  for (let i = playerBullets.length - 1; i >= 0; i--) {
    const b = playerBullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x > W + 20) playerBullets.splice(i, 1);
  }
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    const b = enemyBullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) enemyBullets.splice(i, 1);
  }
}

function spawnExplosion(x, y, color, count = 22, power = 260) {
  for (let i = 0; i < count; i++) {
    const angle = rand(0, Math.PI * 2);
    const v = rand(40, power);
    particles.push({
      x, y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      life: rand(0.35, 0.85),
      maxLife: 0.85,
      size: rand(1.5, 4.5),
      color,
    });
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 2.2 * dt;
    p.vy *= 1 - 2.2 * dt;
    p.vy += 120 * dt;
  }
}

function hitPlayer() {
  if (player.invuln > 0) return;
  player.lives--;
  player.invuln = 2.2;
  game.shake = 0.45;
  spawnExplosion(player.x, player.y, "#ffb347", 34, 340);
  audio.playerHit();
  updateHud();
  if (player.lives <= 0) {
    spawnExplosion(player.x, player.y, "#ff5d3b", 60, 420);
    endGame();
  }
}

function handleCollisions() {
  // Player bullets vs enemies
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    for (let j = playerBullets.length - 1; j >= 0; j--) {
      if (circlesHit(e, playerBullets[j])) {
        playerBullets.splice(j, 1);
        e.hp--;
        e.flash = 0.08;
        if (e.hp <= 0) {
          enemies.splice(i, 1);
          game.score += e.type.score * game.wave;
          game.shake = Math.max(game.shake, 0.15);
          spawnExplosion(e.x, e.y, e.type.glow);
          audio.explosion();
          updateHud();
        }
        break;
      }
    }
  }

  if (player.invuln > 0) return;

  // Enemy bullets vs player
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    if (circlesHit(player, enemyBullets[i])) {
      enemyBullets.splice(i, 1);
      hitPlayer();
      return;
    }
  }

  // Enemy ships vs player (ramming)
  for (const e of enemies) {
    if (circlesHit(player, e)) {
      hitPlayer();
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function terrainHeight(x) {
  // Layered sines make a stable pseudo-random mountain silhouette.
  const t = (x + terrainSeed * 500) * 0.004;
  return Math.sin(t) * 26 + Math.sin(t * 2.7 + 1.3) * 14 + Math.sin(t * 6.1 + 4.2) * 6;
}

function drawBackground(dt) {
  // Night-sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#04050f");
  sky.addColorStop(0.6, "#0a1030");
  sky.addColorStop(1, "#16244d");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stars (parallax by depth)
  const scroll = game.time * 18;
  for (const s of stars) {
    const x = ((s.x * W - scroll * s.depth) % W + W) % W;
    ctx.globalAlpha = 0.35 + s.depth * 0.6;
    ctx.fillStyle = "#cfe8ff";
    ctx.fillRect(x, s.y * H * 0.85, s.size, s.size);
  }
  ctx.globalAlpha = 1;

  // Moon
  ctx.beginPath();
  ctx.arc(W * 0.82, H * 0.16, 42, 0, Math.PI * 2);
  ctx.fillStyle = "#e9f2ff";
  ctx.shadowColor = "#bcd8ff";
  ctx.shadowBlur = 40;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Scrolling mountain terrain
  if (game.state === "playing") terrainScroll += 70 * dt;
  const baseY = H - 60;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) {
    ctx.lineTo(x, baseY + terrainHeight(x + terrainScroll));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = "#0b1626";
  ctx.fill();
  ctx.strokeStyle = "#1d3a55";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawHelicopter() {
  if (player.invuln > 0 && Math.floor(player.invuln * 12) % 2 === 0 && game.state === "playing") {
    return; // blink while invulnerable
  }

  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(clamp(player.vx * 0.0004, -0.18, 0.18) + clamp(player.vy * 0.0002, -0.08, 0.08));

  // Tail boom
  ctx.strokeStyle = "#3f6f4f";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-18, -2);
  ctx.lineTo(-52, -8);
  ctx.stroke();

  // Tail fin
  ctx.fillStyle = "#4d8a61";
  ctx.beginPath();
  ctx.moveTo(-52, -8);
  ctx.lineTo(-58, -22);
  ctx.lineTo(-46, -14);
  ctx.closePath();
  ctx.fill();

  // Tail rotor
  ctx.save();
  ctx.translate(-54, -10);
  ctx.rotate(player.rotorAngle * 1.7);
  ctx.strokeStyle = "#b8d8c2";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(0, 10);
  ctx.stroke();
  ctx.restore();

  // Body
  const body = ctx.createLinearGradient(0, -16, 0, 16);
  body.addColorStop(0, "#5fa873");
  body.addColorStop(1, "#2e5e40");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 30, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cockpit window
  ctx.fillStyle = "#aee6ff";
  ctx.beginPath();
  ctx.ellipse(14, -4, 11, 8, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(16, -6, 5, 3, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Skids
  ctx.strokeStyle = "#27432f";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-12, 16); ctx.lineTo(-14, 23);
  ctx.moveTo(12, 16); ctx.lineTo(14, 23);
  ctx.moveTo(-22, 23); ctx.lineTo(22, 23);
  ctx.stroke();

  // Gun barrel
  ctx.fillStyle = "#1f2d24";
  ctx.fillRect(22, 3, 16, 5);

  // Rotor mast + spinning main rotor (drawn as a stretching blur)
  ctx.fillStyle = "#27432f";
  ctx.fillRect(-3, -22, 6, 8);
  const blade = Math.abs(Math.sin(player.rotorAngle)) * 56 + 8;
  ctx.strokeStyle = "rgba(220, 240, 230, 0.85)";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-blade, -24);
  ctx.lineTo(blade, -24);
  ctx.stroke();

  ctx.restore();
}

function drawEnemy(e) {
  ctx.save();
  ctx.translate(e.x, e.y);

  const bob = Math.sin(e.age * 5 + e.phase) * 2;
  ctx.translate(0, bob);

  const r = e.radius;
  const flash = e.flash > 0;

  // Glow halo
  ctx.shadowColor = e.type.glow;
  ctx.shadowBlur = 18;

  // Saucer dome
  ctx.fillStyle = flash ? "#ffffff" : "rgba(180, 240, 255, 0.85)";
  ctx.beginPath();
  ctx.arc(0, -r * 0.25, r * 0.55, Math.PI, 0);
  ctx.fill();

  // Saucer body
  ctx.fillStyle = flash ? "#ffffff" : e.type.color;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Rim lights
  ctx.fillStyle = "#fff6ae";
  for (let i = -2; i <= 2; i++) {
    const lx = i * r * 0.38;
    const on = Math.floor(e.age * 6 + i) % 5 === 0;
    ctx.globalAlpha = on ? 1 : 0.35;
    ctx.beginPath();
    ctx.arc(lx, r * 0.18, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Alien silhouette in the dome
  ctx.fillStyle = "#123a18";
  ctx.beginPath();
  ctx.arc(0, -r * 0.42, r * 0.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawBullets() {
  // Player tracer rounds
  ctx.fillStyle = "#ffe066";
  ctx.shadowColor = "#ffd23b";
  ctx.shadowBlur = 8;
  for (const b of playerBullets) {
    ctx.fillRect(b.x - 8, b.y - 2, 14, 4);
  }

  // Alien plasma bolts
  ctx.shadowColor = "#ff4d88";
  ctx.shadowBlur = 12;
  for (const b of enemyBullets) {
    ctx.fillStyle = "#ff7bac";
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe2ee";
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

let lastTime = performance.now();

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (game.state === "playing") {
    game.time += dt;
    game.shake = Math.max(game.shake - dt, 0);
    updatePlayer(dt);
    updateEnemies(dt);
    updateBullets(dt);
    updateParticles(dt);
    handleCollisions();
  } else if (game.state === "gameover") {
    // Let explosion particles finish playing out behind the overlay.
    updateParticles(dt);
  }

  ctx.save();
  if (game.shake > 0) {
    ctx.translate(rand(-1, 1) * game.shake * 18, rand(-1, 1) * game.shake * 18);
  }

  drawBackground(dt);

  if (game.state !== "start") {
    for (const e of enemies) drawEnemy(e);
    drawBullets();
    if (game.state !== "gameover") drawHelicopter();
    drawParticles();
  }

  ctx.restore();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
