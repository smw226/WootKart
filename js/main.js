// Main game: scene, race state machine, input, camera, particles and the loop.

const GAME_VERSION = '1.0.1';
const TOTAL_LAPS = 3;

const RACERS = [
  { name: 'You',    color: 0xd62b1f, capColor: 0xd62b1f, isPlayer: true },
  { name: 'Luigi',  color: 0x2faa2f, capColor: 0x2faa2f },
  { name: 'Peach',  color: 0xff9ec6, capColor: 0xffd400 },
  { name: 'Bowser', color: 0x8a6a1f, capColor: 0x3f7a2f },
  { name: 'Toad',   color: 0xeeeeee, capColor: 0xd62b1f },
  { name: 'Yoshi',  color: 0x57c93c, capColor: 0xffffff },
  { name: 'Daisy',  color: 0xffa61f, capColor: 0xffa61f },
  { name: 'Wario',  color: 0xe6d200, capColor: 0x7a4ad0 },
];

class Game {
  constructor() {
    document.getElementById('version').textContent = GAME_VERSION;

    this.state = 'MENU'; // MENU | COUNTDOWN | RACING | FINISHED
    this.raceTime = 0;
    this.countdownT = 0;

    this.initRenderer();
    this.initScene();
    this.track = new Track(this.scene);
    this.hud = new HUD(this.track);
    this.itemBoxes = new ItemBoxManager(this.scene, this.track);
    this.projectiles = new ProjectileManager(this.scene, this.track);
    this.initKarts();
    this.initParticles();
    this.initInput();
    this.initLightningFlash();

    document.getElementById('start-btn').addEventListener('click', () => this.startRace());
    document.getElementById('restart-btn').addEventListener('click', () => this.startRace());

    this.clock = new THREE.Clock();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  // ---------- setup ----------
  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.getElementById('game-container').appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.5, 1600);
    this.camera.position.set(0, 40, 120);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7fd1f7);
    this.scene.fog = new THREE.Fog(0x9fdcf9, 280, 900);

    const sun = new THREE.DirectionalLight(0xfff4e0, 1.05);
    sun.position.set(120, 220, 80);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = 320;
    sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
    sun.shadow.camera.far = 700;
    this.scene.add(sun);
    this.sun = sun;

    this.scene.add(new THREE.AmbientLight(0xbcd8ff, 0.55));
    const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a7a3a, 0.35);
    this.scene.add(hemi);
  }

  initKarts() {
    this.karts = [];
    this.aiControllers = new Map();
    RACERS.forEach((r, i) => {
      const kart = new Kart(this.scene, this.track, r);
      this.karts.push(kart);
      if (r.isPlayer) this.player = kart;
      else this.aiControllers.set(kart, new AIController(kart, this.track, 0.35 + (i / RACERS.length) * 0.6));
    });
    this.playerAutoPilot = null;
    this.resetGrid();
  }

  resetGrid() {
    // player starts at the back, AI fill the rest
    const ais = this.karts.filter(k => k !== this.player);
    ais.forEach((k, i) => k.placeOnGrid(i));
    this.player.placeOnGrid(this.karts.length - 1);
    this.karts.forEach(k => { k.rank = 1; k.itemRouletteT = 0; });
  }

  initParticles() {
    // small pooled cubes for drift sparks / boost flames
    this.particles = [];
    const geo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.particles.push({ mesh: m, life: 0, vx: 0, vy: 0, vz: 0 });
    }
    this.particleCursor = 0;
  }

  spawnParticle(x, y, z, color, spread) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.mesh.position.set(x, y, z);
    p.mesh.material.color.set(color);
    p.mesh.material.opacity = 1;
    p.mesh.visible = true;
    p.life = 0.4;
    p.vx = (Math.random() - 0.5) * spread;
    p.vy = 2 + Math.random() * 3;
    p.vz = (Math.random() - 0.5) * spread;
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.mesh.visible = false; continue; }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 12 * dt;
      p.mesh.material.opacity = Math.min(1, p.life / 0.25);
    }
  }

  initInput() {
    this.keys = {};
    this.hopQueued = false;
    window.addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === 'Space') { this.hopQueued = true; e.preventDefault(); }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') {
        if (this.state === 'RACING' && !this.player.finished) {
          useItem(this.player, this.karts, this.projectiles, gameAudio);
        }
      }
      if (e.code === 'KeyR' && (this.state === 'RACING' || this.state === 'FINISHED')) this.startRace();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
  }

  playerInput() {
    const k = this.keys;
    let throttle = 0;
    if (k['ArrowUp'] || k['KeyW']) throttle = 1;
    else if (k['ArrowDown'] || k['KeyS']) throttle = -1;
    let steer = 0;
    if (k['ArrowLeft'] || k['KeyA']) steer += 1;
    if (k['ArrowRight'] || k['KeyD']) steer -= 1;
    const input = {
      throttle, steer,
      drift: !!k['Space'],
      hopPressed: this.hopQueued,
    };
    this.hopQueued = false;
    return input;
  }

  initLightningFlash() {
    const flash = document.createElement('div');
    flash.style.cssText = 'position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .5s;z-index:50;';
    document.body.appendChild(flash);
    window.gameFlashLightning = () => {
      flash.style.transition = 'none';
      flash.style.opacity = '0.85';
      requestAnimationFrame(() => {
        flash.style.transition = 'opacity .5s';
        flash.style.opacity = '0';
      });
    };
  }

  // ---------- race flow ----------
  startRace() {
    gameAudio.init();
    gameAudio.resume();
    gameAudio.stopMusic();

    document.getElementById('menu').classList.add('hidden');
    document.getElementById('results').classList.add('hidden');
    this.hud.show();

    this.projectiles.clear();
    this.itemBoxes.boxes.forEach(b => { b.active = true; b.mesh.visible = true; b.respawnT = 0; });
    this.karts.forEach(k => {
      k.mesh.scale.setScalar(1);
      k.aiSpeedFactor = 1;
    });
    this.resetGrid();
    this.playerAutoPilot = null;
    this.finishedOrder = [];

    this.raceTime = 0;
    this.countdownT = 3.0;
    this.lastBeep = 4;
    this.state = 'COUNTDOWN';

    gameAudio.startEngine();

    // snap camera behind player
    this.updateCamera(1, true);
  }

  finishRace() {
    this.state = 'FINISHED';
    gameAudio.finishFanfare();
    gameAudio.stopMusic();
    setTimeout(() => this.showResults(), 1600);
  }

  showResults() {
    if (this.state !== 'FINISHED') return;
    const table = document.getElementById('results-table');
    const sorted = [...this.karts].sort((a, b) => a.rank - b.rank);
    table.innerHTML = '';
    sorted.forEach(kart => {
      const tr = document.createElement('tr');
      if (kart.isPlayer) tr.className = 'player-row';
      const hex = '#' + kart.color.toString(16).padStart(6, '0');
      tr.innerHTML =
        `<td class="rank-cell">${kart.rank}${this.hud.ordinalSuffix(kart.rank)}</td>` +
        `<td><span class="color-dot" style="background:${hex}"></span>${kart.name}</td>` +
        `<td class="time-cell">${kart.finished ? this.hud.formatTime(kart.finishTime) : '\u2014'}</td>`;
      table.appendChild(tr);
    });
    const title = document.getElementById('results-title');
    title.textContent = this.player.rank === 1 ? 'YOU WIN! \u{1F3C6}' :
      (this.player.rank <= 3 ? 'PODIUM FINISH!' : 'FINISH!');
    document.getElementById('results').classList.remove('hidden');
  }

  updateRanks() {
    const key = k => k.finished ? 1e7 - k.finishTime * 10 : k.totalProgress;
    const sorted = [...this.karts].sort((a, b) => key(b) - key(a));
    sorted.forEach((k, i) => { k.rank = i + 1; });
  }

  // ---------- collisions ----------
  kartCollisions() {
    for (let i = 0; i < this.karts.length; i++) {
      for (let j = i + 1; j < this.karts.length; j++) {
        const a = this.karts[i], b = this.karts[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        const minD = a.radius + b.radius;
        if (d2 > minD * minD || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, nz = dz / d;
        const overlap = (minD - d) / 2;
        a.pos.x -= nx * overlap; a.pos.z -= nz * overlap;
        b.pos.x += nx * overlap; b.pos.z += nz * overlap;

        // star karts knock others out
        if (a.starT > 0 && b.starT <= 0) { b.spinOut(); }
        else if (b.starT > 0 && a.starT <= 0) { a.spinOut(); }
        else {
          const tmp = a.speed;
          a.speed = a.speed * 0.7 + b.speed * 0.25;
          b.speed = b.speed * 0.7 + tmp * 0.25;
          if ((a.isPlayer || b.isPlayer) && Math.abs(a.speed - b.speed) > 2) gameAudio.bonk();
        }
      }
    }
  }

  // ---------- camera ----------
  updateCamera(dt, snap) {
    const p = this.player;
    const back = 9.5, height = 4.6;
    const tx = p.pos.x - Math.sin(p.heading) * back;
    const tz = p.pos.z - Math.cos(p.heading) * back;
    const ty = height + (p.boostT > 0 ? -0.4 : 0);

    if (snap) {
      this.camera.position.set(tx, ty, tz);
    } else {
      const f = Math.min(1, 6 * dt);
      this.camera.position.x += (tx - this.camera.position.x) * f;
      this.camera.position.z += (tz - this.camera.position.z) * f;
      this.camera.position.y += (ty - this.camera.position.y) * Math.min(1, 4 * dt);
    }
    const lookX = p.pos.x + Math.sin(p.heading) * 6;
    const lookZ = p.pos.z + Math.cos(p.heading) * 6;
    this.camera.lookAt(lookX, 1.6, lookZ);

    // speed-sensitive FOV
    const targetFov = 68 + (p.boostT > 0 || p.starT > 0 ? 12 : 0) + Math.min(8, Math.abs(p.speed) * 0.12);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 5 * dt);
    this.camera.updateProjectionMatrix();
  }

  // ---------- per-frame effects ----------
  driftEffects(dt) {
    for (const kart of this.karts) {
      // drift sparks
      if (kart.drifting && kart.speed > 10) {
        const color = kart.mtStage === 2 ? 0xff9c2e : (kart.mtStage === 1 ? 0x4ad0ff : 0xdddddd);
        if (Math.random() < 0.7) {
          const bx = kart.pos.x - Math.sin(kart.heading) * 1.2;
          const bz = kart.pos.z - Math.cos(kart.heading) * 1.2;
          this.spawnParticle(bx, 0.3, bz, color, 4);
        }
      }
      // boost flames
      if (kart.boostT > 0 && Math.random() < 0.8) {
        const bx = kart.pos.x - Math.sin(kart.heading) * 1.6;
        const bz = kart.pos.z - Math.cos(kart.heading) * 1.6;
        this.spawnParticle(bx, 0.8, bz, Math.random() < 0.5 ? 0xffd400 : 0xff5b2e, 2);
      }
      // star sparkles
      if (kart.starT > 0 && Math.random() < 0.5) {
        this.spawnParticle(
          kart.pos.x + (Math.random() - 0.5) * 2, 1 + Math.random() * 1.5,
          kart.pos.z + (Math.random() - 0.5) * 2, 0xffe96b, 1.5);
      }
    }
  }

  // ---------- main loop ----------
  animate() {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.state === 'MENU') {
      // idle orbit over the track
      const t = performance.now() / 1000;
      this.camera.position.set(Math.sin(t * 0.12) * 260, 110, Math.cos(t * 0.12) * 260 - 30);
      this.camera.lookAt(0, 0, -30);
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'COUNTDOWN') {
      this.countdownT -= dt;
      if (this.countdownT > 0) {
        const n = Math.ceil(this.countdownT);
        if (n < this.lastBeep) { this.lastBeep = n; gameAudio.countdownBeep(false); }
        this.hud.showCountdown(String(n), false);
      } else {
        gameAudio.countdownBeep(true);
        gameAudio.startMusic();
        this.hud.showCountdown('GO!', true);
        this.state = 'RACING';
        this.karts.forEach(k => { k.lapStartTime = performance.now() / 1000; });
      }
    }

    const racing = this.state === 'RACING' || this.state === 'FINISHED';

    if (racing) {
      this.raceTime += dt;
      if (this.countdownT > -1.0) {
        this.countdownT -= dt;
        if (this.countdownT <= -1.0) this.hud.hideCountdown();
      }

      // item roulette resolution
      for (const kart of this.karts) {
        if (kart.itemRouletteT > 0) {
          kart.itemRouletteT -= dt;
          if (kart.isPlayer && Math.floor(kart.itemRouletteT * 10) % 2 === 0) gameAudio.itemRoulette();
          if (kart.itemRouletteT <= 0) {
            kart.item = rollItem(kart.rank, this.karts.length);
            if (kart.isPlayer) gameAudio.itemPickup();
          }
        }
      }

      // updates
      for (const kart of this.karts) {
        let input;
        if (kart.isPlayer && !kart.finished) {
          input = this.playerInput();
        } else if (kart.isPlayer && kart.finished) {
          if (!this.playerAutoPilot) this.playerAutoPilot = new AIController(kart, this.track, 0.6);
          input = this.playerAutoPilot.update(dt, this.player, this.karts, this.projectiles);
        } else {
          input = this.aiControllers.get(kart).update(dt, this.player, this.karts, this.projectiles);
        }
        kart.update(dt, input, true);

        // lap completion -> finished
        if (!kart.finished && kart.lap > TOTAL_LAPS) {
          kart.finished = true;
          kart.finishTime = this.raceTime;
          this.finishedOrder.push(kart);
          if (kart.isPlayer) this.finishRace();
          else if (this.state === 'RACING' && kart.rank === 1) {
            this.hud.toast(kart.name + ' finished!', 2);
          }
        }
      }

      this.kartCollisions();
      this.itemBoxes.update(dt, this.karts, this.karts.length, k => {
        if (k.isPlayer) gameAudio.itemPickup();
      });
      this.projectiles.update(dt, this.karts);
      this.updateRanks();
      this.driftEffects(dt);
    }

    this.updateParticles(dt);
    this.updateCamera(dt);

    // engine audio follows the player
    gameAudio.updateEngine(
      Math.abs(this.player.speed) / KART.MAX_SPEED,
      this.player.boostT > 0 || this.player.starT > 0
    );

    this.hud.update(dt, this.player, this.karts, this.raceTime);
    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => { window.game = new Game(); });
