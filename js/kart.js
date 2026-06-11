// Kart: low-poly model + arcade driving physics (drift, mini-turbo, boosts, status effects).

const KART = {
  MAX_SPEED: 38,
  ACCEL: 26,
  BRAKE: 45,
  REVERSE_MAX: -10,
  FRICTION: 14,
  OFFROAD_FACTOR: 0.45,
  TURN_RATE: 1.75,
  DRIFT_TURN_BONUS: 1.45,
  DRIFT_MIN_SPEED: 14,
  MT_STAGE1: 1.1,   // seconds of drifting for blue sparks
  MT_STAGE2: 2.3,   // orange sparks
  BOOST_SPEED: 1.38, // multiplier while boosting
};

function buildKartMesh(bodyColor, capColor) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const bodyMat = new THREE.MeshLambertMaterial({ color: bodyColor });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x222228 });
  const greyMat = new THREE.MeshLambertMaterial({ color: 0x8a8a92 });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xf0c8a0 });
  const capMat = new THREE.MeshLambertMaterial({ color: capColor || bodyColor });

  // chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 2.7), bodyMat);
  chassis.position.y = 0.55;
  chassis.castShadow = true;
  body.add(chassis);

  // nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.1, 4), bodyMat);
  nose.rotation.x = -Math.PI / 2;
  nose.rotation.y = Math.PI / 4;
  nose.position.set(0, 0.55, 1.85);
  nose.castShadow = true;
  body.add(nose);

  // seat back
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.3), darkMat);
  seat.position.set(0, 1.0, -0.8);
  body.add(seat);

  // steering wheel
  const wheelCol = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5), greyMat);
  wheelCol.rotation.x = Math.PI / 3.2;
  wheelCol.position.set(0, 1.0, 0.45);
  body.add(wheelCol);
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 6, 12), darkMat);
  steer.rotation.x = Math.PI / 3.2;
  steer.position.set(0, 1.18, 0.34);
  body.add(steer);

  // driver: torso, head, cap
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, 0.5), bodyMat);
  torso.position.set(0, 1.25, -0.35);
  torso.castShadow = true;
  body.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), skinMat);
  head.position.set(0, 1.85, -0.35);
  head.castShadow = true;
  body.add(head);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
  cap.position.set(0, 1.9, -0.35);
  body.add(cap);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 10, 1, false, 0, Math.PI), capMat);
  brim.position.set(0, 1.93, -0.05);
  body.add(brim);

  // exhaust pipes
  [-0.45, 0.45].forEach(x => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 8), greyMat);
    pipe.position.set(x, 0.95, -1.45);
    pipe.rotation.x = -0.35;
    body.add(pipe);
  });

  // wheels (stored for spin animation)
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.4, 12);
  const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.42, 8);
  const hubMat = new THREE.MeshLambertMaterial({ color: 0xdddddd });
  [[-0.95, 0.42, 1.0], [0.95, 0.42, 1.0], [-0.95, 0.42, -1.0], [0.95, 0.42, -1.0]].forEach(p => {
    const w = new THREE.Group();
    const tyre = new THREE.Mesh(wheelGeo, darkMat);
    tyre.rotation.z = Math.PI / 2;
    tyre.castShadow = true;
    w.add(tyre);
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.rotation.z = Math.PI / 2;
    w.add(hub);
    w.position.set(p[0], p[1], p[2]);
    body.add(w);
    wheels.push(w);
  });

  group.userData.body = body;
  group.userData.wheels = wheels;
  group.userData.bodyMat = bodyMat;
  group.userData.capMat = capMat;
  return group;
}

class Kart {
  constructor(scene, track, opts) {
    this.scene = scene;
    this.track = track;
    this.name = opts.name;
    this.color = opts.color;
    this.capColorCache = opts.capColor || opts.color;
    this.isPlayer = !!opts.isPlayer;

    this.mesh = buildKartMesh(opts.color, opts.capColor);
    scene.add(this.mesh);

    // physics state
    this.pos = new THREE.Vector3();
    this.heading = 0;     // facing angle (radians, around Y)
    this.velAngle = 0;    // direction of travel
    this.speed = 0;
    this.steer = 0;

    // drift
    this.drifting = false;
    this.driftDir = 0;
    this.driftCharge = 0;
    this.mtStage = 0;
    this.hopT = -1;

    // status timers
    this.boostT = 0;
    this.spinT = 0;
    this.starT = 0;
    this.shrinkT = 0;
    this.stunT = 0;

    // race state
    this.item = null;
    this.itemRouletteT = 0;
    this.mushroomCharges = 0;
    this.lap = 1;
    this.sampleIdx = 0;
    this.passedHalf = false;
    this.totalProgress = 0;
    this.rank = 1;
    this.finished = false;
    this.finishTime = 0;
    this.lapStartTime = 0;
    this.bestLap = Infinity;
    this.wrongWayT = 0;

    this.radius = 1.5; // collision radius
  }

