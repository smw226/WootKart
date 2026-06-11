// AI driver: follows the racing line with per-driver personality and gentle rubber-banding.
class AIController {
  constructor(kart, track, skill) {
    this.kart = kart;
    this.track = track;
    this.skill = skill;                       // 0..1
    this.lineOffset = (Math.random() - 0.5) * 9; // preferred lateral position
    this.offsetTimer = 0;
    this.itemDelay = 0;
    this.steerSmooth = 0;
  }

  update(dt, playerKart, karts, projectiles) {
    const kart = this.kart;
    const track = this.track;
    const N = track.numSamples;

    // wander between racing lines now and then
    this.offsetTimer -= dt;
    if (this.offsetTimer <= 0) {
      this.offsetTimer = 4 + Math.random() * 5;
      this.lineOffset = (Math.random() - 0.5) * 9;
    }

    // look ahead further at higher speed
    const lookahead = 14 + Math.floor(kart.speed * 0.55);
    const ti = (kart.sampleIdx + lookahead) % N;
    const s = track.samples[ti];
    const targetX = s.pos.x + s.normal.x * this.lineOffset;
    const targetZ = s.pos.z + s.normal.z * this.lineOffset;

    const dx = targetX - kart.pos.x;
    const dz = targetZ - kart.pos.z;
    const wantHeading = Math.atan2(dx, dz);
    let diff = wantHeading - kart.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    let steer = THREE.MathUtils.clamp(diff * 2.2, -1, 1);
    this.steerSmooth = THREE.MathUtils.lerp(this.steerSmooth, steer, Math.min(1, 8 * dt));
    steer = this.steerSmooth;

    // slow down for sharp corners ahead
    const far = track.samples[(kart.sampleIdx + 40) % N];
    const near = track.samples[kart.sampleIdx];
    const turnSeverity = 1 - (near.tan.x * far.tan.x + near.tan.z * far.tan.z);
    let throttle = 1;
    if (turnSeverity > 0.5 && kart.speed > 26) throttle = 0.25;
    else if (turnSeverity > 0.25 && kart.speed > 32) throttle = 0.6;

    // rubber-banding: trail the player -> faster, lead the player -> slower
    const progressDelta = kart.totalProgress - playerKart.totalProgress;
    let band = 1;
    if (progressDelta < -120) band = 1.14;
    else if (progressDelta < -40) band = 1.07;
    else if (progressDelta > 160) band = 0.88;
    else if (progressDelta > 60) band = 0.95;
    const skillSpeed = 0.86 + this.skill * 0.16;
    kart.aiSpeedFactor = band * skillSpeed; // consumed in main loop speed cap

    // avoid bananas / shells just ahead
    for (const proj of projectiles.projectiles) {
      if (proj.kind !== 'banana') continue;
      const pdx = proj.mesh.position.x - kart.pos.x;
      const pdz = proj.mesh.position.z - kart.pos.z;
      const d2 = pdx * pdx + pdz * pdz;
      if (d2 < 220) {
        const fwd = Math.sin(kart.heading) * pdx + Math.cos(kart.heading) * pdz;
        if (fwd > 0) {
          const side = Math.cos(kart.heading) * pdx - Math.sin(kart.heading) * pdz;
          steer += side > 0 ? -0.7 : 0.7;
          steer = THREE.MathUtils.clamp(steer, -1, 1);
        }
      }
    }

    // use items
    this.itemDelay -= dt;
    if ((kart.item || kart.mushroomCharges > 0) && this.itemDelay <= 0 && kart.itemRouletteT <= 0) {
      let use = false;
      const item = kart.item;
      if (item === 'mushroom' || item === 'triple-mushroom' || (!item && kart.mushroomCharges > 0)) {
        use = turnSeverity < 0.15; // boost on straights
      } else if (item === 'green-shell' || item === 'red-shell') {
        use = kart.rank > 1 && Math.random() < 0.5;
      } else if (item === 'banana') {
        use = Math.random() < 0.3;
      } else if (item === 'star' || item === 'lightning') {
        use = true;
      }
      if (use) {
        useItem(kart, karts, projectiles, gameAudio);
        this.itemDelay = 1.5 + Math.random() * 3;
      } else {
        this.itemDelay = 0.8;
      }
    }

    return { throttle, steer, drift: false, hopPressed: false };
  }
}
