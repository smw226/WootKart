// Items: rotating item boxes, projectiles (shells), hazards (bananas) and effects.

const ITEM_TYPES = ['mushroom', 'triple-mushroom', 'green-shell', 'red-shell', 'banana', 'star', 'lightning'];
const ITEM_ICONS = {
  'mushroom': '\u{1F344}',
  'triple-mushroom': '\u{1F344}\u00D73',
  'green-shell': '\u{1F422}',
  'red-shell': '\u{1F534}',
  'banana': '\u{1F34C}',
  'star': '\u2B50',
  'lightning': '\u26A1',
};

// Weighted item tables by rank bucket (front / mid / back of pack)
function rollItem(rank, total) {
  const r = rank / total; // 0 = leading
  let table;
  if (r <= 0.3) {
    table = [['banana', 4], ['green-shell', 4], ['mushroom', 1], ['red-shell', 1]];
  } else if (r <= 0.65) {
    table = [['green-shell', 3], ['red-shell', 3], ['mushroom', 3], ['banana', 2], ['triple-mushroom', 1]];
  } else {
    table = [['red-shell', 3], ['triple-mushroom', 3], ['mushroom', 2], ['star', 2], ['lightning', 1]];
  }
  let sum = 0;
  table.forEach(e => sum += e[1]);
  let roll = Math.random() * sum;
  for (const [item, w] of table) {
    roll -= w;
    if (roll <= 0) return item;
  }
  return 'mushroom';
}

class ItemBoxManager {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.boxes = [];

    const tex = this.makeQuestionTexture();
    const mat = new THREE.MeshLambertMaterial({
      map: tex, transparent: true, opacity: 0.85,
      emissive: 0x554400, emissiveIntensity: 0.5,
    });
    const geo = new THREE.BoxGeometry(1.7, 1.7, 1.7);

    // Rows of boxes at several points around the lap
    const rows = [120, 320, 530, 690];
    rows.forEach(idx => {
      [-7, 0, 7].forEach(off => {
        const s = track.samples[idx];
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(s.pos.x + s.normal.x * off, 1.3, s.pos.z + s.normal.z * off);
        mesh.castShadow = true;
        scene.add(mesh);
        this.boxes.push({ mesh, active: true, respawnT: 0, basePos: mesh.position.clone() });
      });
    });
  }

  makeQuestionTexture() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, '#ffdd55');
    grad.addColorStop(0.5, '#ff9933');
    grad.addColorStop(1, '#ffdd55');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#aa6600';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 120, 120);
    g.fillStyle = '#fff';
    g.font = 'bold 84px Trebuchet MS';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('?', 64, 70);
    return new THREE.CanvasTexture(cv);
  }

  update(dt, karts, totalKarts, onPickup) {
    const t = performance.now() / 1000;
    for (const box of this.boxes) {
      if (!box.active) {
        box.respawnT -= dt;
        if (box.respawnT <= 0) {
          box.active = true;
          box.mesh.visible = true;
        }
        continue;
      }
      box.mesh.rotation.y = t * 1.6;
      box.mesh.rotation.x = t * 0.9;
      box.mesh.position.y = box.basePos.y + Math.sin(t * 2 + box.basePos.x) * 0.18;

      for (const kart of karts) {
        if (kart.item || kart.itemRouletteT > 0 || kart.finished) continue;
        const dx = kart.pos.x - box.mesh.position.x;
        const dz = kart.pos.z - box.mesh.position.z;
        if (dx * dx + dz * dz < 4.5) {
          box.active = false;
          box.mesh.visible = false;
          box.respawnT = 3;
          kart.itemRouletteT = 1.4; // roulette duration; item assigned when it ends
          if (onPickup) onPickup(kart);
          break;
        }
      }
    }
  }
}

class ProjectileManager {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.projectiles = [];