  placeOnGrid(slot) {
    const N = this.track.numSamples;
    const back = 12 + Math.floor(slot / 2) * 14; // samples behind the line
    const i = ((N - back) % N + N) % N;
    const s = this.track.samples[i];
    const side = (slot % 2 === 0 ? -1 : 1) * 5.5;
    this.pos.set(s.pos.x + s.normal.x * side, 0, s.pos.z + s.normal.z * side);
    this.heading = Math.atan2(s.tan.x, s.tan.z);
    this.velAngle = this.heading;
    this.speed = 0;
    this.sampleIdx = i;
    this.lap = 1;
    this.passedHalf = false;
    this.finished = false;
    this.item = null;
    this.mushroomCharges = 0;
    this.boostT = this.spinT = this.starT = this.shrinkT = this.stunT = 0;
    this.drifting = false;
    this.driftCharge = 0;
    this.mtStage = 0;
    this.updateMesh(0);
  }

  get effectiveMaxSpeed() {
    let max = KART.MAX_SPEED;
    if (!this.isPlayer && this.aiSpeedFactor) max *= this.aiSpeedFactor;
    if (this.boostT > 0 || this.starT > 0) max *= KART.BOOST_SPEED;
    if (this.shrinkT > 0) max *= 0.62;
    return max;
  }

  get isOffroad() {
    const lat = Math.abs(this.track.lateralAt(this.pos, this.sampleIdx));
    return lat > this.track.roadHalfWidth + 1.2;
  }

  // input: { throttle: -1..1, steer: -1..1, drift: bool, hopPressed: bool }
  update(dt, input, raceActive) {
    if (this.spinT > 0) {
      this.spinT -= dt;
      this.speed = Math.max(0, this.speed - KART.FRICTION * 2.4 * dt);
      input = { throttle: 0, steer: 0, drift: false, hopPressed: false };
    }
    if (this.stunT > 0) {
      this.stunT -= dt;
      this.speed = Math.max(0, this.speed - KART.FRICTION * 3 * dt);
      input = { throttle: 0, steer: 0, drift: false, hopPressed: false };
    }
    if (this.boostT > 0) this.boostT -= dt;
    if (this.starT > 0) this.starT -= dt;
    if (this.shrinkT > 0) {
      this.shrinkT -= dt;
      if (this.shrinkT <= 0) this.mesh.scale.setScalar(1);
    }
    if (!raceActive) input = { throttle: 0, steer: 0, drift: false, hopPressed: false };

    const offroad = this.isOffroad && this.boostT <= 0 && this.starT <= 0;
    let maxSpeed = this.effectiveMaxSpeed * (offroad ? KART.OFFROAD_FACTOR : 1);

    // throttle / brake
    if (this.boostT > 0) {
      this.speed = Math.min(maxSpeed, this.speed + KART.ACCEL * 2.2 * dt);
    } else if (input.throttle > 0) {
      this.speed += KART.ACCEL * input.throttle * dt;
      if (this.speed > maxSpeed) this.speed = Math.max(maxSpeed, this.speed - KART.FRICTION * 3 * dt);
    } else if (input.throttle < 0) {
      this.speed -= (this.speed > 0 ? KART.BRAKE : KART.ACCEL * 0.45) * dt;
      if (this.speed < KART.REVERSE_MAX) this.speed = KART.REVERSE_MAX;
    } else {
      const f = KART.FRICTION * dt;
      if (this.speed > 0) this.speed = Math.max(0, this.speed - f);
      else this.speed = Math.min(0, this.speed + f);
    }

    // --- drift ---
    const canDrift = this.speed > KART.DRIFT_MIN_SPEED;
    if (input.hopPressed && !this.drifting && canDrift && Math.abs(input.steer) > 0.15) {
      this.drifting = true;
      this.driftDir = Math.sign(input.steer);
      this.driftCharge = 0;
      this.mtStage = 0;
      this.hopT = 0;
      if (this.isPlayer) gameAudio.hop();
    }
    if (this.drifting) {
      if (!input.drift || !canDrift) {
        // release: mini-turbo payoff
        if (this.mtStage === 1) this.applyBoost(0.9);
        else if (this.mtStage === 2) this.applyBoost(1.6);
        this.drifting = false;
        this.driftCharge = 0;
        this.mtStage = 0;
      } else {
        this.driftCharge += dt * (0.6 + 0.7 * Math.abs(input.steer));
        const prev = this.mtStage;
        this.mtStage = this.driftCharge > KART.MT_STAGE2 ? 2 : (this.driftCharge > KART.MT_STAGE1 ? 1 : 0);
        if (this.mtStage !== prev && this.isPlayer) gameAudio.miniTurboCharge(this.mtStage);
      }
    }
    if (this.hopT >= 0) {
      this.hopT += dt;
      if (this.hopT > 0.32) this.hopT = -1;
    }

    // --- steering ---
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 16, 0, 1);
    let turn = input.steer * KART.TURN_RATE * speedFactor;
    if (this.drifting) {
      // drift forces turning toward driftDir, steering adjusts tightness
      const tight = 0.55 + 0.45 * (input.steer * this.driftDir > 0 ? Math.abs(input.steer) : 0.15);
      turn = this.driftDir * KART.TURN_RATE * KART.DRIFT_TURN_BONUS * tight * speedFactor;
    }
    if (this.speed < 0) turn = -turn;
    this.heading += turn * dt;

