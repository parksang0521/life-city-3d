// =====================================================================
//  라이프 시티 3D — 월드 생성 (도시, 실내, 차량/사람 모델)
// =====================================================================
(function () {
  'use strict';
  const LC = (window.LC = window.LC || {});
  const C = CONFIG;
  const R = C.ROAD, B = C.BLOCK, T = B + R, N = C.GRID, W = N * T + R;
  LC.dims = { T, R, B, N, W };

  // ------------------------------------------------------------ helpers
  function rng(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  LC.rng = rng;

  function canvasTex(w, h, draw, srgb = true) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  LC.canvasTex = canvasTex;

  const matCache = {};
  function lambert(color) {
    const k = 'l' + color;
    if (!matCache[k]) matCache[k] = new THREE.MeshLambertMaterial({ color });
    return matCache[k];
  }
  function basic(color) {
    const k = 'b' + color;
    if (!matCache[k]) matCache[k] = new THREE.MeshBasicMaterial({ color });
    return matCache[k];
  }
  LC.lambert = lambert; LC.basic = basic;

  function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
  LC.box = box;

  // 라벨 스프라이트 (머리 위 말풍선 등)
  function makeLabel(text, opts = {}) {
    const bg = opts.bg || 'rgba(20,24,32,0.85)', fg = opts.fg || '#fff';
    const fs = 44;
    const tmp = document.createElement('canvas').getContext('2d');
    tmp.font = `bold ${fs}px "Malgun Gothic", sans-serif`;
    const tw = Math.ceil(tmp.measureText(text).width) + 40;
    const tex = canvasTex(tw, 72, (g, w, h) => {
      g.fillStyle = bg;
      roundRect(g, 0, 0, w, h, 18); g.fill();
      g.font = `bold ${fs}px "Malgun Gothic", "Segoe UI Emoji", sans-serif`;
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2 + 2);
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: opts.depthTest !== false, transparent: true }));
    const scale = opts.scale || 0.55;
    s.scale.set(tw / 72 * scale, scale, 1);
    s.renderOrder = 10;
    return s;
  }
  LC.makeLabel = makeLabel;
  function disposeLabel(s) { if (!s) return; s.material.map.dispose(); s.material.dispose(); if (s.parent) s.parent.remove(s); }
  LC.disposeLabel = disposeLabel;

  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  // ------------------------------------------------------------ facade textures
  const facades = {};
  function facade(color, glass) {
    const key = color + (glass ? 'g' : '');
    if (facades[key]) return facades[key];
    const r = rng(color.length * 977 + parseInt(color.slice(1), 16));
    const map = canvasTex(128, 128, (g) => {
      g.fillStyle = color; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        if (glass) { g.fillStyle = '#5b7896'; g.fillRect(i * 64 + 3, j * 64 + 6, 58, 54); g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(i * 64 + 3, j * 64 + 6, 58, 10); }
        else { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(i * 64 + 10, j * 64 + 14, 44, 38); g.fillStyle = '#2c3a4a'; g.fillRect(i * 64 + 12, j * 64 + 16, 40, 34); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(i * 64 + 12, j * 64 + 16, 40, 8); }
      }
    });
    const emis = canvasTex(128, 128, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        if (r() < 0.55) { g.fillStyle = r() < 0.5 ? '#ffd98a' : '#ffe9c0'; glass ? g.fillRect(i * 64 + 3, j * 64 + 6, 58, 54) : g.fillRect(i * 64 + 12, j * 64 + 16, 40, 34); }
      }
    });
    for (const t of [map, emis]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    const side = new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: emis, emissiveIntensity: 0 });
    facades[key] = side;
    LC.nightMats.push(side);
    return side;
  }
  LC.nightMats = [];

  function buildingGeo(w, h, d, tw = 6, th = 6) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) {
      const sx = f < 2 ? d / tw : w / tw;
      const sy = h / th;
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        if (f === 2 || f === 3) uv.setXY(i, 0, 0);
        else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(sx)), uv.getY(i) * Math.max(1, Math.round(sy)));
      }
    }
    return g;
  }
  function building(w, h, d, color, glass) {
    const side = facade(color, glass);
    const roof = lambert(0x6d6f73);
    const m = new THREE.Mesh(buildingGeo(w, h, d), [side, side, roof, roof, side, side]);
    return m;
  }

  function makeSign(text, bg, width) {
    const tex = canvasTex(512, 128, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = 60; g.font = `bold ${fs}px "Malgun Gothic", "Segoe UI Emoji", sans-serif`;
      while (g.measureText(text).width > w - 40 && fs > 24) { fs -= 4; g.font = `bold ${fs}px "Malgun Gothic", "Segoe UI Emoji", sans-serif`; }
      g.fillText(text, w / 2, h / 2 + 3);
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(width, width / 4), new THREE.MeshBasicMaterial({ map: tex }));
  }

  // ------------------------------------------------------------ 사람 / 차 모델
  const SKIN = [0xf1c9a5, 0xe0b48f, 0xc99a73, 0xa87a55];
  LC.makePerson = function (color, seed) {
    const g = new THREE.Group();
    const r = rng(seed || Math.floor(Math.random() * 1e6));
    const legs = box(0.36, 0.8, 0.22, lambert(0x2b2f3a)); legs.position.y = 0.4; g.add(legs);
    const body = box(0.46, 0.66, 0.26, lambert(color)); body.position.y = 1.13; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), lambert(SKIN[Math.floor(r() * SKIN.length)]));
    head.position.y = 1.62; g.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), lambert([0x2a1c12, 0x4a3020, 0x111111, 0x8a6a40][Math.floor(r() * 4)]));
    hair.position.y = 1.64; g.add(hair);
    g.userData.legs = legs;
    return g;
  };

  LC.makeCar = function (def, color) {
    const g = new THREE.Group();
    const L = def.len, Wd = def.wid, H = def.h || 1.45;
    const bodyMat = lambert(color || def.color);
    const glass = lambert(0x1c2633);
    const dark = lambert(0x161616);
    if (def.kind === 'fire') {
      const chassis = box(L, 1.9, Wd, bodyMat); chassis.position.set(-0.5, 1.45, 0); g.add(chassis);
      const cab = box(1.6, 1.0, Wd * 0.96, glass); cab.position.set(L / 2 - 0.9, 2.45, 0); g.add(cab);
      const cabRoof = box(1.7, 0.1, Wd, bodyMat); cabRoof.position.set(L / 2 - 0.9, 3.0, 0); g.add(cabRoof);
      const stripe = box(L * 0.98, 0.18, Wd + 0.02, basic(0xf3e9a0)); stripe.position.set(-0.5, 1.1, 0); g.add(stripe);
      for (const z of [-0.5, 0.5]) { const rail = box(L * 0.6, 0.12, 0.1, lambert(0xcfd2d6)); rail.position.set(-1.2, 2.55, z); g.add(rail); }
      for (let i = 0; i < 6; i++) { const rung = box(0.08, 0.08, 1.0, lambert(0xcfd2d6)); rung.position.set(-3.2 + i * 0.8, 2.55, 0); g.add(rung); }
    } else {
      const body = box(L, H * 0.42, Wd, bodyMat); body.position.y = 0.32 + H * 0.21; g.add(body);
      const cab = box(L * 0.5, H * 0.38, Wd * 0.92, glass); cab.position.set(-L * 0.06, 0.32 + H * 0.42 + H * 0.19, 0); g.add(cab);
      const roof = box(L * 0.46, 0.06, Wd * 0.9, bodyMat); roof.position.set(-L * 0.06, 0.32 + H * 0.8 + 0.03, 0); g.add(roof);
      if (def.kind === 'police') {
        const stripe = box(L * 1.002, 0.16, Wd + 0.02, basic(0x1d4fb8)); stripe.position.y = 0.32 + H * 0.25; g.add(stripe);
      }
    }
    // 바퀴
    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14);
    wheelGeo.rotateX(Math.PI / 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(wheelGeo, dark);
      w.position.set(sx * L * 0.32, 0.34, sz * (Wd / 2 - 0.08)); g.add(w);
    }
    // 라이트
    const hl = basic(0xfff4c0), tl = basic(0xd02020);
    for (const sz of [-1, 1]) {
      const a = box(0.06, 0.14, 0.32, hl); a.position.set(L / 2 + 0.01, def.kind === 'fire' ? 0.9 : 0.62, sz * Wd * 0.32); g.add(a);
      const b = box(0.06, 0.14, 0.3, tl); b.position.set(-L / 2 - 0.01 - (def.kind === 'fire' ? 0.5 : 0), def.kind === 'fire' ? 0.9 : 0.66, sz * Wd * 0.32); g.add(b);
    }
    // 경광등
    if (def.kind === 'police' || def.kind === 'fire') {
      const y = def.kind === 'fire' ? 3.12 : 0.32 + (def.h) * 0.8 + 0.12;
      const x = def.kind === 'fire' ? L / 2 - 0.9 : -L * 0.06;
      const red = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.45), new THREE.MeshBasicMaterial({ color: 0x551111 }));
      const blue = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.45), new THREE.MeshBasicMaterial({ color: 0x111155 }));
      red.position.set(x, y, -0.3); blue.position.set(x, y, 0.3);
      g.add(red, blue);
      g.userData.siren = [red, blue];
    }
    // 운전석 (1인칭용): 대시보드 + 핸들
    const eye = def.eye || 1.15;
    const dashX = def.kind === 'fire' ? L / 2 - 0.35 : L * 0.17;
    const dash = box(0.35, 0.22, Wd * 0.86, lambert(0x22252b)); dash.position.set(dashX, eye - 0.38, 0); g.add(dash);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.028, 6, 18), lambert(0x111111));
    wheel.position.set(dashX - 0.22, eye - 0.36, -Wd * 0.22); wheel.rotation.y = Math.PI / 2; wheel.rotation.x = 0.3;
    wheel.scale.setScalar(0.85);
    g.add(wheel);
    g.userData.eye = new THREE.Vector3(dashX - 0.95, eye, -Wd * 0.22);
    return g;
  };

  // ------------------------------------------------------------ 도시
  LC.buildWorld = function (scene) {
    const colliders = [], places = {}, generics = [];
    const r = rng(20261220);
    const city = new THREE.Group(); scene.add(city);

    // 바닥 (도시 밖은 잔디)
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(W + 1200, W + 1200), lambert(0x5d7a45));
    grass.rotation.x = -Math.PI / 2; grass.position.set(W / 2, -0.05, W / 2); city.add(grass);
    const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(W, W), lambert(0x3a3d42));
    asphalt.rotation.x = -Math.PI / 2; asphalt.position.set(W / 2, 0, W / 2); city.add(asphalt);

    const trees = [], benches = [];
    const sidewalkMat = lambert(0xb9b5ab), parkMat = lambert(0x5f9a4a), plazaMat = lambert(0xcac4b6);
    const facadeColors = ['#8a8f99', '#9a8b7a', '#7d8a7a', '#a39484', '#8790a8', '#94867f', '#b3a48c', '#6f7c88'];

    for (let row = 0; row < N; row++) for (let col = 0; col < N; col++) {
      const id = LAYOUT[row][col];
      const bx = col * T + R, bz = row * T + R;
      const sw = box(B, 0.15, B, sidewalkMat); sw.position.set(bx + B / 2, 0.075, bz + B / 2); city.add(sw);

      if (id === 'park') {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(B - 6, B - 6), parkMat);
        p.rotation.x = -Math.PI / 2; p.position.set(bx + B / 2, 0.16, bz + B / 2); city.add(p);
        const path1 = new THREE.Mesh(new THREE.PlaneGeometry(3, B - 6), plazaMat); path1.rotation.x = -Math.PI / 2; path1.position.set(bx + B / 2, 0.17, bz + B / 2); city.add(path1);
        const path2 = new THREE.Mesh(new THREE.PlaneGeometry(B - 6, 3), plazaMat); path2.rotation.x = -Math.PI / 2; path2.position.set(bx + B / 2, 0.17, bz + B / 2); city.add(path2);
        if (r() < 0.6) {
          const pond = new THREE.Mesh(new THREE.CircleGeometry(7 + r() * 3, 24), lambert(0x4a86b8));
          pond.rotation.x = -Math.PI / 2; pond.position.set(bx + 15 + r() * 6, 0.18, bz + 15 + r() * 6); city.add(pond);
        }
        for (let i = 0; i < 14; i++) {
          let x = bx + 5 + r() * (B - 10), z = bz + 5 + r() * (B - 10);
          if (Math.abs(x - (bx + B / 2)) < 3 || Math.abs(z - (bz + B / 2)) < 3) continue;
          trees.push([x, z, 0.8 + r() * 0.6]);
        }
        for (let i = 0; i < 4; i++) benches.push([bx + B / 2 + (i < 2 ? -3 : 3), bz + 12 + (i % 2) * 30]);
        continue;
      }
      if (id === 'generic') {
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          const w = 14 + r() * 10, d = 14 + r() * 10, h = 10 + r() * 38;
          const x = bx + 15 + i * 30 + (r() - 0.5) * (24 - w) * 0.8, z = bz + 15 + j * 30 + (r() - 0.5) * (24 - d) * 0.8;
          const m = building(w, h, d, facadeColors[Math.floor(r() * facadeColors.length)], r() < 0.2);
          m.position.set(x, h / 2, z); city.add(m);
          colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
          generics.push({ x, z, w, d, h });
        }
        continue;
      }

      // ---- 장소 건물 ----
      const def = PLACES[id];
      const w = def.w, d = def.d, h = def.h;
      const cx = bx + B / 2, front = bz + B - 9, cz = front - d / 2;
      // 앞마당
      const plaza = new THREE.Mesh(new THREE.PlaneGeometry(B - 4, 8), plazaMat);
      plaza.rotation.x = -Math.PI / 2; plaza.position.set(cx, 0.16, front + 4.5); city.add(plaza);

      if (def.style === 'house') {
        const m = building(w, h, d, def.color, false); m.position.set(cx, h / 2, cz); city.add(m);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, 6, 4), lambert(0x8a3b2b));
        roof.rotation.y = Math.PI / 4; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
        roof.position.set(cx, h + 3, cz); city.add(roof);
        const lawn = new THREE.Mesh(new THREE.PlaneGeometry(B - 6, 12), lambert(0x6aae55));
        lawn.rotation.x = -Math.PI / 2; lawn.position.set(cx, 0.165, bz + 7); city.add(lawn);
        for (let i = 0; i < 4; i++) trees.push([bx + 6 + i * 16, bz + 5, 0.9]);
      } else {
        const m = building(w, h, d, def.color, def.style === 'glass'); m.position.set(cx, h / 2, cz); city.add(m);
      }
      colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });

      // 문
      const doorW = id === 'firestation' ? 7 : 2.4, doorH = id === 'firestation' ? 5 : 2.8;
      const door = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), lambert(id === 'firestation' ? 0x8e2a22 : 0x2c3b4a));
      door.position.set(cx, doorH / 2 + 0.15, front + 0.04); city.add(door);
      const frame = new THREE.Mesh(new THREE.PlaneGeometry(doorW + 0.4, doorH + 0.25), lambert(0x22262c));
      frame.position.set(cx, doorH / 2 + 0.2, front + 0.03); city.add(frame);
      // 간판
      const signW = Math.min(w * 0.8, 14);
      const sign = makeSign(`${def.icon} ${def.name}`, def.kind === 'home' ? '#3b4a5c' : def.color, signW);
      sign.position.set(cx, Math.min(h - 0.6, doorH + 1.6 + signW / 8), front + 0.06); city.add(sign);
      if (id === 'hospital') {
        const cross = makeSign('✚ 응급실 EMERGENCY', '#c0392b', 10);
        cross.position.set(cx, h - 3, front + 0.06); city.add(cross);
      }

      places[id] = Object.assign({ id }, def, {
        x: cx, z: cz, front,
        entry: { x: cx, z: front + 1.8 },
        lot: { x: cx + 14, z: bz + B - 4 },
        bx, bz,
      });
    }

    // ---- 나무 ----
    if (trees.length) {
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.3, 2.6, 6), lambert(0x6b4a2f), trees.length);
      const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.0, 0), lambert(0x3f7f3c), trees.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
      trees.forEach(([x, z, k], i) => {
        m.compose(p.set(x, 1.3 * k, z), q, s.set(k, k, k)); trunk.setMatrixAt(i, m);
        m.compose(p.set(x, 3.4 * k, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), s.set(k, k * 1.1, k)); leaf.setMatrixAt(i, m);
        q.identity();
        colliders.push({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4 });
      });
      city.add(trunk, leaf);
    }
    for (const [x, z] of benches) {
      const b = box(2, 0.45, 0.6, lambert(0x8a5a35)); b.position.set(x, 0.4, z); city.add(b);
    }

    // ---- 도로 표시 (차선 / 횡단보도) ----
    const dashes = [], stripes = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) {
      for (let k = 0; k < 10; k++) {
        const a = j * T + R + 3 + k * 6;
        dashes.push([i * T + R / 2, a, 0]);       // 세로 도로
        dashes.push([a, i * T + R / 2, 1]);       // 가로 도로
      }
    }
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x0 = i * T, z0 = j * T;
      for (let k = 0; k < 6; k++) {
        const o = 1.5 + k * 2.1 + 0.6;
        if (j < N) stripes.push([x0 + o, z0 + R + 1.6, 0]);
        if (j > 0) stripes.push([x0 + o, z0 - 1.6, 0]);
        if (i < N) stripes.push([x0 + R + 1.6, z0 + o, 1]);
        if (i > 0) stripes.push([x0 - 1.6, z0 + o, 1]);
      }
    }
    const placeInst = (list, geo, mat) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      const m = new THREE.Matrix4(), rot = new THREE.Matrix4().makeRotationY(Math.PI / 2);
      list.forEach(([x, z, rotd], i) => { m.makeTranslation(x, 0.02, z); if (rotd) m.multiply(rot); im.setMatrixAt(i, m); });
      city.add(im);
    };
    placeInst(dashes, new THREE.BoxGeometry(0.16, 0.02, 3), basic(0xe8e2c8));
    placeInst(stripes, new THREE.BoxGeometry(1.0, 0.02, 3.0), basic(0xdedede));

    // ---- 가로등 + 바닥 빛 ----
    const lamps = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) lamps.push([i * T + R + 0.6, j * T + R + 0.6]);
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 6), lambert(0x2f3236), lamps.length);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0x777777 });
    const bulb = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.18, 0.5), bulbMat, lamps.length);
    const poolTex = canvasTex(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    });
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffcf8a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), poolMat, lamps.length);
    const m4 = new THREE.Matrix4();
    lamps.forEach(([x, z], i) => {
      pole.setMatrixAt(i, m4.makeTranslation(x, 3, z));
      bulb.setMatrixAt(i, m4.makeTranslation(x - 0.7, 6, z - 0.7));
      pool.setMatrixAt(i, m4.makeTranslation(x - 3.5, 0.05, z - 3.5));
    });
    city.add(pole, bulb, pool);

    return { colliders, places, generics, poolMat, bulbMat, city };
  };

  // ------------------------------------------------------------ 실내
  //  도시에서 멀리 떨어진 곳(x ≥ 2000)에 방을 만들어 두고 문으로 순간이동
  LC.buildInteriors = function (scene, colliders) {
    const rooms = {};
    let k = 0;
    const wallMatCache = {};
    const windowMat = new THREE.MeshBasicMaterial({ color: 0x9fc6e8 });
    LC.interiorWindowMat = windowMat;

    function room(key, w, d, wallColor, floorColor) {
      const ox = 2000 + k * 70, oz = 2000; k++;
      const g = new THREE.Group(); g.position.set(ox, 0, oz); scene.add(g);
      const h = 3.3, t = 0.3;
      const wallMat = wallMatCache[wallColor] || (wallMatCache[wallColor] = new THREE.MeshLambertMaterial({ color: wallColor }));
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lambert(floorColor)); floor.rotation.x = -Math.PI / 2; g.add(floor);
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lambert(0xf2f2ee)); ceil.rotation.x = Math.PI / 2; ceil.position.y = h; g.add(ceil);
      const R0 = { key, ox, oz, w, d, h, group: g, pts: {} };
      const solid = (lx, lz, sw, sd) => colliders.push({ minX: ox + lx - sw / 2, maxX: ox + lx + sw / 2, minZ: oz + lz - sd / 2, maxZ: oz + lz + sd / 2 });
      R0.add = (mesh, lx, ly, lz, sw, sd) => { mesh.position.set(lx, ly, lz); g.add(mesh); if (sw) solid(lx, lz, sw, sd); return mesh; };
      R0.solid = solid;
      // 벽
      R0.add(box(w + t * 2, h, t, wallMat), 0, h / 2, -d / 2 - t / 2, w + t * 2, t);
      R0.add(box(w + t * 2, h, t, wallMat), 0, h / 2, d / 2 + t / 2, w + t * 2, t);
      R0.add(box(t, h, d, wallMat), -w / 2 - t / 2, h / 2, 0, t, d);
      R0.add(box(t, h, d, wallMat), w / 2 + t / 2, h / 2, 0, t, d);
      // 창문 (낮/밤 색이 바뀜)
      const win = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w * 0.5, 6), 1.4), windowMat);
      R0.add(win, 0, 1.9, -d / 2 + 0.01);
      // 문
      R0.add(new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.4), lambert(0x5a3d2b)), 0, 1.2, d / 2 - 0.01).rotation.y = Math.PI;
      R0.pts.spawn = { x: ox, z: oz + d / 2 - 1.2 };
      R0.pts.exit = { x: ox, z: oz + d / 2 - 0.5 };
      R0.local = (lx, lz) => ({ x: ox + lx, z: oz + lz });
      rooms[key] = R0;
      return R0;
    }

    // ---- 집 ----
    for (const id of ['gosiwon', 'studio', 'apartment', 'house', 'penthouse']) {
      const [w, d] = PLACES[id].room;
      const rr = room(id, w, d, id === 'gosiwon' ? 0xd8d0c0 : 0xe8e4dc, id === 'penthouse' ? 0x3a3a3f : 0xa07850);
      const bedX = -w / 2 + 1.2, bedZ = -d / 2 + 1.4;
      rr.add(box(2.1, 0.5, 1.5, lambert(0x6f5a46)), bedX + 0.5, 0.25, bedZ, 2.1, 1.5).rotation.y = 0;
      rr.add(box(2.0, 0.12, 1.45, lambert(id === 'gosiwon' ? 0x8899aa : 0xf2f2f2)), bedX + 0.5, 0.56, bedZ);
      rr.add(box(0.45, 0.14, 1.0, lambert(0xffffff)), bedX - 0.3, 0.68, bedZ);
      rr.pts.bed = rr.local(bedX + 0.5, bedZ + 1.0);
      rr.add(box(0.8, 1.9, 0.7, lambert(0xe8ecef)), w / 2 - 0.6, 0.95, -d / 2 + 0.5, 0.8, 0.7);
      rr.pts.fridge = rr.local(w / 2 - 0.6, -d / 2 + 1.2);
      if (w >= 8) {
        rr.add(box(1.4, 0.75, 0.9, lambert(0x8a6a4a)), 1.5, 0.375, 0.5, 1.4, 0.9);
        rr.add(box(2.4, 0.7, 0.9, lambert(0x5a6c8a)), -w / 2 + 1.6, 0.35, d / 2 - 2.2, 2.4, 0.9);
        rr.add(box(1.6, 0.9, 0.08, basic(0x111111)), -w / 2 + 1.6, 1.5, -d / 2 + 0.06);
      } else {
        rr.add(box(1.0, 0.75, 0.6, lambert(0x8a6a4a)), 1.2, 0.375, 1.5, 1.0, 0.6);
      }
    }

    // ---- 카페 ----
    {
      const w = 14, d = 11, rr = room('cafe', w, d, 0xe6d6c2, 0x7a5a40);
      rr.add(box(8, 1.05, 0.8, lambert(0x4a3527)), 1, 0.525, -1, 8, 0.8);         // 카운터 (x -3..5)
      rr.add(box(8.2, 0.06, 0.95, lambert(0xd8cbb8)), 1, 1.08, -1);
      rr.add(box(10, 0.95, 0.7, lambert(0x4a3527)), 1, 0.475, -d / 2 + 0.35, 10, 0.7); // 뒷 작업대
      rr.add(box(1.2, 0.7, 0.6, lambert(0xb0b4b8)), 2, 1.3, -d / 2 + 0.35);          // 커피 머신
      rr.add(box(0.35, 0.25, 0.4, basic(0x30d060)), 2.4, 1.5, -d / 2 + 0.66);
      rr.pts.machine = rr.local(2, -d / 2 + 1.3);
      rr.pts.counter = rr.local(1, -1.9);
      rr.pts.slots = [rr.local(1, 0), rr.local(1, 1.3), rr.local(1, 2.6)];
      rr.pts.clock = rr.local(-w / 2 + 0.7, d / 2 - 2.5);
      rr.add(box(0.1, 0.6, 0.45, lambert(0x333333)), -w / 2 + 0.05, 1.4, d / 2 - 2.5);
      for (const [x, z] of [[-4.5, 2.5], [4.5, 3.5], [-4.5, -3.5]]) {
        rr.add(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 16), lambert(0xdcd2c4)), x, 0.75, z, 1.2, 1.2);
        rr.add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.75, 8), lambert(0x333333)), x, 0.375, z);
      }
    }
    // ---- 병원 응급실 ----
    {
      const w = 24, d = 16, rr = room('hospital', w, d, 0xeef2f4, 0xc9d3d8);
      rr.pts.beds = [];
      for (let i = 0; i < 4; i++) {
        const x = -9 + i * 5, z = -d / 2 + 1.6;
        rr.add(box(2.1, 0.6, 1.0, lambert(0xdfe6ea)), x, 0.3, z, 2.1, 1.0);
        rr.add(box(0.06, 2.2, 2.6, lambert(0x8ab4c8)), x + 1.6, 1.1, z + 0.3);   // 커튼
        rr.pts.beds.push(rr.local(x, z));
      }
      rr.add(box(4, 1.05, 1.2, lambert(0x6a8aa0)), 0, 0.525, 1.5, 4, 1.2);       // 간호사 스테이션
      rr.pts.clock = rr.local(-w / 2 + 0.7, d / 2 - 2);
      rr.add(box(0.1, 0.6, 0.45, lambert(0x333333)), -w / 2 + 0.05, 1.4, d / 2 - 2);
      rr.add(box(2.6, 1.05, 0.9, lambert(0x8aa0b0)), 7, 0.525, d / 2 - 2.5, 2.6, 0.9); // 원무과
      rr.pts.desk = rr.local(7, d / 2 - 1.5);
      // 당직실 (오른쪽 구석)
      rr.add(box(0.2, 3.3, 5, lambert(0xd6dde0)), 8, 1.65, -0.5, 0.2, 5);
      rr.add(box(2.0, 0.5, 1.0, lambert(0x4a5a7a)), 10.5, 0.25, -1.5, 2.0, 1.0);
      rr.pts.bunk = rr.local(10.5, -0.5);
    }
    // ---- 경찰서 ----
    {
      const w = 14, d = 10, rr = room('police', w, d, 0xdde3ea, 0x6d737c);
      for (const x of [-3.5, 0.5, 4.5]) { rr.add(box(2, 0.78, 1, lambert(0x5a4a3a)), x, 0.39, -1.5, 2, 1); rr.add(box(0.7, 0.45, 0.06, basic(0x203048)), x, 1.05, -1.8); }
      for (let i = 0; i < 5; i++) rr.add(box(0.6, 2, 0.5, lambert(0x6a7a8a)), -w / 2 + 0.6 + i * 0.65, 1, -d / 2 + 0.3);
      rr.pts.clock = rr.local(-w / 2 + 0.7, d / 2 - 2);
      rr.add(box(0.1, 0.6, 0.45, lambert(0x333333)), -w / 2 + 0.05, 1.4, d / 2 - 2);
      rr.solid(-w / 2 + 2, -d / 2 + 0.3, 3.4, 0.6);
    }
    // ---- 소방서 대기실 ----
    {
      const w = 18, d = 12, rr = room('firestation', w, d, 0xe8d8cf, 0x7d6f66);
      rr.pts.bunks = [];
      for (let i = 0; i < 3; i++) { rr.add(box(2.0, 0.5, 1.0, lambert(0x8a3b2b)), -6 + i * 4, 0.25, -d / 2 + 1, 2, 1); rr.pts.bunks.push(rr.local(-6 + i * 4, -d / 2 + 2)); }
      rr.pts.bunk = rr.pts.bunks[1];
      rr.add(box(3, 0.78, 1.4, lambert(0x6a5a4a)), 3, 0.39, 1.5, 3, 1.4);
      for (let i = 0; i < 6; i++) rr.add(box(0.6, 1.9, 0.5, lambert(0xb43c2e)), w / 2 - 0.4, 0.95, -4 + i * 0.7);
      rr.solid(w / 2 - 0.4, -2.25, 0.6, 4.4);
      rr.pts.clock = rr.local(-w / 2 + 0.7, d / 2 - 2);
      rr.add(box(0.1, 0.6, 0.45, lambert(0x333333)), -w / 2 + 0.05, 1.4, d / 2 - 2);
    }
    return rooms;
  };
})();
