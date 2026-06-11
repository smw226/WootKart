// HUD: position, lap, timer, item slot, speed, boost meter and minimap.
class HUD {
  constructor(track) {
    this.track = track;
    this.el = {
      hud: document.getElementById('hud'),
      posNum: document.getElementById('position-num'),
      posSuffix: document.getElementById('position-suffix'),
      lapNum: document.getElementById('lap-num'),
      timer: document.getElementById('timer-display'),
      itemSlot: document.getElementById('item-slot'),
      itemIcon: document.getElementById('item-icon'),
      speedNum: document.getElementById('speed-num'),
      boostFill: document.getElementById('boost-fill'),
      wrongWay: document.getElementById('wrong-way'),
      toast: document.getElementById('event-toast'),
      countdown: document.getElementById('countdown'),
    };
    this.minimap = document.getElementById('minimap');
    this.mmCtx = this.minimap.getContext('2d');
    this.toastT = 0;
    this.computeMinimapTransform();
    this.renderTrackPath();
  }

  computeMinimapTransform() {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const s of this.track.samples) {
      minX = Math.min(minX, s.pos.x); maxX = Math.max(maxX, s.pos.x);
      minZ = Math.min(minZ, s.pos.z); maxZ = Math.max(maxZ, s.pos.z);
    }
    const pad = 16;
    const w = this.minimap.width - pad * 2;
    const h = this.minimap.height - pad * 2;
    const scale = Math.min(w / (maxX - minX), h / (maxZ - minZ));
    this.mm = { minX, minZ, scale, pad,
      offX: pad + (w - (maxX - minX) * scale) / 2,
      offZ: pad + (h - (maxZ - minZ) * scale) / 2 };
  }

  mapPt(x, z) {
    return [
      this.mm.offX + (x - this.mm.minX) * this.mm.scale,
      this.mm.offZ + (z - this.mm.minZ) * this.mm.scale,
    ];
  }

  renderTrackPath() {
    // Pre-render static track outline to an offscreen canvas.
    this.trackLayer = document.createElement('canvas');
    this.trackLayer.width = this.minimap.width;
    this.trackLayer.height = this.minimap.height;
    const g = this.trackLayer.getContext('2d');
    g.clearRect(0, 0, this.trackLayer.width, this.trackLayer.height);
    g.beginPath();
    this.track.samples.forEach((s, i) => {
      const [x, y] = this.mapPt(s.pos.x, s.pos.z);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.closePath();
    g.strokeStyle = 'rgba(0,0,0,.55)';
    g.lineWidth = 11;
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.9)';
    g.lineWidth = 7;
    g.stroke();
    // start line marker
    const s0 = this.track.samples[0];
    const [sx, sy] = this.mapPt(s0.pos.x, s0.pos.z);
    g.fillStyle = '#ffd400';
    g.fillRect(sx - 4, sy - 4, 8, 8);
  }

  show() { this.el.hud.classList.remove('hidden'); }
  hide() { this.el.hud.classList.add('hidden'); }

  toast(msg, dur) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.remove('hidden');
    this.toastT = dur || 2;
  }

  ordinalSuffix(n) {
    if (n === 1) return 'st';
    if (n === 2) return 'nd';
    if (n === 3) return 'rd';
    return 'th';
  }

  formatTime(t) {
    if (!isFinite(t)) return "-'--\"--";
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    const cs = Math.floor((t * 100) % 100);
    return `${m}'${String(s).padStart(2, '0')}"${String(cs).padStart(2, '0')}`;
  }

  update(dt, player, karts, raceTime) {
    this.el.posNum.textContent = player.rank;
    this.el.posSuffix.textContent = this.ordinalSuffix(player.rank);
    this.el.lapNum.textContent = Math.min(player.lap, 3);
    this.el.timer.textContent = this.formatTime(raceTime);
    this.el.speedNum.textContent = Math.round(Math.abs(player.speed) * 3.2);

    // item slot
    if (player.itemRouletteT > 0) {
      this.el.itemSlot.classList.add('spinning');
      const i = Math.floor(performance.now() / 90) % ITEM_TYPES.length;
      this.el.itemIcon.textContent = ITEM_ICONS[ITEM_TYPES[i]];
    } else {
      this.el.itemSlot.classList.remove('spinning');
      if (player.item) this.el.itemIcon.textContent = ITEM_ICONS[player.item];
      else if (player.mushroomCharges > 0) this.el.itemIcon.textContent = ITEM_ICONS['mushroom'] + '\u00D7' + player.mushroomCharges;
      else this.el.itemIcon.textContent = '';
    }

    // drift charge meter
    if (player.drifting) {
      const pct = Math.min(100, (player.driftCharge / KART.MT_STAGE2) * 100);
      this.el.boostFill.style.width = pct + '%';
      this.el.boostFill.style.background = player.mtStage === 2 ? '#ff9c2e' : (player.mtStage === 1 ? '#4ad0ff' : '#cfcfcf');
    } else if (player.boostT > 0) {
      this.el.boostFill.style.width = '100%';
      this.el.boostFill.style.background = '#ffd400';
    } else {
      this.el.boostFill.style.width = '0%';
    }

    // wrong way
    this.el.wrongWay.classList.toggle('hidden', player.wrongWayT < 0.8);

    // toast
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.el.toast.classList.add('hidden');
    }

    this.drawMinimap(player, karts);
  }

  drawMinimap(player, karts) {
    const g = this.mmCtx;
    g.clearRect(0, 0, this.minimap.width, this.minimap.height);
    g.drawImage(this.trackLayer, 0, 0);
    // AI dots first, player on top
    for (const kart of karts) {
      if (kart === player) continue;
      const [x, y] = this.mapPt(kart.pos.x, kart.pos.z);
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.fillStyle = '#' + kart.color.toString(16).padStart(6, '0');
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,.6)';
      g.lineWidth = 1;
      g.stroke();
    }
    const [px, py] = this.mapPt(player.pos.x, player.pos.z);
    g.beginPath();
    g.arc(px, py, 6, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.beginPath();
    g.arc(px, py, 4, 0, Math.PI * 2);
    g.fillStyle = '#d62b1f';
    g.fill();
  }

  showCountdown(text, isGo) {
    this.el.countdown.textContent = text;
    this.el.countdown.classList.remove('hidden');
    this.el.countdown.classList.toggle('go', !!isGo);
  }
  hideCountdown() { this.el.countdown.classList.add('hidden'); }
}