    // velocity direction lags heading (more while drifting = slide)
    const grip = this.drifting ? 3.2 : 10;
    this.velAngle = lerpAngle(this.velAngle, this.heading, Math.min(1, grip * dt));

    // integrate
    this.pos.x += Math.sin(this.velAngle) * this.speed * dt;
    this.pos.z += Math.cos(this.velAngle) * this.speed * dt;

    // --- track limits (invisible wall) ---
    this.sampleIdx = this.track.nearestSample(this.pos, this.sampleIdx);
    const lat = this.track.lateralAt(this.pos, this.sampleIdx);
    const lim = this.track.wallLateral;
    if (Math.abs(lat) > lim) {
      const s = this.track.samples[this.sampleIdx];
      const over = Math.abs(lat) - lim;
      this.pos.x -= s.normal.x * Math.sign(lat) * over;
      this.pos.z -= s.normal.z * Math.sign(lat) * over;
      this.speed *= 0.9;
    }

    this.updateProgress(raceActive);
    this.updateMesh(dt);
  }

  updateProgress(raceActive) {
    const N = this.track.numSamples;
    const i = this.sampleIdx;
    if (i > N * 0.45 && i < N * 0.55) this.passedHalf = true;

    const prevIdx = this._lastIdx === undefined ? i : this._lastIdx;
    // crossing start line forward
    if (prevIdx > N - 60 && i < 60 && this.passedHalf) {
      if (raceActive && !this.finished) {
        const now = performance.now() / 1000;
        const lapTime = now - this.lapStartTime;
        if (this.lap > 0 && lapTime < this.bestLap) this.bestLap = lapTime;
        this.lapStartTime = now;
        this.lap++;
        this.passedHalf = false;
        if (this.isPlayer && this.lap <= 3) gameAudio.lapBell();
      }
    } else if (prevIdx < 60 && i > N - 60) {
      // crossed backwards
      if (this.passedHalf === false && this.lap > 1) {
        this.lap--;
        this.passedHalf = true;
      }
    }
    this._lastIdx = i;

    // wrong-way detection (player only)
    const s = this.track.samples[i];
    const fwd = Math.sin(this.heading) * s.tan.x + Math.cos(this.heading) * s.tan.z;
    if (this.isPlayer && fwd < -0.3 && this.speed > 6) this.wrongWayT += 1 / 60;
    else this.wrongWayT = 0;

    this.totalProgress = (this.lap - 1) * N + i;
  }

  applyBoost(duration) {
    this.boostT = Math.max(this.boostT, duration);
    this.speed = Math.max(this.speed, this.effectiveMaxSpeed * 0.95);
    if (this.isPlayer) gameAudio.boost();
  }

  spinOut() {
    if (this.starT > 0 || this.spinT > 0) return false;
    this.spinT = 1.15;
    this.drifting = false;
    this.driftCharge = 0;
    this.mtStage = 0;
    if (this.isPlayer) gameAudio.spinOut();
    return true;
  }

  struckByLightning() {
    if (this.starT > 0) return;
    this.shrinkT = 5;
    this.mesh.scale.setScalar(0.55);
    this.spinT = Math.max(this.spinT, 0.8);
    this.speed *= 0.4;
  }

  updateMesh(dt) {
    this.mesh.position.copy(this.pos);
    let yaw = this.heading;

    // spin-out animation
    if (this.spinT > 0) yaw += this.spinT * Math.PI * 6;
    // drift body slide
    const body = this.mesh.userData.body;
    if (this.drifting) body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, this.driftDir * 0.5, 0.12);
    else body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, 0.15);
    // hop
    if (this.hopT >= 0) {
      const h = Math.sin((this.hopT / 0.32) * Math.PI) * 0.8;
      this.mesh.position.y = h;
    } else {
      this.mesh.position.y = 0;
    }
    this.mesh.rotation.y = yaw;

    // wheels spin
    const spin = this.speed * dt * 2.4;
    this.mesh.userData.wheels.forEach(w => { w.children[0].rotation.x += spin; w.children[1].rotation.x += spin; });

    // star rainbow flash
    if (this.starT > 0) {
      const hue = (performance.now() / 90) % 1;
      this.mesh.userData.bodyMat.color.setHSL(hue, 0.95, 0.6);
      this.mesh.userData.capMat.color.setHSL((hue + 0.3) % 1, 0.95, 0.6);
    } else {
      this.mesh.userData.bodyMat.color.set(this.color);
      this.mesh.userData.capMat.color.set(this.capColorCache || this.color);
    }
  }
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