    this.greenGeo = new THREE.SphereGeometry(0.65, 12, 10);
    this.greenMat = new THREE.MeshLambertMaterial({ color: 0x2faa2f });
    this.redMat = new THREE.MeshLambertMaterial({ color: 0xd62b1f });
    this.shellRimMat = new THREE.MeshLambertMaterial({ color: 0xf5f0dc });
    this.bananaMat = new THREE.MeshLambertMaterial({ color: 0xffe135 });
  }

  makeShellMesh(red) {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(this.greenGeo, red ? this.redMat : this.greenMat);
    shell.scale.y = 0.75;
    shell.castShadow = true;
    group.add(shell);
    const rim = new THREE.Mesh(new THREE.SphereGeometry(0.66, 12, 6, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), this.shellRimMat);
    rim.scale.y = 0.75;
    group.add(rim);
    return group;
  }

  makeBananaMesh() {
    const group = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = (i / 3) * Math.PI * 0.8 - Math.PI * 0.4;
      const seg = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), this.bananaMat);
      seg.position.set(Math.sin(a) * 0.45, 0.3 + Math.cos(a) * 0.35, 0);
      group.add(seg);
    }
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5),
      new THREE.MeshLambertMaterial({ color: 0x6b4a1f }));
    tip.position.set(0.42, 0.62, 0);
    group.add(tip);
    return group;
  }

  throwGreenShell(owner) {
    const mesh = this.makeShellMesh(false);
    const dir = owner.heading;
    mesh.position.set(
      owner.pos.x + Math.sin(dir) * 2.6, 0.65,
      owner.pos.z + Math.cos(dir) * 2.6
    );
    this.scene.add(mesh);
    this.projectiles.push({
      kind: 'green-shell', mesh, owner,
      vx: Math.sin(dir) * 55, vz: Math.cos(dir) * 55,
      life: 6, sampleIdx: owner.sampleIdx, graceT: 0.35,
    });
  }

  throwRedShell(owner, target) {
    const mesh = this.makeShellMesh(true);
    const dir = owner.heading;
    mesh.position.set(
      owner.pos.x + Math.sin(dir) * 2.6, 0.65,
      owner.pos.z + Math.cos(dir) * 2.6
    );
    this.scene.add(mesh);
    this.projectiles.push({
      kind: 'red-shell', mesh, owner, target,
      vx: Math.sin(dir) * 52, vz: Math.cos(dir) * 52,
      life: 9, sampleIdx: owner.sampleIdx, graceT: 0.35,
    });
  }

  dropBanana(owner) {
    const mesh = this.makeBananaMesh();
    const dir = owner.heading;
    mesh.position.set(
      owner.pos.x - Math.sin(dir) * 3.2, 0,
      owner.pos.z - Math.cos(dir) * 3.2
    );
    mesh.rotation.y = Math.random() * Math.PI;
    this.scene.add(mesh);
    this.projectiles.push({ kind: 'banana', mesh, owner, life: 45, graceT: 0.8 });
  }

  update(dt, karts) {
    for (let p = this.projectiles.length - 1; p >= 0; p--) {
      const proj = this.projectiles[p];
      proj.life -= dt;
      if (proj.graceT > 0) proj.graceT -= dt;
      if (proj.life <= 0) { this.remove(p); continue; }

      if (proj.kind === 'green-shell' || proj.kind === 'red-shell') {
        if (proj.kind === 'red-shell' && proj.target && !proj.target.finished) {
          // home along the track toward the target
          const tdx = proj.target.pos.x - proj.mesh.position.x;
          const tdz = proj.target.pos.z - proj.mesh.position.z;
          const dist = Math.sqrt(tdx * tdx + tdz * tdz);
          const sp = 52;
          if (dist > 1) {
            const want = Math.atan2(tdx, tdz);
            const cur = Math.atan2(proj.vx, proj.vz);
            const a = lerpAngle(cur, want, Math.min(1, 4.5 * dt));
            proj.vx = Math.sin(a) * sp;
            proj.vz = Math.cos(a) * sp;
          }
        }
        proj.mesh.position.x += proj.vx * dt;
        proj.mesh.position.z += proj.vz * dt;
        proj.mesh.rotation.y += 10 * dt;

        // bounce off the track walls
        proj.sampleIdx = this.track.nearestSample(proj.mesh.position, proj.sampleIdx);
        const lat = this.track.lateralAt(proj.mesh.position, proj.sampleIdx);
        const lim = this.track.wallLateral - 0.5;
        if (Math.abs(lat) > lim) {
          const s = this.track.samples[proj.sampleIdx];
          const over = Math.abs(lat) - lim;
          proj.mesh.position.x -= s.normal.x * Math.sign(lat) * over * 2;
          proj.mesh.position.z -= s.normal.z * Math.sign(lat) * over * 2;
          // reflect velocity around the wall normal
          const nx = s.normal.x * Math.sign(lat), nz = s.normal.z * Math.sign(lat);
          const dot = proj.vx * nx + proj.vz * nz;
          proj.vx -= 2 * dot * nx;
          proj.vz -= 2 * dot * nz;
          if (proj.kind === 'red-shell') { this.remove(p); continue; }
        }
      } else if (proj.kind === 'banana') {
        proj.mesh.rotation.y += 0.5 * dt;
      }

      // kart collisions
      let hit = false;
      for (const kart of karts) {
        if (kart === proj.owner && proj.graceT > 0) continue;
        const dx = kart.pos.x - proj.mesh.position.x;
        const dz = kart.pos.z - proj.mesh.position.z;
        if (dx * dx + dz * dz < (kart.radius + 0.7) * (kart.radius + 0.7)) {
          if (kart.starT > 0) { hit = true; break; } // star destroys it
          if (kart.spinOut()) {
            kart.speed *= 0.25;
            if (kart.isPlayer) gameAudio.bonk();
          }
          hit = true;
          break;
        }
      }
      if (hit) this.remove(p);
    }
  }

  remove(i) {
    this.scene.remove(this.projectiles[i].mesh);
    this.projectiles.splice(i, 1);
  }

  clear() {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
  }
}

