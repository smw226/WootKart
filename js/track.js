// Track: closed Catmull-Rom circuit, road mesh, scenery and progress sampling.
class Track {
  constructor(scene) {
    this.scene = scene;
    this.roadHalfWidth = 13;
    this.wallLateral = 24; // hard outer limit either side of centerline
    this.numSamples = 800;

    const ctrl = [
      [-170, 160], [-30, 185], [110, 175], [200, 110],
      [220, -10], [150, -100], [40, -120], [-40, -200],
      [-150, -230], [-230, -150], [-230, 0], [-220, 90],
    ];
    this.curve = new THREE.CatmullRomCurve3(
      ctrl.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'catmullrom', 0.5
    );

    // Pre-sample positions + tangents for physics / AI / ranking.
    this.samples = [];
    for (let i = 0; i < this.numSamples; i++) {
      const t = i / this.numSamples;
      const pos = this.curve.getPointAt(t);
      const tan = this.curve.getTangentAt(t).normalize();
      this.samples.push({ pos, tan, normal: new THREE.Vector3(-tan.z, 0, tan.x) });
    }

    this.buildGround();
    this.buildRoad();
    this.buildStartLine();
    this.buildGate();
    this.buildScenery();
  }

  // Nearest sample index, searching a window around `hint` (wraps).
  nearestSample(pos, hint) {
    const N = this.numSamples;
    const win = 40;
    let best = hint, bestD = Infinity;
    for (let o = -win; o <= win; o++) {
      const i = ((hint + o) % N + N) % N;
      const s = this.samples[i];
      const dx = pos.x - s.pos.x, dz = pos.z - s.pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  // Signed lateral offset from centerline at sample i (+ = left of travel dir).
  lateralAt(pos, i) {
    const s = this.samples[i];
    const dx = pos.x - s.pos.x, dz = pos.z - s.pos.z;
    return dx * s.normal.x + dz * s.normal.z;
  }

  buildGround() {
    const geo = new THREE.PlaneGeometry(1400, 1400);
    const mat = new THREE.MeshLambertMaterial({ color: 0x52b04a });
    const ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  buildRoad() {
    const N = this.numSamples;
    const hw = this.roadHalfWidth;
    const positions = [], colors = [], indices = [];
    const asphaltA = new THREE.Color(0x4a4a52);
    const asphaltB = new THREE.Color(0x55555e);
    const curbR = new THREE.Color(0xd62b1f);
    const curbW = new THREE.Color(0xf2f2f2);

    // 6 verts per ring: outer-curb-L, road-L, mid, road-R, curb edges
    const offs = [-(hw + 1.6), -hw, 0, hw, hw + 1.6];
    for (let i = 0; i <= N; i++) {
      const s = this.samples[i % N];
      const band = Math.floor(i / 8) % 2 ? asphaltA : asphaltB;
      const curb = Math.floor(i / 4) % 2 ? curbR : curbW;
      for (let j = 0; j < offs.length; j++) {
        positions.push(
          s.pos.x + s.normal.x * offs[j], 0.01,
          s.pos.z + s.normal.z * offs[j]
        );
        const isCurb = (j === 0 || j === offs.length - 1);
        const c = isCurb ? curb : band;
        colors.push(c.r, c.g, c.b);
      }
    }
    const ring = offs.length;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < ring - 1; j++) {
        const a = i * ring + j, b = a + 1, c = a + ring, d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const road = new THREE.Mesh(geo, mat);
    road.receiveShadow = true;
    this.scene.add(road);

    // Dashed center line
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xe8e8e8 });
    const dashGeo = new THREE.PlaneGeometry(0.5, 3.2);
    for (let i = 0; i < N; i += 16) {
      const s = this.samples[i];
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.rotation.z = -Math.atan2(s.tan.x, s.tan.z);
      dash.position.set(s.pos.x, 0.02, s.pos.z);
      this.scene.add(dash);
    }
  }

  buildStartLine() {
    const size = 64;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const sq = size / 8;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 ? '#111' : '#eee';
        g.fillRect(x * sq, y * sq, sq, sq);
      }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 1);
    const s = this.samples[0];
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(this.roadHalfWidth * 2, 4),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.rotation.z = -Math.atan2(s.tan.x, s.tan.z);
    plane.position.set(s.pos.x, 0.03, s.pos.z);
    this.scene.add(plane);
  }

  buildGate() {
    const s = this.samples[0];
    const hw = this.roadHalfWidth + 2;
    const postGeo = new THREE.CylinderGeometry(0.6, 0.6, 10, 10);
    const postMat = new THREE.MeshLambertMaterial({ color: 0xcccccc });
    const posts = new THREE.Group();
    [-hw, hw].forEach(off => {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(off, 5, 0);
      post.castShadow = true;
      posts.add(post);
    });
    // Banner text
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 64;
    const g = cv.getContext('2d');
    g.fillStyle = '#d62b1f'; g.fillRect(0, 0, 512, 64);
    g.fillStyle = '#fff'; g.font = 'bold italic 44px Trebuchet MS';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SUNSHINE CIRCUIT', 256, 34);
    const tex = new THREE.CanvasTexture(cv);
    const bGroup = new THREE.Group();
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(hw * 2 + 1.2, 2.4, 1),
      new THREE.MeshLambertMaterial({ color: 0xd62b1f })
    );
    bar.position.y = 10.5;
    bGroup.add(bar);
    const txt = new THREE.Mesh(
      new THREE.PlaneGeometry(hw * 2, 2.2),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    txt.position.set(0, 10.5, 0.55);
    bGroup.add(txt);
    const txt2 = txt.clone();
    txt2.position.z = -0.55;
    txt2.rotation.y = Math.PI;
    bGroup.add(txt2);
    bGroup.add(posts);
    bGroup.position.set(s.pos.x, 0, s.pos.z);
    bGroup.rotation.y = Math.atan2(s.tan.x, s.tan.z);
    this.scene.add(bGroup);
  }

  buildScenery() {
    // Trees: random, kept off the track.
    const trunkGeo = new THREE.CylinderGeometry(0.5, 0.7, 3, 8);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a4a1f });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x2e8b2e });
    const leafMat2 = new THREE.MeshLambertMaterial({ color: 0x3da53d });
    const rng = mulberry32(1234);
    let placed = 0, tries = 0;
    while (placed < 120 && tries < 2000) {
      tries++;
      const x = (rng() - 0.5) * 900;
      const z = (rng() - 0.5) * 900 - 30;
      let ok = true;
      for (let i = 0; i < this.numSamples; i += 8) {
        const s = this.samples[i];
        const dx = x - s.pos.x, dz = z - s.pos.z;
        if (dx * dx + dz * dz < 38 * 38) { ok = false; break; }
      }
      if (!ok) continue;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.5;
      trunk.castShadow = true;
      tree.add(trunk);
      const tiers = 2 + Math.floor(rng() * 2);
      for (let k = 0; k < tiers; k++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(2.6 - k * 0.6, 3, 8),
          k % 2 ? leafMat2 : leafMat
        );
        cone.position.y = 3.6 + k * 1.7;
        cone.castShadow = true;
        tree.add(cone);
      }
      const sc = 0.8 + rng() * 1.4;
      tree.scale.set(sc, sc, sc);
      tree.position.set(x, 0, z);
      this.scene.add(tree);
      placed++;
    }

    // Clouds
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    for (let i = 0; i < 14; i++) {
      const cloud = new THREE.Group();
      const blobs = 3 + Math.floor(rng() * 3);
      for (let b = 0; b < blobs; b++) {
        const blob = new THREE.Mesh(new THREE.SphereGeometry(5 + rng() * 5, 8, 6), cloudMat);
        blob.position.set((b - blobs / 2) * 7, rng() * 2, rng() * 4);
        cloud.add(blob);
      }
      cloud.position.set((rng() - 0.5) * 1000, 70 + rng() * 40, (rng() - 0.5) * 1000);
      this.scene.add(cloud);
    }

    // Tyre-stack markers on outside of tight corners
    const tyreGeo = new THREE.TorusGeometry(1.1, 0.45, 8, 14);
    const tyreMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
    for (let i = 0; i < this.numSamples; i += 5) {
      const s = this.samples[i];
      const next = this.samples[(i + 12) % this.numSamples];
      const turn = Math.abs(s.tan.x * next.tan.z - s.tan.z * next.tan.x);
      if (turn > 0.28) {
        const side = (s.tan.x * next.tan.z - s.tan.z * next.tan.x) > 0 ? -1 : 1;
        const off = (this.roadHalfWidth + 4) * side;
        const tyre = new THREE.Mesh(tyreGeo, tyreMat);
        tyre.rotation.x = Math.PI / 2;
        tyre.position.set(s.pos.x + s.normal.x * off, 0.5, s.pos.z + s.normal.z * off);
        tyre.castShadow = true;
        this.scene.add(tyre);
      }
    }
  }
}

function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