// Use the item a kart is holding. `karts` is the full field, sorted access via rank.
function useItem(kart, karts, projectiles, audio) {
  if (kart.itemRouletteT > 0) return;

  // triple mushroom charges bypass the item slot
  if (!kart.item && kart.mushroomCharges > 0) {
    kart.mushroomCharges--;
    kart.applyBoost(1.4);
    return;
  }
  if (!kart.item) return;
  const item = kart.item;
  kart.item = null;

  switch (item) {
    case 'mushroom':
      kart.applyBoost(1.4);
      break;
    case 'triple-mushroom':
      kart.mushroomCharges = 3;
      kart.mushroomCharges--;
      kart.applyBoost(1.4);
      break;
    case 'green-shell':
      projectiles.throwGreenShell(kart);
      if (kart.isPlayer) audio.shellThrow();
      break;
    case 'red-shell': {
      // target: kart directly ahead in the standings
      let target = null;
      for (const other of karts) {
        if (other === kart || other.finished) continue;
        if (other.rank === kart.rank - 1) { target = other; break; }
      }
      if (!target) {
        // leading: fire it straight ahead like a green shell
        for (const other of karts) {
          if (other !== kart && !other.finished && (!target || other.rank < target.rank)) target = other;
        }
      }
      projectiles.throwRedShell(kart, target);
      if (kart.isPlayer) audio.shellThrow();
      break;
    }
    case 'banana':
      projectiles.dropBanana(kart);
      break;
    case 'star':
      kart.starT = 7.5;
      kart.shrinkT = 0;
      kart.mesh.scale.setScalar(1);
      if (kart.isPlayer) audio.star();
      break;
    case 'lightning':
      for (const other of karts) {
        if (other === kart || other.finished) continue;
        other.struckByLightning();
      }
      audio.lightning();
      if (window.gameFlashLightning) window.gameFlashLightning();
      break;
  }
}
