// =====================================================================
//  라이프 시티 3D — 게임 엔진
//  1인칭 오픈월드 직업 생활 시뮬레이션 (현실 1시간 = 게임 하루)
// =====================================================================
'use strict';
(() => {
  const C = CONFIG, LC = window.LC, D = LC.dims;
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const pad = (n) => String(n).padStart(2, '0');
  const SAVE_KEY = 'lifecity3d_save_v1';
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function won(n) {
    const neg = n < 0; n = Math.abs(Math.round(n));
    let s;
    if (n >= 1e8) { const e = Math.floor(n / 1e8), m = Math.floor((n % 1e8) / 1e4); s = e.toLocaleString() + '억' + (m ? ' ' + m.toLocaleString() + '만' : ''); }
    else if (n >= 1e4) { const m = Math.floor(n / 1e4), r = n % 1e4; s = m.toLocaleString() + '만' + (r ? ' ' + r.toLocaleString() : ''); }
    else s = n.toLocaleString();
    return (neg ? '-' : '') + s + '원';
  }
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'onclick') e.onclick = v;
      else if (k === 'class') e.className = v;
      else if (k === 'disabled') e.disabled = !!v;
      else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  }
  const put = (parent, ...kids) => { for (const k of kids.flat()) if (k != null && k !== false) parent.append(k); };

  // ================================================================ RENDERER
  const canvas = $('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 1400);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  scene.fog = new THREE.Fog(0x9fc6e8, 90, 560);
  const hemi = new THREE.HemisphereLight(0xe8f2ff, 0x55503f, 2.2); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.2); scene.add(sun, sun.target);
  const roomLight = new THREE.PointLight(0xfff1dd, 0, 45, 1.1); scene.add(roomLight);
  const headlight = new THREE.SpotLight(0xfff2cc, 0, 80, 0.6, 0.5, 1.1); scene.add(headlight, headlight.target);
  function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  window.addEventListener('resize', resize); resize();

  // ================================================================ WORLD
  const world = LC.buildWorld(scene);
  const colliders = world.colliders;
  const rooms = LC.buildInteriors(scene, colliders);
  const P = world.places;

  function blockedAt(x, z, r) {
    if (x < 1500 && (x < -40 || z < -40 || x > D.W + 40 || z > D.W + 40)) return true;
    for (const c of colliders) {
      if (x + r <= c.minX || x - r >= c.maxX || z + r <= c.minZ || z - r >= c.maxZ) continue;
      const cx = clamp(x, c.minX, c.maxX), cz = clamp(z, c.minZ, c.maxZ);
      if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true;
    }
    return false;
  }
  const isOnRoad = (x, z) => x >= 0 && z >= 0 && x <= D.W && z <= D.W && ((x % D.T) < D.R || (z % D.T) < D.R);

  // ================================================================ STATE
  let state = null;
  let mode = 'title';         // title | play | dead
  let uiOpen = null;          // modal | null
  let sleeping = null;        // { until, quality, where }
  const modalQueue = [];
  const keys = new Set();
  let mouseDown = false, locked = false, lastUnlock = 0;
  const look = { yaw: Math.PI, pitch: 0, carLook: 0, view: 1, bob: 0 };
  let shake = 0;

  function newState(name) {
    const rm = rooms.gosiwon;
    return {
      v: 3, name: name || '시민',
      money: C.START_MONEY, time: C.START_TIME,
      hunger: 75, rest: 90, health: 100,
      malpractice: 0,
      owned: [], rented: ['gosiwon'],
      cars: [], nextCarId: 1,
      inv: { gimbap: 2, coffee: 1 },
      insurance: { malpractice: false, accident: false },
      job: null, career: [],
      pos: { x: rm.pts.bed.x, z: rm.pts.bed.z + 0.8, yaw: Math.PI },
      inside: 'gosiwon', inCar: null,
      caffeine: { day: 0, n: 0 },
      stats: { daysLived: 0, totalIncome: 0, lawsuits: 0, lawsuitLoss: 0, injuries: 0, fires: 0, patients: 0, calls: 0, drinks: 0, shifts: 0 },
      payslips: [], log: [], waypoint: null, hospitalUntil: 0,
    };
  }

  // ---------------------------------------------------------------- calendar
  const dayOf = (t) => Math.floor(t / 1440) + 1;
  const minOfDay = (t) => Math.floor(((t % 1440) + 1440) % 1440);
  const hourOf = (t) => Math.floor(minOfDay(t) / 60);
  const weekday = (day) => mod(day - 1, 7);
  const fmtClock = (t) => `${pad(Math.floor(minOfDay(t) / 60))}:${pad(minOfDay(t) % 60)}`;
  const YEAR_DAYS = C.MONTH_DAYS * C.MONTHS_PER_YEAR;
  function dateLabel(t) {
    const d = dayOf(t) - 1;
    return `${Math.floor(d / YEAR_DAYS) + 1}년 ${Math.floor((d % YEAR_DAYS) / C.MONTH_DAYS) + 1}월 ${(d % C.MONTH_DAYS) + 1}일 (${WEEKDAYS[weekday(d + 1)]})`;
  }
  function whenLabel(t) {
    const dd = dayOf(t) - dayOf(state.time);
    const pre = dd === 0 ? '오늘' : dd === 1 ? '내일' : dd === 2 ? '모레' : `${WEEKDAYS[weekday(dayOf(t))]}요일`;
    return `${pre} ${fmtClock(t)}`;
  }
  const nextPayday = (day) => day + (C.MONTH_DAYS - mod(day - 1, C.MONTH_DAYS));
  const isNight = () => { const hr = hourOf(state.time); return hr >= 22 || hr < 7; };

  function log(text) { state.log.unshift(`${dateLabel(state.time)} ${fmtClock(state.time)} — ${text}`); if (state.log.length > 60) state.log.pop(); }

  // ================================================================ VEHICLES
  const vehicles = [];
  function addVehicle(o) {
    const def = CARS[o.model];
    const mesh = LC.makeCar(def, o.color);
    scene.add(mesh);
    const v = Object.assign({ speed: 0, def, mesh }, o);
    syncVehicle(v);
    vehicles.push(v);
    return v;
  }
  function syncVehicle(v) { v.mesh.position.set(v.x, 0, v.z); v.mesh.rotation.y = -v.a; }
  function removeVehicle(v) { scene.remove(v.mesh); const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1); }
  const vehicleById = (id) => vehicles.find((v) => v.id === id);
  const myCar = () => (state && state.inCar ? vehicleById(state.inCar) : null);

  const jobCars = {};
  for (const pid of ['police', 'firestation']) {
    const pl = P[pid];
    const home = { x: pl.lot.x, z: pl.lot.z, a: Math.PI };
    jobCars[pl.job] = addVehicle({ id: 'job-' + pl.job, model: pl.vehicle, x: home.x, z: home.z, a: home.a, owner: 'job', job: pl.job, home });
  }

  // ================================================================ TRAFFIC & PEDESTRIANS
  const nodePos = (i, j) => ({ x: i * D.T + D.R / 2, z: j * D.T + D.R / 2 });
  const nbrs = (i, j) => [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a <= D.N && b <= D.N);
  const traffic = [], peds = [];
  const NPC_COLORS = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#d35400', '#7f8c8d', '#16a085', '#f1c40f', '#ecf0f1', '#34495e', '#222222'];
  function initTraffic() {
    const defs = [CARS.compact, CARS.sedan, CARS.sedan, CARS.suv];
    for (let k = 0; k < C.NPC_CARS; k++) {
      const i = Math.floor(Math.random() * (D.N + 1)), j = Math.floor(Math.random() * (D.N + 1));
      const def = pick(defs);
      const mesh = LC.makeCar(def, pick(NPC_COLORS));
      scene.add(mesh);
      const n = { from: [i, j], to: pick(nbrs(i, j)), t: Math.random(), speed: rand(8, 12), mesh, def, wait: 0 };
      placeNpc(n); traffic.push(n);
    }
    for (let k = 0; k < C.PEDESTRIANS; k++) {
      const c = Math.floor(Math.random() * D.N), r = Math.floor(Math.random() * D.N);
      const bx = c * D.T + D.R, bz = r * D.T + D.R, ins = 2.2;
      const p = { x0: bx + ins, x1: bx + D.B - ins, z0: bz + ins, z1: bz + D.B - ins, s: Math.random() * 300, dir: Math.random() < 0.5 ? 1 : -1, speed: rand(1.1, 1.6), mesh: LC.makePerson(new THREE.Color().setHSL(Math.random(), 0.45, 0.45).getHex()), phase: Math.random() * 6 };
      p.L = 2 * (p.x1 - p.x0 + p.z1 - p.z0);
      scene.add(p.mesh); placePed(p); peds.push(p);
    }
  }
  function placeNpc(n) {
    const a = nodePos(...n.from), b = nodePos(...n.to);
    n.dx = Math.sign(b.x - a.x); n.dz = Math.sign(b.z - a.z);
    n.x = a.x + (b.x - a.x) * n.t - n.dz * 3.5;
    n.z = a.z + (b.z - a.z) * n.t + n.dx * 3.5;
    n.a = Math.atan2(n.dz, n.dx);
    n.mesh.position.set(n.x, 0, n.z); n.mesh.rotation.y = -n.a;
  }
  function placePed(p) {
    let s = mod(p.s, p.L);
    const w = p.x1 - p.x0, hh = p.z1 - p.z0;
    let x, z, hd;
    if (s < w) { x = p.x0 + s; z = p.z0; hd = 0; }
    else if ((s -= w) < hh) { x = p.x1; z = p.z0 + s; hd = Math.PI / 2; }
    else if ((s -= hh) < w) { x = p.x1 - s; z = p.z1; hd = Math.PI; }
    else { s -= w; x = p.x0; z = p.z1 - s; hd = -Math.PI / 2; }
    if (p.dir < 0) hd += Math.PI;
    p.x = x; p.z = z;
    p.mesh.position.set(x, 0.15, z);
    p.mesh.rotation.y = -hd + Math.PI / 2;
  }
  function playerPos() { return state ? state.pos : { x: -999, z: -999 }; }
  function updateTraffic(dt) {
    const pp = playerPos();
    for (const n of traffic) {
      const ax = n.x + n.dx * 6.5, az = n.z + n.dz * 6.5;
      let byPlayer = Math.hypot(ax - pp.x, az - pp.z) < 3.2;
      for (const v of vehicles) if (Math.hypot(ax - v.x, az - v.z) < 3.2) { byPlayer = true; break; }
      let byNpc = false;
      for (const o of traffic) if (o !== n && Math.hypot(ax - o.x, az - o.z) < 3.4) { byNpc = true; break; }
      if (byPlayer || byNpc) { n.wait += dt; if (byPlayer || n.wait < 3) continue; } else n.wait = 0;
      n.t += n.speed * dt / D.T;
      if (n.t >= 1) {
        const prev = n.from; n.from = n.to;
        const opts = nbrs(...n.from).filter(([a, b]) => !(a === prev[0] && b === prev[1]));
        n.to = opts.length ? pick(opts) : prev; n.t = 0;
      }
      placeNpc(n);
    }
    const car = myCar();
    for (const p of peds) {
      if (car && Math.hypot(car.x - p.x, car.z - p.z) < 4) continue;
      p.s += p.dir * p.speed * dt;
      placePed(p);
      p.phase += dt * 8;
      p.mesh.position.y = 0.15 + Math.abs(Math.sin(p.phase)) * 0.04;
    }
  }
  function obstacleNear(x, z, r, self) {
    for (const n of traffic) if (Math.hypot(n.x - x, n.z - z) < r + 1.1) return true;
    for (const p of peds) if (Math.hypot(p.x - x, p.z - z) < r + 0.3) return true;
    for (const v of vehicles) if (v !== self && Math.hypot(v.x - x, v.z - z) < r + 1.1) return true;
    return false;
  }

  // ================================================================ INTERACTABLES
  const inter = [];
  const addI = (o) => { inter.push(o); return o; };
  const removeI = (o) => { const i = inter.indexOf(o); if (i >= 0) inter.splice(i, 1); };
  function findInteract() {
    if (!state || state.inCar) return null;
    const px = state.pos.x, pz = state.pos.z;
    const fx = -Math.sin(look.yaw), fz = -Math.cos(look.yaw);
    let best = null, bs = 1e9;
    for (const it of inter) {
      const dx = it.x - px, dz = it.z - pz, d = Math.hypot(dx, dz);
      if (d > it.r) continue;
      const f = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      if (d > 1.0 && f < 0.3) continue;
      const lbl = it.label();
      if (!lbl) continue;
      const s = d - f * 1.5;
      if (s < bs) { bs = s; best = { it, lbl }; }
    }
    return best;
  }

  // ---- 건물 입구 ----
  for (const pl of Object.values(P)) {
    addI({ x: pl.entry.x, z: pl.entry.z, r: 3.2, label: () => doorLabel(pl), act: () => doorAct(pl) });
  }
  // ---- 방 나가기 ----
  for (const rm of Object.values(rooms)) {
    addI({ x: rm.pts.exit.x, z: rm.pts.exit.z, r: 1.8, label: () => '🚪 밖으로 나가기', act: () => exitRoom(rm.key) });
  }
  // ---- 집: 침대 / 냉장고 ----
  for (const id of ['gosiwon', 'studio', 'apartment', 'house', 'penthouse']) {
    const rm = rooms[id];
    addI({ x: rm.pts.bed.x, z: rm.pts.bed.z, r: 2.2, label: () => '🛏️ 침대 — 잠자기', act: () => sleepMenu('home', PLACES[id].quality) });
    addI({ x: rm.pts.fridge.x, z: rm.pts.fridge.z, r: 1.8, label: () => '🧊 냉장고 — 요리하기', act: () => fridgeMenu() });
  }
  // ---- 출퇴근 기록기 ----
  for (const id of ['cafe', 'hospital', 'police', 'firestation']) {
    const rm = rooms[id];
    addI({ x: rm.pts.clock.x, z: rm.pts.clock.z, r: 2.0, label: () => clockLabel(PLACES[id].job), act: () => clockAct(PLACES[id].job) });
  }
  // ---- 당직실 / 대기실 침대 ----
  for (const [id, job] of [['hospital', 'doctor'], ['firestation', 'firefighter']]) {
    const b = rooms[id].pts.bunk;
    addI({ x: b.x, z: b.z, r: 2.0, label: () => (onDutyAs(job) ? `🛏️ ${job === 'doctor' ? '당직실' : '대기실'} 침대 — 호출 올 때까지 쉬기` : null), act: () => sleepMenu('bunk', 0.75) });
  }
  // ---- 병원 원무과 ----
  addI({ x: rooms.hospital.pts.desk.x, z: rooms.hospital.pts.desk.z, r: 2.2, label: () => '🏥 원무과 — 진료받기', act: () => clinicMenu() });

  // ================================================================ ROOMS
  function setPos(x, z) { state.pos.x = x; state.pos.z = z; }
  function enterRoom(key) {
    const rm = rooms[key];
    setPos(rm.pts.spawn.x, rm.pts.spawn.z);
    look.yaw = 0; look.pitch = 0;
    state.inside = key;
  }
  function exitRoom(key) {
    const pl = P[key];
    setPos(pl.entry.x, pl.entry.z + 0.8);
    look.yaw = Math.PI; look.pitch = 0;
    state.inside = null;
  }
  const isResident = (id) => state.owned.includes(id) || state.rented.includes(id);

  function doorLabel(pl) {
    switch (pl.kind) {
      case 'home': return isResident(pl.id) ? `🏠 집에 들어가기 (${pl.name})` : `🔑 ${pl.name} — 월세 ${won(pl.rent)} / 매매 ${won(pl.price)}`;
      case 'work': return `${pl.icon} ${pl.name} 들어가기`;
      default: return `${pl.icon} ${pl.name} 들어가기`;
    }
  }
  function doorAct(pl) {
    switch (pl.kind) {
      case 'home': return isResident(pl.id) ? enterRoom(pl.id) : homeOfferMenu(pl);
      case 'work': return enterRoom(pl.id);
      case 'mart': return martMenu(pl);
      case 'restaurant': return restaurantMenu();
      case 'cardealer': return dealerMenu();
      case 'realestate': return realEstateMenu();
      case 'insurance': return insuranceMenu();
    }
  }

  // ================================================================ TIME / NEEDS
  function advanceTime(mins, m) {
    while (mins > 1e-9 && state && mode === 'play') {
      const step = Math.min(mins, 5);
      mins -= step;
      const prevDay = dayOf(state.time), prevHour = Math.floor(state.time / 60);
      state.time += step;
      applyNeeds(step, m);
      if (m !== 'hospital' && state.health <= 0) { die(deathCause()); return; }
      if (dayOf(state.time) !== prevDay) onNewDay();
      if (Math.floor(state.time / 60) !== prevHour) onNewHour();
      if (mode !== 'play') return;
      dutyTick();
      jobTick(step);
      if (m === 'sleep' && !sleeping) return;
    }
  }
  let running = false;
  function applyNeeds(step, m) {
    const hr = step / 60;
    const k = onDuty() ? JOBS[state.job.id].intensity : 1;
    if (m === 'sleep') {
      state.rest += hr * C.SLEEP_REST_PER_HOUR * (sleeping ? sleeping.quality : 1);
      state.hunger -= hr * 2.2;
    } else if (m === 'hospital') {
      state.rest = Math.min(100, state.rest + hr * 8);
      state.hunger = Math.max(state.hunger, 60);
      state.health = Math.min(100, state.health + hr * 1.5);
    } else {
      state.rest -= hr * C.REST_PER_HOUR * k * (running ? 1.4 : 1);
      state.hunger -= hr * C.HUNGER_PER_HOUR * (0.7 + 0.3 * k);
    }
    state.rest = clamp(state.rest, 0, 100);
    state.hunger = clamp(state.hunger, 0, 100);
    if (m !== 'hospital') {
      if (state.hunger <= 0) state.health -= hr * C.STARVE_DAMAGE;
      if (state.rest <= 0) state.health -= hr * C.EXHAUST_DAMAGE;
      if (state.hunger > 25 && state.rest > 25) state.health += hr * C.REGEN;
      state.health = clamp(state.health, 0, 100);
    }
    warnNeeds();
  }
  const warned = {};
  function warnNeeds() {
    const w = (key, cond, text, kind) => { if (cond && !warned[key]) { warned[key] = true; notify(text, kind); } else if (!cond) warned[key] = false; };
    w('hunger', state.hunger < 20, '🍚 배가 고파요. 뭔가 먹어야 해요. (Q: 가방 음식 먹기)', 'warn');
    w('starve', state.hunger <= 0, '⚠️ 굶주림! 건강이 줄어들고 있어요. 이대로면 죽을 수 있어요.', 'bad');
    w('tired', state.rest < 20, '😪 너무 피곤해요. 잠을 자야 해요.', 'warn');
    w('exhaust', state.rest <= 0, '⚠️ 극심한 수면 부족! 건강이 줄어들고 있어요.', 'bad');
    w('health', state.health < 30, '❤️ 건강이 위험해요! 먹고 자고, 병원 원무과에서 치료받으세요.', 'bad');
  }
  function deathCause() {
    if (state.hunger <= 0 && state.rest <= 0) return '굶주림과 과로';
    if (state.hunger <= 0) return '굶주림 (아사)';
    if (state.rest <= 0) return '극심한 수면 부족 (과로사)';
    return '건강 악화';
  }

  function onNewDay() {
    const day = dayOf(state.time);
    state.stats.daysLived++;
    if (state.job) state.job.monthDays++;
    if ((day - 1) % C.MONTH_DAYS === 0) payday();
    // 의료소송
    const isDoc = state.job && state.job.id === 'doctor';
    if (isDoc || state.malpractice > 1) {
      const p = Math.min(0.5, (isDoc ? 0.006 : 0) + state.malpractice * 0.012);
      if (Math.random() < p) lawsuit();
    }
    state.malpractice *= 0.97;
    if (state.job) {
      const old = state.time - 4 * 1440;
      state.job.extra = state.job.extra.filter((x) => x.end > old);
      for (const k of Object.keys(state.job.handled)) if (+k < old - 1440) delete state.job.handled[k];
    }
  }

  function onNewHour() {
    const j = state.job;
    // 의사 응급콜 (비번 중)
    if (j && j.id === 'doctor' && !j.active && !(state.hospitalUntil > state.time)) {
      const now = state.time;
      const soon = dutyBlocks().some((b) => !j.handled[b.start] && b.end > now && b.start - now < 180);
      const pending = j.extra.some((x) => x.end > now);
      if (!soon && !pending) {
        const hr = hourOf(now);
        const p = (hr >= 19 || hr < 7) ? 0.07 : 0.035;
        if (Math.random() < p) {
          j.extra.push({ start: now, end: now + 180 });
          if (sleeping) wake('📞 응급콜 전화에 잠이 깼어요!');
          notify('📞 응급콜! 위급 환자 발생 — 1시간 안에 병원에 도착해 출근 체크하세요.', 'bad');
          log('응급콜 호출');
        }
      }
    }
  }

  // ================================================================ JOB / DUTY
  const onDuty = () => !!(state && state.job && state.job.active != null);
  const onDutyAs = (id) => onDuty() && state.job.id === id;
  function yearsOf(j) { return Math.floor((state.time - j.hireTime) / (YEAR_DAYS * 1440)) + 1; }
  function annualSalary(j = state.job) { const d = JOBS[j.id]; return d.salary * (1 + d.raise * (yearsOf(j) - 1)); }
  function jobTitle(j = state.job) { return JOBS[j.id].titles[Math.min(yearsOf(j) - 1, 4)]; }
  function taxRate(annual) { for (const [lim, r] of C.TAX) if (annual <= lim) return r; return 0.25; }

  function dutyBlocks() {
    const j = state.job; if (!j) return [];
    const def = JOBS[j.id], day = dayOf(state.time);
    const raw = [];
    for (let d = Math.max(1, day - 2); d <= day + 7; d++)
      for (const [s, e] of def.shifts(d, j)) raw.push({ start: (d - 1) * 1440 + s * 60, end: (d - 1) * 1440 + e * 60, call: false });
    for (const x of j.extra) raw.push({ start: x.start, end: x.end, call: true });
    raw.sort((a, b) => a.start - b.start);
    const out = [];
    for (const b of raw) {
      if (b.start < j.hireTime) continue;
      const last = out[out.length - 1];
      if (last && b.start <= last.end) { last.end = Math.max(last.end, b.end); last.call = last.call || b.call; }
      else out.push(Object.assign({}, b));
    }
    return out;
  }
  function dutyTick() {
    const j = state.job; if (!j) return;
    const now = state.time;
    for (const b of dutyBlocks()) {
      const st = j.handled[b.start];
      if (st === 'active') { if (now >= b.end) endDuty(b); continue; }
      if (st) continue;
      if (state.hospitalUntil > now && b.start < state.hospitalUntil) { j.handled[b.start] = 'sick'; continue; }
      if (now >= b.start + C.ABSENT_AFTER) { j.handled[b.start] = 'absent'; onAbsent(b); if (!state.job) return; }
    }
  }
  function clockCandidate() {
    const j = state.job, now = state.time;
    return dutyBlocks().find((b) => !j.handled[b.start] && now >= b.start - 60 && now < b.end - 30);
  }
  function nextBlock() {
    const j = state.job, now = state.time;
    return dutyBlocks().find((b) => !j.handled[b.start] && b.end > now);
  }
  function clockLabel(jobId) {
    const j = state.job;
    if (!j || j.id !== jobId) return '🕘 출퇴근 기록기 (직원 전용)';
    if (j.active != null) return '🕘 근무 중 — 조퇴하기';
    if (clockCandidate()) return '🕘 출근 체크하기';
    const nb = nextBlock();
    return nb ? `🕘 다음 근무: ${whenLabel(nb.start)} (1시간 전부터 출근 가능)` : '🕘 예정된 근무 없음';
  }
  function clockAct(jobId) {
    const j = state.job;
    if (!j || j.id !== jobId) return;
    if (j.active != null) {
      openModal('🕘 조퇴', (b) => put(b,
        h('p', {}, '근무 중이에요. 지금 조퇴하면 성과가 크게 깎이고 결근 경고 0.5회가 쌓여요.'),
        h('div', { class: 'btns' },
          h('button', { class: 'danger', onclick: () => { closeModal(); leaveEarly(); } }, '조퇴하기'),
          h('button', { class: 'ghost', onclick: closeModal }, '계속 일하기'))));
      return;
    }
    const b = clockCandidate();
    if (!b) { notify('지금은 출근 시간이 아니에요.', 'warn'); return; }
    j.handled[b.start] = 'active';
    j.active = b.start;
    j.shiftPerf = 0;
    const late = state.time > b.start + C.LATE_GRACE;
    if (late) { addPerf(-5); notify(`⏰ 지각! (${fmtClock(state.time)} 출근) 성과 -5`, 'warn'); }
    notify(`✅ 출근 완료 — 근무 종료 ${whenLabel(b.end)}`, 'good');
    log(`${JOBS[j.id].name} 출근${late ? ' (지각)' : ''}`);
    if (b.call && j.id === 'doctor') spawnPatient(true);
    if (j.id === 'firefighter') fire.next = rand(20, 60);
    if (j.id === 'police') pol.next = rand(10, 30);
  }
  function leaveEarly() {
    const j = state.job; if (!j || j.active == null) return;
    j.handled[j.active] = 'done'; j.active = null;
    addPerf(-12); j.absences += 0.5; j.monthAbs += 0.5;
    clearJobTasks(); returnJobCar();
    notify('🏃 조퇴했어요. (성과 -12, 경고 +0.5)', 'warn');
    log('조퇴');
    checkFired();
  }
  function endDuty(b) {
    const j = state.job;
    j.handled[b.start] = 'done'; j.active = null;
    const hours = Math.round((b.end - b.start) / 60);
    if (b.call) j.overtime += 500000;
    state.stats.shifts++;
    notify(`🏁 근무 종료 (${hours}시간) · 이번 근무 성과 ${j.shiftPerf >= 0 ? '+' : ''}${j.shiftPerf}${b.call ? ' · 응급콜 수당 +50만' : ''}`, 'good');
    log(`근무 종료 ${hours}시간, 성과 ${j.shiftPerf}`);
    clearJobTasks(); returnJobCar();
  }
  function onAbsent(b) {
    const j = state.job;
    j.absences++; j.monthAbs++;
    addPerf(-15);
    if (b.call) { state.malpractice += 4; notify('📵 응급콜에 응하지 않았어요! 환자가 위험해져 소송 위험이 크게 올라갔어요.', 'bad'); }
    else notify(`❌ 무단결근! 경고 ${j.absences}/${C.ABSENCE_LIMIT}`, 'bad');
    log(b.call ? '응급콜 미응답' : '무단결근');
    checkFired();
  }
  function checkFired() {
    const j = state.job;
    if (j && j.absences >= C.ABSENCE_LIMIT) {
      notify(`📄 근태 불량으로 ${JOBS[j.id].name} 일자리에서 해고됐어요.`, 'bad');
      settleJob('해고');
    }
  }
  function addPerf(n) { const j = state.job; if (!j) return; j.perf += n; j.monthPerf += n; j.shiftPerf = (j.shiftPerf || 0) + n; }

  function hire(id) {
    if (state.job) settleJob('이직');
    state.job = { id, hireTime: state.time, hireDay: dayOf(state.time), handled: {}, active: null, absences: 0, monthAbs: 0, monthPerf: 0, perf: 0, shiftPerf: 0, monthDays: 0, overtime: 0, extra: [] };
    const nb = nextBlock();
    notify(`💼 ${JOBS[id].name}(으)로 취업했어요! 첫 근무: ${nb ? whenLabel(nb.start) : '-'}`, 'good');
    log(`${JOBS[id].name} 취업`);
  }
  function settleJob(reason) {
    const j = state.job; if (!j) return;
    const annual = annualSalary(j), monthly = annual / C.MONTHS_PER_YEAR;
    const gross = monthly * Math.min(1, j.monthDays / C.MONTH_DAYS) + j.overtime;
    const net = Math.round(gross * (1 - taxRate(annual)));
    state.money += net;
    state.stats.totalIncome += gross;
    state.career.push({ id: j.id, years: yearsOf(j), reason, day: dayOf(state.time) });
    if (net > 0) notify(`💵 퇴직 정산금 ${won(net)} 입금 (${reason})`);
    clearJobTasks();
    if (state.inCar && state.inCar.startsWith('job-')) exitCar(true);
    returnJobCar();
    log(`${JOBS[j.id].name} 퇴직 (${reason})`);
    state.job = null;
  }

  function payday() {
    const slip = { title: `${dateLabel(state.time)} 월급명세서`, lines: [] };
    const add = (label, v) => { slip.lines.push([label, v]); return v; };
    let total = 0;
    const j = state.job;
    if (j) {
      const annual = annualSalary(j), monthly = annual / C.MONTHS_PER_YEAR;
      let gross = add(`기본급 (${JOBS[j.id].name} ${yearsOf(j)}년차, ${Math.min(j.monthDays, C.MONTH_DAYS)}/${C.MONTH_DAYS}일)`, monthly * Math.min(1, j.monthDays / C.MONTH_DAYS));
      if (j.monthAbs) gross += add(`결근 공제 (${j.monthAbs}회)`, -monthly * 0.08 * j.monthAbs);
      const bonus = monthly * clamp(j.monthPerf / 300, -0.1, 0.2);
      if (Math.abs(bonus) > 1) gross += add(`성과급 (성과 ${j.monthPerf})`, bonus);
      if (j.overtime) gross += add('각종 수당 (응급콜·출동)', j.overtime);
      gross = Math.max(0, gross);
      total += gross;
      total += add(`세금·4대보험 (${Math.round(taxRate(annual) * 100)}%)`, -gross * taxRate(annual));
      state.stats.totalIncome += gross;
      j.monthDays = 0; j.monthAbs = 0; j.monthPerf = 0; j.overtime = 0;
    }
    for (const id of state.rented) total += add(`월세 (${PLACES[id].name})`, -PLACES[id].rent);
    for (const id of state.owned) total += add(`관리비 (${PLACES[id].name})`, -PLACES[id].upkeep);
    if (state.cars.length) total += add(`차량 유지비 (${state.cars.length}대)`, -C.CAR_UPKEEP * state.cars.length);
    for (const [k, ins] of Object.entries(INSURANCE)) if (state.insurance[k]) total += add(`보험료 (${ins.name})`, -ins.monthly);
    slip.lines = slip.lines.map(([l, v]) => [l, Math.round(v)]);
    slip.total = Math.round(total);
    state.money += slip.total;
    state.payslips.unshift(slip); if (state.payslips.length > 8) state.payslips.pop();
    notify(`💰 월급날! 실수령 ${won(slip.total)} (명세서: Tab → 급여)`, slip.total >= 0 ? 'good' : 'bad');
    log(`월급날 정산 ${won(slip.total)}`);
    debtCheck();
  }

  function totalAssets() {
    let a = state.money;
    for (const id of state.owned) a += PLACES[id].price;
    for (const c of state.cars) a += CARS[c.model].price * C.CAR_SELL_RATE;
    return a;
  }
  function debtCheck() {
    const sold = [];
    while (state.money < 0 && state.owned.length) {
      const id = state.owned.slice().sort((a, b) => PLACES[b].price - PLACES[a].price)[0];
      state.owned.splice(state.owned.indexOf(id), 1);
      state.money += PLACES[id].price * C.FIRE_SALE_RATE;
      sold.push(PLACES[id].name);
      if (state.inside === id) exitRoom(id);
    }
    while (state.money < 0 && state.cars.length) {
      const c = state.cars.slice().sort((a, b) => CARS[b.model].price - CARS[a.model].price)[0];
      if (state.inCar === 'my-' + c.id) exitCar(true);
      sellCar(c, 0.5, true);
      sold.push(CARS[c.model].name);
    }
    if (!state.owned.length && !state.rented.length) state.rented.push('gosiwon');
    if (sold.length) { notify(`🏚️ 빚 때문에 강제 처분됨: ${sold.join(', ')}`, 'bad'); log('강제 처분: ' + sold.join(', ')); }
    return sold;
  }

  // ================================================================ JOB TASKS
  function jobTick(gm) {
    const j = state.job;
    if (!j || j.active == null) return;
    if (j.id === 'barista') cafeTick(gm);
    else if (j.id === 'doctor') erTick(gm);
    else if (j.id === 'police') policeTick(gm);
    else if (j.id === 'firefighter') fireTick(gm);
  }
  function clearJobTasks() {
    for (const c of cafe.customers) scene.remove(c.mesh);
    cafe.customers.length = 0; cafe.making = null; cafe.holding = null;
    for (let i = 0; i < er.patients.length; i++) if (er.patients[i]) removePatient(i);
    if (pol.call) clearCall();
    if (fire.active) endFire(null);
  }
  function returnJobCar() {
    for (const v of Object.values(jobCars)) {
      if (state && state.inCar === v.id) continue;
      v.x = v.home.x; v.z = v.home.z; v.a = v.home.a; v.speed = 0; syncVehicle(v);
    }
  }

  // ---------------------------------------------------------------- 바리스타
  const cafe = { customers: [], next: 1, making: null, holding: null };
  function cafeTick(gm) {
    cafe.next -= gm;
    const waiting = cafe.customers.filter((c) => !c.leaving);
    if (cafe.next <= 0) { cafe.next = rand(3, 7); if (waiting.length < 3) spawnCustomer(); }
    for (const c of waiting) {
      c.patience -= gm;
      if (c.patience <= 0) { customerLeave(c); addPerf(-3); notify('😠 손님이 기다리다 화나서 나갔어요. (성과 -3)', 'warn'); }
      else if (!c.urgent && c.patience < c.max * 0.35) { c.urgent = true; LC.disposeLabel(c.label); c.label = LC.makeLabel('😤 ' + c.order, { bg: 'rgba(190,40,40,0.9)' }); c.label.position.y = 2.15; c.mesh.add(c.label); }
    }
  }
  function spawnCustomer() {
    const rm = rooms.cafe;
    const mesh = LC.makePerson(new THREE.Color().setHSL(Math.random(), 0.5, 0.5).getHex());
    mesh.position.set(rm.pts.exit.x, 0, rm.pts.exit.z - 0.6);
    scene.add(mesh);
    const order = pick(DRINKS);
    const c = { mesh, order, patience: 22, max: 22, leaving: false };
    c.label = LC.makeLabel('☕ ' + order); c.label.position.y = 2.15; mesh.add(c.label);
    cafe.customers.push(c);
  }
  function customerLeave(c) { c.leaving = true; LC.disposeLabel(c.label); c.label = null; }
  function updateCafeVisual(dt) {
    let slot = 0;
    const rm = rooms.cafe;
    for (const c of cafe.customers.slice()) {
      const tgt = c.leaving ? { x: rm.pts.exit.x, z: rm.pts.exit.z - 0.3 } : rm.pts.slots[Math.min(slot++, 2)];
      const dx = tgt.x - c.mesh.position.x, dz = tgt.z - c.mesh.position.z, d = Math.hypot(dx, dz);
      if (d > 0.05) { const s = Math.min(d, 1.6 * dt); c.mesh.position.x += dx / d * s; c.mesh.position.z += dz / d * s; c.mesh.rotation.y = Math.atan2(dx, dz); }
      if (c.leaving && d < 0.2) { scene.remove(c.mesh); cafe.customers.splice(cafe.customers.indexOf(c), 1); }
    }
    if (cafe.making) {
      cafe.making.t -= dt;
      if (cafe.making.t <= 0) {
        cafe.holding = cafe.making.drink; cafe.making = null;
        notify(`🥤 ${cafe.holding} 완성! 카운터에서 손님에게 전달하세요.`);
        if (Math.random() < 0.004) injure(1, false, '뜨거운 스팀에 손을 데었어요.');
      }
    }
  }
  addI({ x: rooms.cafe.pts.machine.x, z: rooms.cafe.pts.machine.z, r: 2.0,
    label: () => {
      if (!state.job || state.job.id !== 'barista') return '☕ 커피 머신 (직원 전용)';
      if (!onDuty()) return '☕ 커피 머신 (출근 후 사용)';
      if (cafe.making) return null;
      return cafe.holding ? `🗑️ 음료 버리기 (${cafe.holding})` : '☕ 커피 머신 — 음료 만들기';
    },
    act: () => {
      if (!onDutyAs('barista') || cafe.making) return;
      if (cafe.holding) { cafe.holding = null; notify('음료를 버렸어요.'); return; }
      openModal('☕ 어떤 음료를 만들까요?', (b) => {
        const front = cafe.customers.find((c) => !c.leaving);
        put(b, h('p', { class: 'muted' }, front ? `맨 앞 손님 주문: ${front.order}` : '대기 중인 손님이 없어요.'),
          h('div', { class: 'grid3' }, DRINKS.map((d) => h('button', { onclick: () => { closeModal(); cafe.making = { drink: d, t: 2.5 }; notify(`☕ ${d} 만드는 중...`); } }, d))));
      });
    } });
  addI({ x: rooms.cafe.pts.counter.x, z: rooms.cafe.pts.counter.z, r: 2.3,
    label: () => {
      if (!onDutyAs('barista') || !cafe.holding) return null;
      const front = cafe.customers.find((c) => !c.leaving);
      return front ? `🥤 ${cafe.holding} 전달하기 (주문: ${front.order})` : null;
    },
    act: () => {
      const front = cafe.customers.find((c) => !c.leaving);
      if (!front || !cafe.holding) return;
      if (cafe.holding === front.order) {
        const tip = 500 * Math.floor(rand(0, 6));
        state.money += tip; state.stats.drinks++;
        addPerf(2);
        notify(`😊 감사합니다! (성과 +2${tip ? `, 팁 ${won(tip)}` : ''})`, 'good');
        customerLeave(front);
      } else {
        addPerf(-2);
        notify(`😕 "${front.order} 시켰는데요?" — 다시 만들어야 해요. (성과 -2)`, 'warn');
      }
      cafe.holding = null;
    } });

  // ---------------------------------------------------------------- 의사
  const er = { patients: [null, null, null, null], next: 2 };
  function erTick(gm) {
    er.next -= gm;
    if (er.next <= 0) { er.next = isNight() ? rand(60, 120) : rand(25, 45); spawnPatient(false); }
    for (let i = 0; i < er.patients.length; i++) {
      const p = er.patients[i]; if (!p) continue;
      p.wait -= gm;
      if (p.wait <= 0) {
        removePatient(i); addPerf(-5); state.malpractice += p.case.sev * 1.5;
        notify('🚑 치료가 늦어져 환자 상태가 악화, 전원(轉院)됐어요. (성과 -5, 소송 위험 ↑)', 'bad');
      }
    }
  }
  function spawnPatient(critical) {
    const free = er.patients.findIndex((p) => !p);
    if (free < 0) return;
    const cs = critical ? pick(PATIENT_CASES.filter((c) => c.sev === 3)) : pick(PATIENT_CASES);
    const bed = rooms.hospital.pts.beds[free];
    const mesh = LC.makePerson(0x9fb8d0);
    mesh.rotation.z = Math.PI / 2; mesh.position.set(bed.x + 0.9, 0.85, bed.z);
    scene.add(mesh);
    const lbl = LC.makeLabel(cs.sev === 3 ? '🚨 위급 환자' : '🤒 진료 대기', { bg: cs.sev === 3 ? 'rgba(190,30,30,0.9)' : undefined });
    lbl.position.set(bed.x, 2.2, bed.z); scene.add(lbl);
    er.patients[free] = { case: cs, mesh, lbl, wait: cs.sev === 3 ? 30 : 90, age: Math.floor(rand(8, 85)), sex: pick(['남', '여']) };
    if (sleeping) wake('📟 호출기: 응급실에 환자가 도착했어요!');
    notify(`🚑 ${cs.sev === 3 ? '위급 ' : ''}환자 도착 (${free + 1}번 침대)`, cs.sev === 3 ? 'bad' : '');
  }
  function removePatient(i) {
    const p = er.patients[i]; if (!p) return;
    scene.remove(p.mesh); LC.disposeLabel(p.lbl);
    er.patients[i] = null;
  }
  rooms.hospital.pts.beds.forEach((bed, i) => addI({
    x: bed.x, z: bed.z + 1.1, r: 2.0,
    label: () => { const p = er.patients[i]; if (!p) return null; return onDutyAs('doctor') ? `🩺 ${i + 1}번 침대 환자 진료${p.case.sev === 3 ? ' (위급!)' : ''}` : '🤒 환자 (담당 의사만 진료 가능)'; },
    act: () => { if (onDutyAs('doctor') && er.patients[i]) treatMenu(i); },
  }));
  function treatMenu(i) {
    const p = er.patients[i], cs = p.case;
    const opts = shuffle(cs.options.map((t, k) => ({ t, k })));
    openModal(`🩺 ${i + 1}번 침대 — ${p.age}세 ${p.sex}`, (b) => {
      put(b,
        h('div', { class: 'card' }, h('b', {}, '주증상'), h('p', {}, cs.symptoms), h('b', {}, '검사 소견'), h('p', {}, cs.vitals)),
        h('p', { class: 'muted' }, `중증도 ${'●'.repeat(cs.sev)}${'○'.repeat(3 - cs.sev)} · 남은 골든타임 약 ${Math.round(p.wait)}분`),
        state.rest < 30 ? h('p', { class: 'warn' }, '😵 피곤해서 집중력이 떨어져요. 합병증 위험이 올라갑니다.') : null,
        h('h3', {}, '치료 방침을 결정하세요'),
        h('div', { class: 'col' }, opts.map((o) => h('button', { class: 'ghost left', onclick: () => { closeModal(); treat(i, o.k === 0); } }, o.t))));
    });
  }
  function treat(i, correct) {
    const p = er.patients[i]; if (!p) return;
    const cs = p.case;
    const comp = 0.04 + (state.rest < 30 ? 0.12 : 0) + (state.rest < 15 ? 0.1 : 0);
    if (correct && Math.random() > comp) {
      addPerf(4); state.stats.patients++;
      notify(`✅ 치료 성공 — 진단: ${cs.dx} (성과 +4)`, 'good');
    } else if (correct) {
      addPerf(1); state.malpractice += cs.sev * 0.8; state.stats.patients++;
      notify(`⚠️ 처치는 맞았지만 합병증이 생겼어요. (${cs.dx}, 소송 위험 ↑)`, 'warn');
    } else {
      addPerf(-6); state.malpractice += cs.sev * 2.5;
      notify(`❌ 오진! 실제 진단은 「${cs.dx}」였어요. 환자 가족이 항의합니다. (소송 위험 ↑↑)`, 'bad');
      log(`오진: ${cs.dx}`);
    }
    removePatient(i);
  }
  function lawsuit() {
    const assets = Math.max(0, totalAssets());
    const amount = Math.round(Math.max(50e6, assets * rand(0.3, 0.7)) / 1e6) * 1e6;
    const covered = state.insurance.malpractice ? amount * INSURANCE.malpractice.cover : 0;
    const pay = amount - covered;
    state.money -= pay;
    state.stats.lawsuits++; state.stats.lawsuitLoss += pay;
    state.malpractice *= 0.3;
    const sold = debtCheck();
    if (sleeping) wake('⚖️ 법원 등기우편이 도착했어요.');
    log(`의료소송 패소 — 배상 ${won(amount)}, 본인 부담 ${won(pay)}`);
    openModal('⚖️ 의료소송 패소', (b) => put(b,
      h('p', {}, '과거 진료한 환자 측이 제기한 의료소송에서 패소했어요.'),
      h('div', { class: 'kv' },
        h('span', {}, '배상 판결액'), h('b', { class: 'bad' }, won(amount)),
        h('span', {}, '보험 보장'), h('b', {}, covered ? won(covered) : '없음 (미가입)'),
        h('span', {}, '본인 부담'), h('b', { class: 'bad' }, won(pay)),
        h('span', {}, '현재 잔고'), h('b', {}, won(state.money))),
      sold.length ? h('p', { class: 'bad' }, `잔고 부족으로 강제 처분: ${sold.join(', ')}`) : null,
      h('p', { class: 'muted' }, '의료배상책임보험(든든 보험)에 가입하면 배상액의 70%를 보장받을 수 있어요.'),
      h('div', { class: 'btns' }, h('button', { onclick: closeModal }, '확인'))), { event: true });
  }

  // ---------------------------------------------------------------- 경찰
  const pol = { call: null, next: 15 };
  function policeTick(gm) {
    if (!pol.call) { pol.next -= gm; if (pol.next <= 0) spawnCall(); }
    else {
      pol.call.age += gm;
      if (pol.call.age > 100) { addPerf(-4); notify('📻 출동이 늦어 다른 순찰차가 처리했어요. (성과 -4)', 'warn'); clearCall(); }
    }
  }
  function spawnCall() {
    const def = pick(POLICE_CALLS);
    const i = 1 + Math.floor(Math.random() * (D.N - 1)), j = 1 + Math.floor(Math.random() * (D.N - 1));
    const n = nodePos(i, j);
    const sx = Math.random() < 0.5 ? -1 : 1, sz = Math.random() < 0.5 ? -1 : 1;
    const pos = { x: n.x + sx * (D.R / 2 + 3.5), z: n.z + sz * (D.R / 2 + 3.5) };
    const g = new THREE.Group(); scene.add(g);
    const nPeople = def.danger >= 2 ? 2 : 1;
    for (let k = 0; k < nPeople; k++) { const p = LC.makePerson(new THREE.Color().setHSL(Math.random(), 0.5, 0.45).getHex()); p.position.set(pos.x + (k - 0.5) * 1.4, 0.15, pos.z + 1.2 * sz); p.rotation.y = Math.random() * 6; g.add(p); }
    for (let k = 0; k < 3; k++) { const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.7, 10), LC.lambert(0xff7a1a)); cone.position.set(pos.x - sx * (2 + k * 1.5), 0.35, pos.z - sz * 1.5); g.add(cone); }
    if (def.props === 'crash') {
      const c1 = LC.makeCar(CARS.sedan, '#888888'); c1.position.set(n.x + sx * 2, 0, n.z - sz * 1); c1.rotation.y = 0.5; g.add(c1);
      const c2 = LC.makeCar(CARS.compact, '#3366aa'); c2.position.set(n.x + sx * 4, 0, n.z + sz * 1.5); c2.rotation.y = 2.1; g.add(c2);
    }
    const lbl = LC.makeLabel('🚨 ' + def.type, { bg: 'rgba(30,60,160,0.9)' }); lbl.position.set(pos.x, 3, pos.z); g.add(lbl);
    const it = addI({ x: pos.x, z: pos.z, r: 4, label: () => (onDutyAs('police') ? `🚨 현장 처리: ${def.type}` : null), act: () => callMenu() });
    pol.call = { def, pos, age: 0, g, it, lbl };
    notify(`📻 무전: 「${def.type}」 신고 접수! 지도 표시 위치로 출동하세요.`, 'bad');
  }
  function clearCall() {
    if (!pol.call) return;
    LC.disposeLabel(pol.call.lbl);
    scene.remove(pol.call.g); removeI(pol.call.it);
    pol.call = null; pol.next = rand(40, 90);
  }
  function callMenu() {
    const c = pol.call; if (!c) return;
    const opts = shuffle(c.def.options.map((t, k) => ({ t, k })));
    openModal(`🚨 ${c.def.type}`, (b) => put(b,
      h('p', {}, c.def.desc),
      h('p', { class: 'muted' }, `위험도 ${'▲'.repeat(c.def.danger)}${'△'.repeat(3 - c.def.danger)} · 신고 후 ${Math.round(c.age)}분 경과`),
      h('h3', {}, '어떻게 대응할까요?'),
      h('div', { class: 'col' }, opts.map((o) => h('button', { class: 'ghost left', onclick: () => { closeModal(); resolveCall(o.k === 0); } }, o.t)))));
  }
  function resolveCall(correct) {
    const c = pol.call; if (!c) return;
    const age = c.age, danger = c.def.danger;
    state.stats.calls++;
    if (correct) { const s = age < 30 ? 5 : age < 60 ? 3 : 1; addPerf(s); notify(`👍 「${c.def.type}」 원만히 처리 (성과 +${s}${age < 30 ? ', 신속 출동' : ''})`, 'good'); }
    else { addPerf(-4); notify(`👎 부적절한 대응으로 민원이 접수됐어요. (성과 -4)`, 'warn'); }
    log(`출동 처리: ${c.def.type} (${correct ? '적절' : '부적절'})`);
    clearCall();
    riskRoll(danger, !correct, '경찰');
  }
  function riskRoll(danger, wrong, who) {
    if (!danger) return;
    const fat = state.rest < 30 ? 1.8 : 1;
    const deathP = danger * 0.0015 * (wrong ? 4 : 1) * fat;
    const injP = danger * 0.03 * (wrong ? 3 : 1) * fat;
    const r = Math.random();
    if (r < deathP) die(`근무 중 순직 (${who})`);
    else if (r < deathP + injP) injure(danger, true, '현장에서 상대의 저항으로 부상을 입었어요.');
  }

  // ---------------------------------------------------------------- 소방관
  const fire = { active: null, next: 40 };
  const flameTex = LC.canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 40, 2, 32, 36, 30);
    gr.addColorStop(0, 'rgba(255,250,200,1)'); gr.addColorStop(0.35, 'rgba(255,170,40,0.95)'); gr.addColorStop(0.7, 'rgba(230,60,10,0.6)'); gr.addColorStop(1, 'rgba(120,20,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  const smokeTex = LC.canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(70,70,70,0.8)'); gr.addColorStop(1, 'rgba(70,70,70,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  function fireTick(gm) {
    if (!fire.active) { fire.next -= gm; if (fire.next <= 0) startFire(); return; }
    const f = fire.active;
    f.age += gm; f.hp = Math.min(160, f.hp + gm * 0.9);
    if (f.age > 90) { addPerf(-8); notify('🔥 진압이 늦어 건물이 전소됐어요... (성과 -8)', 'bad'); log('화재 진압 실패'); endFire(null); }
  }
  function startFire() {
    const b = pick(world.generics);
    const g = new THREE.Group(); scene.add(g);
    const flames = [], smoke = [];
    for (let k = 0; k < 12; k++) {
      const side = k % 4;
      const along = (Math.random() - 0.5) * 0.8;
      const y = rand(1.5, Math.min(b.h - 1, 16));
      let x = b.x, z = b.z;
      if (side === 0) { x += along * b.w; z += b.d / 2 + 0.8; }
      else if (side === 1) { x += along * b.w; z -= b.d / 2 + 0.8; }
      else if (side === 2) { x += b.w / 2 + 0.8; z += along * b.d; }
      else { x -= b.w / 2 + 0.8; z += along * b.d; }
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.position.set(x, y, z); s.userData.base = rand(3.5, 6.5); s.userData.ph = Math.random() * 6;
      g.add(s); flames.push(s);
    }
    for (let k = 0; k < 8; k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true }));
      s.position.set(b.x + rand(-4, 4), b.h + rand(2, 20), b.z + rand(-4, 4)); s.userData.base = rand(8, 14);
      g.add(s); smoke.push(s);
    }
    fire.active = { b, hp: 100, age: 0, g, flames, smoke, haz: 0 };
    if (sleeping) wake('🔔 출동 벨이 울립니다!');
    notify('🔥 화재 출동! 소방차를 타고 표시된 건물로 가서 마우스 왼쪽 버튼으로 방수하세요.', 'bad');
  }
  function endFire(success) {
    const f = fire.active; if (!f) return;
    for (const s of f.flames.concat(f.smoke)) s.material.dispose();
    scene.remove(f.g);
    fire.active = null;
    fire.next = rand(120, 240) * (isNight() ? 1.4 : 1);
    if (success) {
      addPerf(8); state.job.overtime += 80000; state.stats.fires++;
      notify('🧯 화재 진압 완료! (성과 +8, 출동수당 +8만)', 'good'); log('화재 진압 성공');
    }
  }
  // 물줄기
  const waterTex = LC.canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 1, 16, 16, 15); gr.addColorStop(0, 'rgba(220,240,255,0.95)'); gr.addColorStop(1, 'rgba(160,200,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
  const drops = [];
  for (let i = 0; i < 70; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: waterTex, transparent: true, depthWrite: false })); s.visible = false; s.scale.set(0.5, 0.5, 1); scene.add(s); drops.push({ s, life: 0, v: new THREE.Vector3() }); }
  let dropAcc = 0;
  const camDir = new THREE.Vector3();
  function hoseAvailable() {
    return onDutyAs('firefighter') && !state.inCar && fire.active && Math.hypot(state.pos.x - jobCars.firefighter.x, state.pos.z - jobCars.firefighter.z) < 45;
  }
  function updateFire(dt) {
    const t = performance.now() / 1000;
    const f = fire.active;
    if (f) {
      const k = 0.35 + 0.65 * Math.min(1, f.hp / 100);
      for (const s of f.flames) { const sc = s.userData.base * k * (0.85 + 0.25 * Math.sin(t * 9 + s.userData.ph)); s.scale.set(sc, sc * 1.3, 1); }
      for (const s of f.smoke) { s.position.y += dt * 1.5; if (s.position.y > f.b.h + 26) s.position.y = f.b.h + 2; const sc = s.userData.base * k; s.scale.set(sc, sc, 1); }
      // 위험 노출
      const edge = Math.max(0, Math.hypot(state.pos.x - f.b.x, state.pos.z - f.b.z) - Math.max(f.b.w, f.b.d) / 2);
      if (!state.inCar && edge < 12 && onDutyAs('firefighter')) {
        f.haz += dt;
        if (f.haz >= 1) {
          f.haz -= 1;
          const fat = state.rest < 30 ? 2 : 1, near = edge < 5 ? 2 : 1, int = f.hp / 100;
          const r = Math.random();
          if (r < 0.0006 * int * fat * near) { die('화재 진압 중 순직 (소방관)'); return; }
          if (r < 0.0006 * int * fat * near + 0.003 * int * fat) { injure(2, true, '화재 현장에서 화상을 입었어요.'); return; }
        }
      }
      heatLevel = edge < 12 && !state.inCar ? (1 - edge / 12) * Math.min(1, f.hp / 100) : 0;
    } else heatLevel = 0;
    // 방수
    const spraying = mouseDown && hoseAvailable() && !uiOpen;
    if (spraying) {
      camera.getWorldDirection(camDir);
      dropAcc += dt * 45;
      while (dropAcc > 1) {
        dropAcc -= 1;
        const d = drops.find((x) => x.life <= 0);
        if (d) { d.life = 1.1; d.s.visible = true; d.s.position.copy(camera.position).addScaledVector(camDir, 0.8).y -= 0.35; d.v.copy(camDir).multiplyScalar(24).add(new THREE.Vector3(rand(-0.6, 0.6), 2.5 + rand(-0.5, 0.5), rand(-0.6, 0.6))); }
      }
      const b = f.b;
      const to = new THREE.Vector3(b.x - camera.position.x, Math.min(b.h, 12) * 0.5 - camera.position.y, b.z - camera.position.z);
      const dist = to.length();
      const rad = Math.max(b.w, b.d) / 2 + 2;
      if (dist < 42 && camDir.angleTo(to) < Math.atan2(rad, dist)) {
        f.hp -= dt * 13;
        if (f.hp <= 0) endFire(true);
      }
    }
    for (const d of drops) {
      if (d.life <= 0) continue;
      d.life -= dt; d.v.y -= 9.8 * dt; d.s.position.addScaledVector(d.v, dt);
      if (d.life <= 0 || d.s.position.y < 0) { d.life = 0; d.s.visible = false; }
    }
  }
  let heatLevel = 0;

  // ================================================================ RISK / DEATH
  function injure(sev, publicDuty, text) {
    const hours = sev >= 3 ? 72 : sev === 2 ? 36 : 12;
    state.health = Math.max(5, state.health - 20 * sev);
    let bill = 0;
    if (!publicDuty) { bill = sev * 2e6; if (state.insurance.accident) bill *= 1 - INSURANCE.accident.cover; }
    state.money -= bill;
    state.stats.injuries++;
    if (sleeping) sleeping = null;
    const j = state.job;
    if (j && j.active != null) { j.handled[j.active] = 'done'; j.active = null; clearJobTasks(); }
    if (state.inCar) exitCar(true);
    returnJobCar();
    const hp = P.hospital;
    setPos(hp.entry.x, hp.entry.z + 1); state.inside = null; look.yaw = Math.PI;
    state.hospitalUntil = state.time + hours * 60;
    advanceTime(hours * 60, 'hospital');
    if (mode !== 'play') return;
    state.hospitalUntil = 0;
    state.health = Math.max(state.health, 70);
    fadeFlash();
    log(`부상 입원 ${hours}시간: ${text}`);
    openModal('🚑 부상으로 입원', (b) => put(b,
      h('p', {}, text),
      h('div', { class: 'kv' },
        h('span', {}, '입원 기간'), h('b', {}, `${hours}시간`),
        h('span', {}, '병원비'), h('b', {}, publicDuty ? '0원 (공상 처리)' : won(bill) + (state.insurance.accident ? ' (상해보험 적용)' : '')),
        h('span', {}, '건강'), h('b', {}, `${Math.round(state.health)}`)),
      h('p', { class: 'muted' }, '입원 기간 동안의 근무는 병가로 처리됐어요.'),
      h('div', { class: 'btns' }, h('button', { onclick: closeModal }, '퇴원하기'))), { event: true });
    debtCheck();
  }

  function die(cause) {
    if (mode !== 'play') return;
    mode = 'dead';
    sleeping = null;
    localStorage.removeItem(SAVE_KEY);
    if (document.pointerLockElement) document.exitPointerLock();
    $('sleep').classList.add('hidden');
    $('modal').classList.add('hidden');
    $('hud').classList.add('hidden');
    const j = state.job;
    const body = $('death-body'); body.innerHTML = '';
    put(body,
      h('p', { class: 'cause' }, cause),
      h('div', { class: 'kv' },
        h('span', {}, '이름'), h('b', {}, state.name),
        h('span', {}, '생존 기간'), h('b', {}, `${dayOf(state.time)}일 (${dateLabel(state.time)})`),
        h('span', {}, '마지막 직업'), h('b', {}, j ? `${JOBS[j.id].name} · ${jobTitle(j)} (${yearsOf(j)}년차)` : '무직'),
        h('span', {}, '최종 자산'), h('b', {}, won(totalAssets())),
        h('span', {}, '누적 소득'), h('b', {}, won(state.stats.totalIncome)),
        h('span', {}, '근무 / 진료 / 출동 / 화재진압'), h('b', {}, `${state.stats.shifts} / ${state.stats.patients} / ${state.stats.calls} / ${state.stats.fires}`),
        h('span', {}, '부상 / 소송'), h('b', {}, `${state.stats.injuries}회 / ${state.stats.lawsuits}회`)),
      h('p', { class: 'muted' }, '저장 데이터가 삭제되었습니다. 새로운 인생을 시작하세요.'));
    $('death').classList.remove('hidden');
  }

  // ================================================================ SLEEP
  function sleepMenu(where, quality) {
    if (where === 'home' && onDuty()) { notify('근무 중에는 집에서 잘 수 없어요.', 'warn'); return; }
    const now = state.time;
    const at = (hh) => { let t = Math.floor(now / 1440) * 1440 + hh * 60; if (t <= now + 30) t += 1440; return t; };
    openModal(where === 'bunk' ? '🛏️ 쪽잠' : '🛏️ 잠자기', (b) => {
      put(b, h('p', { class: 'muted' }, `지금 ${fmtClock(now)} · 😴 수면 ${Math.round(state.rest)} · 🍚 포만감 ${Math.round(state.hunger)} · 수면 품질 x${quality}`));
      const opts = [];
      if (where === 'bunk') {
        const j = state.job, blk = dutyBlocks().find((x) => x.start === j.active);
        if (blk) opts.push(['근무 끝날 때까지 (호출 시 기상)', blk.end]);
        opts.push(['2시간', now + 120], ['4시간', now + 240]);
      } else {
        const nb = state.job ? nextBlock() : null;
        if (nb && nb.start - 90 > now) opts.push([`다음 근무 1시간 30분 전 (${whenLabel(nb.start - 90)})`, nb.start - 90]);
        opts.push(['아침 06:00까지', at(6)], ['아침 07:00까지', at(7)], ['8시간', now + 480], ['3시간', now + 180], ['1시간 낮잠', now + 60]);
      }
      put(b, h('div', { class: 'col' }, opts.map(([l, t]) => h('button', { class: 'ghost left', onclick: () => { closeModal(); startSleep(t, quality, where); } }, `${l} — ${Math.round((t - now) / 6) / 10}시간`))));
    });
  }
  function startSleep(until, quality, where) {
    sleeping = { until, quality, where };
    $('sleep').classList.remove('hidden');
  }
  function wake(reason) {
    if (!sleeping) return;
    sleeping = null;
    $('sleep').classList.add('hidden');
    if (reason) notify(reason, 'warn');
    saveGame(true);
  }
  function updateSleep(dt) {
    const step = Math.min(dt * C.SLEEP_MIN_PER_SEC, sleeping.until - state.time);
    if (step > 0) advanceTime(step, 'sleep');
    if (sleeping && state.time >= sleeping.until - 0.01) { sleeping = null; $('sleep').classList.add('hidden'); notify(`⏰ 기상! ${fmtClock(state.time)} · 수면 ${Math.round(state.rest)}`, 'good'); saveGame(true); }
    $('sleep-clock').textContent = fmtClock(state.time);
    $('sleep-sub').textContent = `${dateLabel(state.time)} · 😴 ${Math.round(state.rest)} · E: 일어나기`;
  }

  // ================================================================ MENUS
  function openModal(title, build, opts = {}) {
    if (opts.event && uiOpen) { modalQueue.push([title, build]); return; }
    uiOpen = 'modal';
    keys.clear(); mouseDown = false;
    if (document.pointerLockElement) document.exitPointerLock();
    $('modal-title').textContent = title;
    const body = $('modal-body'); body.innerHTML = '';
    build(body);
    $('modal').classList.remove('hidden');
  }
  function closeModal() {
    $('modal').classList.add('hidden');
    uiOpen = null;
    if (modalQueue.length && mode === 'play') { const [t, b] = modalQueue.shift(); openModal(t, b); }
  }
  $('modal-close').onclick = closeModal;

  function martMenu(pl) {
    openModal(`🏪 ${pl.name}`, (b) => {
      put(b, h('p', { class: 'muted' }, `잔고 ${won(state.money)} · 🍚 ${Math.round(state.hunger)} · 😴 ${Math.round(state.rest)} — 산 물건은 가방(Tab)에 들어가요.`));
      const list = h('div', { class: 'list' });
      for (const it of MART_ITEMS) {
        const eff = it.hunger ? `🍚 +${it.hunger}` : it.rest ? `😴 +${it.rest} (카페인)` : it.desc;
        put(list, h('div', { class: 'row' },
          h('div', { class: 'row-main' }, h('b', {}, `${it.icon} ${it.name}`), h('span', { class: 'muted' }, `${eff} · 보유 ${state.inv[it.id] || 0}`)),
          h('div', { class: 'btns tight' },
            !it.cook ? h('button', { class: 'ghost', disabled: state.money < it.price, onclick: () => { buy(it); useItem(it.id); martMenu(pl); } }, '바로 먹기') : null,
            h('button', { disabled: state.money < it.price, onclick: () => { buy(it); martMenu(pl); } }, won(it.price)))));
      }
      put(b, list);
    });
  }
  function buy(it) { if (state.money < it.price) return; state.money -= it.price; state.inv[it.id] = (state.inv[it.id] || 0) + 1; }
  function useItem(id) {
    const it = MART_ITEMS.find((x) => x.id === id);
    if (!it || !state.inv[id]) return false;
    if (it.cook) { notify('식재료는 집 냉장고에서 요리할 수 있어요.', 'warn'); return false; }
    state.inv[id]--; if (!state.inv[id]) delete state.inv[id];
    if (it.hunger) state.hunger = clamp(state.hunger + it.hunger, 0, 100);
    if (it.caffeine) {
      const day = dayOf(state.time);
      if (state.caffeine.day !== day) state.caffeine = { day, n: 0 };
      if (++state.caffeine.n > C.CAFFEINE_MAX) { notify('☕ 카페인 과다 — 더 이상 효과가 없어요.', 'warn'); return true; }
    }
    if (it.rest) state.rest = clamp(state.rest + it.rest, 0, 100);
    notify(`${it.icon} ${it.name} 먹었어요.`);
    return true;
  }
  function quickEat() {
    const foods = MART_ITEMS.filter((x) => x.hunger && state.inv[x.id]).sort((a, b) => b.hunger - a.hunger);
    if (!foods.length) { notify('가방에 먹을 게 없어요. 편의점에서 사세요.', 'warn'); return; }
    if (state.hunger > 95) { notify('배불러요.'); return; }
    useItem(foods[0].id);
  }
  function fridgeMenu() {
    openModal('🧊 냉장고', (b) => {
      const n = state.inv.groceries || 0;
      put(b, h('p', {}, `식재료 ${n}개 · 🍚 포만감 ${Math.round(state.hunger)}`),
        h('p', { class: 'muted' }, '식재료 1개로 집밥을 만들어요. (40분 소요, 포만감 +65, 건강 +2)'),
        h('div', { class: 'btns' },
          h('button', { disabled: !n, onclick: () => {
            state.inv.groceries--; if (!state.inv.groceries) delete state.inv.groceries;
            closeModal(); advanceTime(40, 'awake');
            if (mode !== 'play') return;
            state.hunger = clamp(state.hunger + 65, 0, 100); state.health = clamp(state.health + 2, 0, 100);
            notify('🍳 집밥을 해먹었어요. (40분 경과)', 'good');
          } }, '🍳 요리해서 먹기'),
          h('button', { class: 'ghost', onclick: closeModal }, '닫기')));
    });
  }
  function restaurantMenu() {
    openModal('🍲 한끼 식당', (b) => {
      put(b, h('p', { class: 'muted' }, `잔고 ${won(state.money)} · 🍚 ${Math.round(state.hunger)} — 식사하는 동안 시간이 흘러요.`));
      const list = h('div', { class: 'list' });
      for (const m of RESTAURANT_MENU) {
        put(list, h('div', { class: 'row' },
          h('div', { class: 'row-main' }, h('b', {}, `${m.icon} ${m.name}`), h('span', { class: 'muted' }, `🍚 +${m.hunger}${m.health ? ` · ❤️ +${m.health}` : ''} · ${m.minutes}분`)),
          h('button', { disabled: state.money < m.price, onclick: () => {
            state.money -= m.price; closeModal(); advanceTime(m.minutes, 'awake');
            if (mode !== 'play') return;
            state.hunger = clamp(state.hunger + m.hunger, 0, 100);
            if (m.health) state.health = clamp(state.health + m.health, 0, 100);
            notify(`${m.icon} ${m.name} 맛있게 먹었어요. (${m.minutes}분 경과)`, 'good');
          } }, won(m.price))));
      }
      put(b, list);
    });
  }
  function clinicMenu() {
    const missing = 100 - state.health;
    const cost = Math.round(missing * 20000 * (state.insurance.accident ? 0.2 : 1) / 1000) * 1000;
    openModal('🏥 원무과', (b) => put(b,
      h('p', {}, `현재 건강 ${Math.round(state.health)} / 100`),
      missing < 3 ? h('p', { class: 'good' }, '건강 상태가 양호해요.') : h('p', {}, `치료하면 건강을 100으로 회복해요. (2시간 소요)${state.insurance.accident ? ' · 상해보험 80% 적용' : ''}`),
      h('div', { class: 'btns' },
        h('button', { disabled: missing < 3 || state.money < cost, onclick: () => {
          state.money -= cost; closeModal(); advanceTime(120, 'awake');
          if (mode !== 'play') return;
          state.health = 100; notify(`🏥 치료 완료 (-${won(cost)})`, 'good');
        } }, `치료받기 ${won(cost)}`),
        h('button', { class: 'ghost', onclick: closeModal }, '닫기'))));
  }
  function homeCard(pl) {
    return h('div', { class: 'kv' },
      h('span', {}, '월세 (월급날 납부)'), h('b', {}, won(pl.rent)),
      pl.price ? [h('span', {}, '매매가'), h('b', {}, won(pl.price))] : null,
      h('span', {}, '수면 품질'), h('b', {}, `x${pl.quality}`),
      pl.upkeep ? [h('span', {}, '관리비 (소유 시)'), h('b', {}, won(pl.upkeep))] : null);
  }
  function homeOfferMenu(pl) {
    openModal(`${pl.icon} ${pl.name}`, (b) => put(b, homeCard(pl),
      h('p', { class: 'muted' }, `잔고 ${won(state.money)}`),
      h('div', { class: 'btns' },
        h('button', { onclick: () => { rentHome(pl.id); closeModal(); } }, '월세 계약 (보증금 = 월세 1달치)'),
        pl.price ? h('button', { disabled: state.money < pl.price, onclick: () => { buyHome(pl.id); closeModal(); } }, `매매 ${won(pl.price)}`) : null,
        h('button', { class: 'ghost', onclick: closeModal }, '닫기'))));
  }
  function rentHome(id) {
    const pl = PLACES[id];
    if (state.money < pl.rent) { notify('보증금(월세 1달치)이 부족해요.', 'warn'); return; }
    state.money -= pl.rent;
    state.rented.push(id);
    notify(`🔑 ${pl.name} 월세 계약 완료! 이제 이 집에서 잘 수 있어요.`, 'good');
    log(`${pl.name} 월세 계약`);
  }
  function buyHome(id) {
    const pl = PLACES[id];
    if (state.money < pl.price) return;
    state.money -= pl.price;
    state.owned.push(id);
    const i = state.rented.indexOf(id); if (i >= 0) state.rented.splice(i, 1);
    notify(`🏠 ${pl.name} 매매 완료! 내 집 마련 성공!`, 'good');
    log(`${pl.name} 구매 ${won(pl.price)}`);
    saveGame(true);
  }
  function realEstateMenu() {
    openModal('🔑 행복 부동산', (b) => {
      put(b, h('p', { class: 'muted' }, `잔고 ${won(state.money)} · 월세는 월급날마다 빠져나가요. 사는 곳이 최소 한 곳은 있어야 해요.`));
      const list = h('div', { class: 'list' });
      for (const id of ['gosiwon', 'studio', 'apartment', 'house', 'penthouse']) {
        const pl = PLACES[id];
        const own = state.owned.includes(id), rent = state.rented.includes(id);
        const homes = state.owned.length + state.rented.length;
        put(list, h('div', { class: 'row' },
          h('div', { class: 'row-main' },
            h('b', {}, `${pl.icon} ${pl.name}${own ? ' (소유)' : rent ? ' (월세 중)' : ''}`),
            h('span', {}, `월세 ${won(pl.rent)}${pl.price ? ` · 매매 ${won(pl.price)}` : ''} · 수면 x${pl.quality}`)),
          h('div', { class: 'btns tight' },
            h('button', { class: 'ghost', onclick: () => { state.waypoint = { x: P[id].entry.x, z: P[id].entry.z, label: pl.name }; closeModal(); notify(`📍 ${pl.name} 위치를 표시했어요.`); } }, '📍'),
            !own && !rent ? h('button', { class: 'ghost', disabled: state.money < pl.rent, onclick: () => { rentHome(id); realEstateMenu(); } }, '월세') : null,
            rent ? h('button', { class: 'danger', disabled: homes <= 1, onclick: () => { state.rented.splice(state.rented.indexOf(id), 1); notify(`${pl.name} 월세 계약 해지`); realEstateMenu(); } }, '해지') : null,
            !own && pl.price ? h('button', { disabled: state.money < pl.price, onclick: () => { buyHome(id); realEstateMenu(); } }, '매매') : null,
            own ? h('button', { class: 'danger', disabled: homes <= 1, onclick: () => { state.owned.splice(state.owned.indexOf(id), 1); state.money += pl.price * C.HOUSE_SELL_RATE; notify(`${pl.name} 매도 (+${won(pl.price * C.HOUSE_SELL_RATE)})`); realEstateMenu(); } }, '매도') : null)));
      }
      put(b, list);
    });
  }
  function insuranceMenu() {
    openModal('🛡️ 든든 보험', (b) => {
      put(b, h('p', { class: 'muted' }, '보험료는 월급날마다 자동으로 납부돼요.'));
      const list = h('div', { class: 'list' });
      for (const [k, ins] of Object.entries(INSURANCE)) {
        put(list, h('div', { class: 'row' },
          h('div', { class: 'row-main' }, h('b', {}, `${ins.icon} ${ins.name}${state.insurance[k] ? ' (가입 중)' : ''}`), h('span', {}, `월 ${won(ins.monthly)}`), h('span', { class: 'muted' }, ins.desc)),
          state.insurance[k]
            ? h('button', { class: 'danger', onclick: () => { state.insurance[k] = false; insuranceMenu(); } }, '해지')
            : h('button', { onclick: () => { state.insurance[k] = true; notify(`🛡️ ${ins.name} 가입 완료`, 'good'); insuranceMenu(); } }, '가입')));
      }
      put(b, list);
    });
  }
  function dealerMenu() {
    openModal('🚗 드림 모터스', (b) => {
      put(b, h('p', { class: 'muted' }, `잔고 ${won(state.money)} · 차량 유지비 월 ${won(C.CAR_UPKEEP)}/대 · 산 차는 매장 앞에 주차돼요.`));
      const list = h('div', { class: 'list' });
      for (const [id, d] of Object.entries(CARS)) {
        if (d.hidden) continue;
        put(list, h('div', { class: 'row' },
          h('div', { class: 'row-main' }, h('b', {}, h('span', { class: 'swatch', style: `background:${d.color}` }), ` ${d.name}`), h('span', {}, `최고 ${Math.round(d.max * 3.6)}km/h · 가속 ${d.accel} · 핸들링 ${d.turn}`)),
          h('button', { disabled: state.money < d.price, onclick: () => { buyCar(id); dealerMenu(); } }, won(d.price))));
      }
      put(b, list);
      if (state.cars.length) {
        put(b, h('h3', {}, '내 차'));
        const mine = h('div', { class: 'list' });
        for (const c of state.cars) put(mine, h('div', { class: 'row' },
          h('div', { class: 'row-main' }, h('b', {}, `${CARS[c.model].name} #${c.id}`)),
          h('div', { class: 'btns tight' },
            h('button', { class: 'ghost', onclick: () => { const v = vehicleById('my-' + c.id); state.waypoint = { x: v.x, z: v.z, label: '내 차' }; closeModal(); } }, '📍'),
            h('button', { class: 'danger', onclick: () => { sellCar(c, C.CAR_SELL_RATE); dealerMenu(); } }, `판매 ${won(CARS[c.model].price * C.CAR_SELL_RATE)}`))));
        put(b, mine);
      }
    });
  }
  function buyCar(model) {
    const d = CARS[model]; if (state.money < d.price) return;
    state.money -= d.price;
    const pl = P.cardealer;
    let pos = { x: pl.x - 24, z: pl.front + 5 };
    for (let k = 0; k < 9; k++) {
      const c = { x: pl.x - 24 + k * 6, z: pl.front + 5 };
      if (!vehicles.some((v) => Math.hypot(v.x - c.x, v.z - c.z) < 3.5)) { pos = c; break; }
    }
    const rec = { id: state.nextCarId++, model, x: pos.x, z: pos.z, a: -Math.PI / 2 };
    state.cars.push(rec);
    addVehicle({ id: 'my-' + rec.id, model, x: rec.x, z: rec.z, a: rec.a, owner: 'me', rec });
    notify(`🚗 ${d.name} 구매! 매장 앞에서 F로 타세요.`, 'good');
    log(`${d.name} 구매`);
    saveGame(true);
  }
  function sellCar(c, rate, silent) {
    const v = vehicleById('my-' + c.id);
    if (v && state.inCar === v.id) return;
    if (v) removeVehicle(v);
    state.cars.splice(state.cars.indexOf(c), 1);
    state.money += CARS[c.model].price * rate;
    if (!silent) notify(`🚗 ${CARS[c.model].name} 판매 (+${won(CARS[c.model].price * rate)})`);
  }

  // ---------------------------------------------------------------- 휴대폰
  let phoneTab = 'status';
  function openPhone(tab) {
    if (tab) phoneTab = tab;
    const tabs = [['status', '내 상태'], ['schedule', '근무'], ['jobs', '구직'], ['bag', '가방'], ['pay', '급여'], ['log', '기록']];
    openModal('📱 휴대폰', (b) => {
      put(b, h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: k === phoneTab ? '' : 'ghost', onclick: () => openPhone(k) }, l))));
      const body = h('div', { class: 'tabbody' });
      put(b, body);
      ({ status: phoneStatus, schedule: phoneSchedule, jobs: phoneJobs, bag: phoneBag, pay: phonePay, log: phoneLog })[phoneTab](body);
    });
  }
  function phoneStatus(b) {
    const homes = state.owned.map((id) => PLACES[id].name + '(소유)').concat(state.rented.map((id) => PLACES[id].name + '(월세)'));
    const risk = state.malpractice;
    put(b, h('div', { class: 'kv' },
      h('span', {}, '이름'), h('b', {}, state.name),
      h('span', {}, '날짜'), h('b', {}, `${dateLabel(state.time)} ${fmtClock(state.time)}`),
      h('span', {}, '🍚 포만감 / 😴 수면 / ❤️ 건강'), h('b', {}, `${Math.round(state.hunger)} / ${Math.round(state.rest)} / ${Math.round(state.health)}`),
      h('span', {}, '현금'), h('b', {}, won(state.money)),
      h('span', {}, '총 자산'), h('b', {}, won(totalAssets())),
      h('span', {}, '거주지'), h('b', {}, homes.join(', ')),
      h('span', {}, '차량'), h('b', {}, state.cars.map((c) => CARS[c.model].name).join(', ') || '없음'),
      h('span', {}, '보험'), h('b', {}, Object.entries(INSURANCE).filter(([k]) => state.insurance[k]).map(([, i]) => i.name).join(', ') || '없음'),
      risk > 0.3 ? [h('span', {}, '⚖️ 의료소송 위험'), h('b', { class: risk > 8 ? 'bad' : risk > 3 ? 'warn' : '' }, risk > 8 ? '매우 높음' : risk > 3 ? '높음' : '보통')] : null,
      h('span', {}, '누적 소득'), h('b', {}, won(state.stats.totalIncome)),
      h('span', {}, '생존 일수'), h('b', {}, `${dayOf(state.time)}일`)));
  }
  function phoneSchedule(b) {
    const j = state.job;
    if (!j) { put(b, h('p', {}, '직업이 없어요. 「구직」 탭에서 지원하세요.')); return; }
    const d = JOBS[j.id], annual = annualSalary(j);
    const nextRaiseDay = dayOf(j.hireTime) + yearsOf(j) * YEAR_DAYS;
    put(b, h('div', { class: 'kv' },
      h('span', {}, '직업'), h('b', {}, `${d.icon} ${d.name} · ${jobTitle(j)}`),
      h('span', {}, '연차'), h('b', {}, `${yearsOf(j)}년차 (다음 호봉 인상: ${nextRaiseDay}일차)`),
      h('span', {}, '현재 연봉'), h('b', {}, `${won(annual)} (+${Math.round(d.raise * 100)}%/년)`),
      h('span', {}, '월급 (세전)'), h('b', {}, won(annual / C.MONTHS_PER_YEAR)),
      h('span', {}, '이번 달 성과 / 결근'), h('b', {}, `${j.monthPerf} / ${j.monthAbs}회`),
      h('span', {}, '누적 결근 경고'), h('b', {}, `${j.absences} / ${C.ABSENCE_LIMIT}`),
      h('span', {}, '근무 형태'), h('b', {}, d.schedule)));
    put(b, h('h3', {}, '앞으로의 근무'));
    const list = h('div', { class: 'list' });
    const now = state.time;
    for (const blk of dutyBlocks().filter((x) => x.end > now).slice(0, 8)) {
      const st = j.handled[blk.start];
      put(list, h('div', { class: 'row' }, h('div', { class: 'row-main' },
        h('b', {}, `${whenLabel(blk.start)} → ${whenLabel(blk.end)}`),
        h('span', { class: 'muted' }, `${Math.round((blk.end - blk.start) / 60)}시간${blk.call ? ' · 응급콜' : ''}${st === 'active' ? ' · 근무 중' : st === 'absent' ? ' · 결근' : ''}`))));
    }
    put(b, list);
  }
  function phoneJobs(b) {
    put(b, h('p', { class: 'muted' }, '지원하면 바로 채용돼요. 근무지에 있는 출퇴근 기록기에서 출근 체크를 해야 근무가 인정돼요.'));
    const list = h('div', { class: 'list' });
    for (const [id, d] of Object.entries(JOBS)) {
      const cur = state.job && state.job.id === id;
      put(list, h('div', { class: 'row tall' },
        h('div', { class: 'row-main' },
          h('b', {}, `${d.icon} ${d.name}`),
          h('span', {}, `연봉 ${won(d.salary)} (연차당 +${Math.round(d.raise * 100)}%) · 근무지 ${PLACES[d.place].name}`),
          h('span', {}, `위험: ${'★'.repeat(d.riskStars)}${'☆'.repeat(4 - d.riskStars)} ${d.risk} · 업무강도: ${'★'.repeat(d.workStars)}${'☆'.repeat(5 - d.workStars)}`),
          h('span', {}, `근무: ${d.schedule}`),
          h('span', { class: 'muted' }, d.desc),
          h('span', { class: 'muted' }, '⚠️ ' + d.riskText)),
        cur ? h('button', { class: 'danger', disabled: onDuty(), onclick: () => { settleJob('퇴사'); openPhone('jobs'); } }, '퇴사')
            : h('button', { disabled: onDuty(), onclick: () => { hire(id); openPhone('schedule'); } }, state.job ? '이직' : '지원')));
    }
    put(b, list);
  }
  function phoneBag(b) {
    const ids = Object.keys(state.inv);
    if (!ids.length) { put(b, h('p', {}, '가방이 비었어요.')); return; }
    const list = h('div', { class: 'list' });
    for (const id of ids) {
      const it = MART_ITEMS.find((x) => x.id === id);
      put(list, h('div', { class: 'row' },
        h('div', { class: 'row-main' }, h('b', {}, `${it.icon} ${it.name} × ${state.inv[id]}`), h('span', { class: 'muted' }, it.hunger ? `🍚 +${it.hunger}` : it.rest ? `😴 +${it.rest}` : it.desc)),
        it.cook ? null : h('button', { onclick: () => { useItem(id); openPhone('bag'); } }, '먹기')));
    }
    put(b, list);
  }
  function phonePay(b) {
    if (!state.payslips.length) { put(b, h('p', {}, `아직 월급날이 오지 않았어요. 다음 월급날: ${nextPayday(dayOf(state.time))}일차 0시`)); return; }
    for (const s of state.payslips.slice(0, 4)) {
      put(b, h('div', { class: 'card' }, h('b', {}, s.title),
        h('div', { class: 'kv small' }, s.lines.map(([l, v]) => [h('span', {}, l), h('b', { class: v < 0 ? 'bad' : '' }, won(v))]),
          h('span', {}, '실수령'), h('b', { class: s.total >= 0 ? 'good' : 'bad' }, won(s.total)))));
    }
  }
  function phoneLog(b) { put(b, h('div', { class: 'loglist' }, state.log.slice(0, 40).map((l) => h('div', {}, l)))); }

  // ---------------------------------------------------------------- 지도
  function openMap() {
    openModal('🗺️ 시티 지도', (b) => {
      const cv = h('canvas', { width: 560, height: 560, class: 'bigmap' });
      put(b, cv);
      drawMap(cv.getContext('2d'), 560, true);
    });
  }

  function pauseMenu() {
    openModal('⏸️ 일시정지', (b) => put(b,
      h('div', { class: 'kv' },
        h('span', {}, '날짜'), h('b', {}, `${dateLabel(state.time)} ${fmtClock(state.time)}`),
        h('span', {}, '직업'), h('b', {}, state.job ? `${JOBS[state.job.id].name} · ${jobTitle()}` : '무직')),
      h('div', { class: 'btns' },
        h('button', { onclick: closeModal }, '계속하기'),
        h('button', { class: 'ghost', onclick: () => { saveGame(); } }, '💾 저장'),
        h('button', { class: 'ghost', onclick: () => openPhone() }, '📱 휴대폰'),
        h('button', { class: 'danger', onclick: () => { if (confirm('타이틀로 돌아갈까요? 마지막 저장 이후 진행은 사라져요.')) location.reload(); } }, '타이틀로')),
      h('p', { class: 'muted' }, '게임은 잠자리에 들 때, 집·차를 살 때 자동 저장돼요.')));
  }

  // ================================================================ CAR CONTROL
  function toggleCar() {
    if (state.inCar) { exitCar(false); return; }
    const px = state.pos.x, pz = state.pos.z;
    let best = null, bd = 1e9;
    for (const v of vehicles) { const d = Math.hypot(v.x - px, v.z - pz); if (d < v.def.len / 2 + 1.8 && d < bd) { bd = d; best = v; } }
    if (!best) return;
    if (best.owner === 'job' && !onDutyAs(best.job)) { notify('근무 중인 직원만 운전할 수 있어요.', 'warn'); return; }
    state.inCar = best.id;
    look.carLook = 0; look.pitch = 0;
    notify(`🚗 ${best.def.name} 탑승 — W/S 가속·후진, A/D 핸들, Space 브레이크, V 시점`);
  }
  function exitCar(force) {
    const v = myCar();
    if (!v) { state.inCar = null; return; }
    if (!force && Math.abs(v.speed) > 3) { notify('차를 멈춘 뒤 내리세요.', 'warn'); return; }
    v.speed = 0;
    const ca = Math.cos(v.a), sa = Math.sin(v.a);
    const off = v.def.wid / 2 + 0.8;
    const cands = [[0, -off], [0, off], [-v.def.len / 2 - 1, 0], [v.def.len / 2 + 1, 0]];
    let ok = null;
    for (const [lx, lz] of cands) { const x = v.x + lx * ca - lz * sa, z = v.z + lx * sa + lz * ca; if (!blockedAt(x, z, C.RADIUS)) { ok = [x, z]; break; } }
    state.inCar = null;
    if (ok) setPos(ok[0], ok[1]); else setPos(v.x, v.z);
    look.yaw = -v.a - Math.PI / 2;
    if (v.rec) { v.rec.x = v.x; v.rec.z = v.z; v.rec.a = v.a; }
  }
  let crashCd = 0;
  function updateCar(v, dt) {
    const d = v.def;
    const up = key('KeyW', 'ArrowUp'), down = key('KeyS', 'ArrowDown'), left = key('KeyA', 'ArrowLeft'), right = key('KeyD', 'ArrowRight');
    let sp = v.speed;
    if (up) sp += (sp < 0 ? d.accel * 2.5 : d.accel * (1 - Math.max(0, sp) / d.max * 0.5)) * dt;
    else if (down) sp -= (sp > 0 ? d.accel * 2.2 : d.accel * 0.6) * dt;
    else sp -= Math.sign(sp) * Math.min(Math.abs(sp), 2.0 * dt);
    if (key('Space')) sp -= Math.sign(sp) * Math.min(Math.abs(sp), 14 * dt);
    const maxF = isOnRoad(v.x, v.z) ? d.max : d.max * 0.4;
    if (sp > maxF) sp = Math.max(maxF, sp - 8 * dt);
    sp = Math.max(sp, -d.max * 0.3);
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    const blocked = (x, z, a) => {
      const ox = Math.cos(a) * d.len * 0.32, oz = Math.sin(a) * d.len * 0.32, r = d.wid * 0.55;
      return blockedAt(x + ox, z + oz, r) || blockedAt(x - ox, z - oz, r) || obstacleNear(x + ox, z + oz, r, v) || obstacleNear(x - ox, z - oz, r, v);
    };
    const na = v.a + steer * d.turn * dt * clamp(sp / 5, -1, 1);
    if (!blocked(v.x, v.z, na)) v.a = na;
    const nx = v.x + Math.cos(v.a) * sp * dt, nz = v.z + Math.sin(v.a) * sp * dt;
    if (!blocked(nx, nz, v.a)) { v.x = nx; v.z = nz; }
    else {
      const impact = Math.abs(sp);
      if (impact > 10 && crashCd <= 0) crash(impact);
      if (!blocked(nx, v.z, v.a)) { v.x = nx; sp *= 0.6; }
      else if (!blocked(v.x, nz, v.a)) { v.z = nz; sp *= 0.6; }
      else sp = -sp * 0.2;
    }
    v.speed = sp;
    syncVehicle(v);
    if (v.rec) { v.rec.x = v.x; v.rec.z = v.z; v.rec.a = v.a; }
    setPos(v.x, v.z);
  }
  function crash(impact) {
    crashCd = 1.2;
    shake = 0.4;
    const dmg = Math.round((impact - 10) * 2.4);
    state.health -= dmg;
    notify(`💥 충돌! (${Math.round(impact * 3.6)}km/h) 건강 -${dmg}`, 'bad');
    if (state.health <= 0) { state.health = 0; die('교통사고'); }
  }

  // ================================================================ INPUT
  const key = (...codes) => codes.some((c) => keys.has(c));
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F8', 'F9'].includes(e.code)) e.preventDefault();
    if (mode !== 'play') return;
    if (uiOpen) {
      if (e.code === 'Escape' && performance.now() - lastUnlock > 300) closeModal();
      else if (e.code === 'Tab' || e.code === 'KeyM') closeModal();
      return;
    }
    if (sleeping) { if (e.code === 'KeyE' || e.code === 'Escape') wake('잠에서 깼어요.'); return; }
    keys.add(e.code);
    if (e.repeat) return;
    switch (e.code) {
      case 'KeyE': { const f = findInteract(); if (f) f.it.act(); break; }
      case 'KeyF': toggleCar(); break;
      case 'Tab': openPhone(); break;
      case 'KeyM': openMap(); break;
      case 'KeyQ': quickEat(); break;
      case 'KeyV': look.view = look.view === 1 ? 3 : 1; break;
      case 'KeyH': $('help').classList.toggle('hidden'); break;
      case 'Escape': pauseMenu(); break;
      case 'F9': state.money += 10e6; notify('🛠️ [디버그] +1,000만원'); break;
      case 'F8': advanceTime(60, 'awake'); notify('🛠️ [디버그] 1시간 경과'); break;
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouseDown = false; });
  canvas.addEventListener('mousedown', (e) => {
    if (mode !== 'play' || uiOpen) return;
    if (!locked) { canvas.requestPointerLock(); return; }
    if (e.button === 0) mouseDown = true;
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) { lastUnlock = performance.now(); mouseDown = false; if (mode === 'play' && !uiOpen && !sleeping) pauseMenu(); }
  });
  document.addEventListener('mousemove', (e) => {
    if (!locked || uiOpen || sleeping) return;
    const s = 0.0022;
    if (state && state.inCar) look.carLook = clamp(look.carLook - e.movementX * s, -2.4, 2.4);
    else look.yaw -= e.movementX * s;
    look.pitch = clamp(look.pitch - e.movementY * s, -1.45, 1.45);
  });

  // ================================================================ PLAYER UPDATE
  function updatePlayer(dt) {
    const v = myCar();
    if (v) { updateCar(v, dt); if (Math.abs(v.speed) > 3) look.carLook *= Math.max(0, 1 - dt * 0.8); return; }
    // 방향키 좌우 = 회전 (마우스 없이도 플레이 가능)
    if (key('ArrowLeft')) look.yaw += 2.2 * dt;
    if (key('ArrowRight')) look.yaw -= 2.2 * dt;
    const f = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0);
    const s = (key('KeyD') ? 1 : 0) - (key('KeyA') ? 1 : 0);
    running = false;
    if (f || s) {
      const fx = -Math.sin(look.yaw), fz = -Math.cos(look.yaw), rx = Math.cos(look.yaw), rz = -Math.sin(look.yaw);
      let mx = fx * f + rx * s, mz = fz * f + rz * s;
      const len = Math.hypot(mx, mz); mx /= len; mz /= len;
      running = key('ShiftLeft', 'ShiftRight') && state.rest > 5;
      let sp = running ? C.RUN : C.WALK;
      if (state.rest < 15) sp *= 0.7;
      if (state.health < 25) sp *= 0.75;
      const nx = state.pos.x + mx * sp * dt, nz = state.pos.z + mz * sp * dt;
      if (!blockedAt(nx, state.pos.z, C.RADIUS)) state.pos.x = nx;
      if (!blockedAt(state.pos.x, nz, C.RADIUS)) state.pos.z = nz;
      look.bob += dt * (running ? 13 : 9);
    }
  }

  function updateCamera(dt) {
    if (mode === 'title') {
      const a = performance.now() / 1000 * 0.04;
      camera.position.set(D.W / 2 + Math.cos(a) * 230, 95, D.W / 2 + Math.sin(a) * 230);
      camera.lookAt(D.W / 2, 0, D.W / 2);
      return;
    }
    const v = myCar();
    let sx = 0, sy = 0;
    if (shake > 0) { shake -= dt; sx = (Math.random() - 0.5) * 0.15; sy = (Math.random() - 0.5) * 0.15; }
    if (v) {
      v.mesh.updateMatrixWorld();
      if (look.view === 1) {
        const eye = v.mesh.userData.eye.clone().applyMatrix4(v.mesh.matrixWorld);
        camera.position.set(eye.x + sx, eye.y + sy, eye.z);
        camera.rotation.set(look.pitch * 0.7 - 0.04, -v.a - Math.PI / 2 + look.carLook, 0);
      } else {
        const back = v.def.len + 5.5;
        const ang = v.a - look.carLook;
        camera.position.set(v.x - Math.cos(ang) * back, 3.2 + v.def.h, v.z - Math.sin(ang) * back);
        camera.lookAt(v.x + Math.cos(v.a) * 4, 1.2, v.z + Math.sin(v.a) * 4);
      }
    } else {
      const bobY = (Math.abs(Math.sin(look.bob)) - 0.5) * 0.06;
      let sway = 0;
      if (state.rest < 15) sway = Math.sin(performance.now() / 700) * 0.04 * (1 - state.rest / 15);
      camera.position.set(state.pos.x + sx, C.EYE + bobY + sy, state.pos.z);
      camera.rotation.set(look.pitch, look.yaw, sway);
    }
  }

  // ================================================================ VISUALS
  const skyDay = new THREE.Color(0x9fc6e8), skyNight = new THREE.Color(0x070b1c), skyDusk = new THREE.Color(0xe89a68), sky = new THREE.Color();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 120, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  beam.visible = false; scene.add(beam);
  function updateSky() {
    const t = state ? state.time : 16.5 * 60;
    const hr = minOfDay(t) / 60;
    const elev = Math.sin((hr - 6) / 24 * Math.PI * 2);
    const day = clamp((elev + 0.12) / 0.4, 0, 1);
    const dusk = clamp(1 - Math.abs(elev) / 0.28, 0, 1);
    sky.copy(skyNight).lerp(skyDay, day).lerp(skyDusk, dusk * 0.45);
    scene.background = sky; scene.fog.color.copy(sky);
    const night = 1 - day;
    hemi.intensity = 0.3 + 2.0 * day;
    sun.intensity = 2.4 * day;
    const cx = state ? state.pos.x : D.W / 2, cz = state ? state.pos.z : D.W / 2;
    const az = (hr - 6) / 12 * Math.PI;
    sun.position.set(cx + Math.cos(az) * 120, 40 + Math.max(0, elev) * 140, cz + 70);
    sun.target.position.set(cx, 0, cz);
    for (const m of LC.nightMats) m.emissiveIntensity = night * 0.9;
    world.poolMat.opacity = night * 0.42;
    world.bulbMat.color.setHex(night > 0.35 ? 0xfff0c0 : 0x888888);
    LC.interiorWindowMat.color.copy(sky);
    if (state && state.inside) {
      const rm = rooms[state.inside];
      roomLight.intensity = 18; roomLight.position.set(rm.ox, 3.0, rm.oz);
      hemi.intensity = 0.7 + 0.3 * day;
      sun.intensity = 0.25 * day;
    } else roomLight.intensity = 0;
    const v = myCar();
    if (v && night > 0.3) {
      headlight.intensity = 260 * night;
      headlight.position.set(v.x + Math.cos(v.a) * 2, 1.0, v.z + Math.sin(v.a) * 2);
      headlight.target.position.set(v.x + Math.cos(v.a) * 25, 0, v.z + Math.sin(v.a) * 25);
    } else headlight.intensity = 0;
    // 경광등
    const blink = Math.floor(performance.now() / 250) % 2;
    for (const jc of Object.values(jobCars)) {
      const on = state && onDutyAs(jc.job) && (state.inCar === jc.id || (jc.job === 'firefighter' && fire.active) || (jc.job === 'police' && pol.call));
      const [r, b] = jc.mesh.userData.siren;
      r.material.color.setHex(on && blink ? 0xff2020 : 0x551111);
      b.material.color.setHex(on && !blink ? 0x2050ff : 0x111155);
    }
  }

  function currentTarget() {
    if (!state) return null;
    const j = state.job;
    if (fire.active && onDutyAs('firefighter')) return { x: fire.active.b.x, z: fire.active.b.z, label: '🔥 화재 현장' };
    if (pol.call && onDutyAs('police')) return { x: pol.call.pos.x, z: pol.call.pos.z, label: '🚨 ' + pol.call.def.type };
    if (j && j.active == null) {
      const nb = nextBlock();
      if (nb && nb.start - state.time <= 150) {
        const pl = P[JOBS[j.id].place];
        return { x: pl.entry.x, z: pl.entry.z, label: `🏢 출근: ${pl.name}`, room: pl.id, urgent: state.time >= nb.start };
      }
    }
    if (state.waypoint) return state.waypoint;
    return null;
  }

  // ================================================================ HUD
  const mm = $('minimap'), mctx = mm.getContext('2d');
  const MMS = mm.width;
  const mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = 560;
  (function buildMapBase() {
    const g = mapBase.getContext('2d'), s = 560 / D.W;
    g.fillStyle = '#4a4d52'; g.fillRect(0, 0, 560, 560);
    for (let r = 0; r < D.N; r++) for (let c = 0; c < D.N; c++) {
      const id = LAYOUT[r][c];
      g.fillStyle = id === 'park' ? '#5f9a4a' : id === 'generic' ? '#8b877e' : '#b9b0a0';
      g.fillRect((c * D.T + D.R) * s, (r * D.T + D.R) * s, D.B * s, D.B * s);
    }
    for (const b of world.generics) { g.fillStyle = '#6f6b64'; g.fillRect((b.x - b.w / 2) * s, (b.z - b.d / 2) * s, b.w * s, b.d * s); }
    for (const pl of Object.values(P)) {
      g.fillStyle = pl.color; g.fillRect((pl.x - pl.w / 2) * s, (pl.z - pl.d / 2) * s, pl.w * s, pl.d * s);
    }
  })();
  function drawMap(g, size, big) {
    const s = size / D.W;
    g.drawImage(mapBase, 0, 0, size, size);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const pl of Object.values(P)) {
      g.font = `${big ? 22 : 12}px "Segoe UI Emoji", sans-serif`;
      g.fillText(pl.icon, pl.x * s, pl.z * s);
      if (big) { g.font = 'bold 11px "Malgun Gothic", sans-serif'; g.fillStyle = '#fff'; g.fillText(pl.name, pl.x * s, pl.z * s + 18); }
    }
    if (!state) return;
    for (const c of state.cars) { const v = vehicleById('my-' + c.id); if (!v) continue; g.fillStyle = '#7fe08f'; g.fillRect(v.x * s - 3, v.z * s - 3, 6, 6); }
    const tg = currentTarget();
    if (tg) { g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(tg.x * s, tg.z * s, big ? 8 : 5, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#000'; g.stroke(); }
    let px = state.pos.x, pz = state.pos.z, ang;
    if (state.inside) { const pl = P[state.inside]; px = pl.entry.x; pz = pl.entry.z; }
    const v = myCar();
    ang = v ? v.a : Math.atan2(-Math.cos(look.yaw), -Math.sin(look.yaw));
    g.save(); g.translate(px * s, pz * s); g.rotate(ang);
    g.fillStyle = '#fff'; g.strokeStyle = '#1d6fe0'; g.lineWidth = 2;
    const k = big ? 1.6 : 1;
    g.beginPath(); g.moveTo(8 * k, 0); g.lineTo(-5 * k, -5 * k); g.lineTo(-2 * k, 0); g.lineTo(-5 * k, 5 * k); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  let hudT = 0;
  function updateHud(dt) {
    hudT -= dt;
    // 매 프레임: 상호작용 안내 / 나침반
    const f = uiOpen || sleeping ? null : findInteract();
    const parts = [];
    if (f) parts.push(`<kbd>E</kbd> ${f.lbl}`);
    const v = myCar();
    if (v) parts.push('<kbd>F</kbd> 내리기');
    else if (!uiOpen) {
      let near = null;
      for (const c of vehicles) if (Math.hypot(c.x - state.pos.x, c.z - state.pos.z) < c.def.len / 2 + 1.8) { near = c; break; }
      if (near) parts.push(`<kbd>F</kbd> ${near.def.name} 타기${near.owner === 'job' && !onDutyAs(near.job) ? ' (근무 중에만)' : ''}`);
    }
    if (hoseAvailable()) parts.push('<kbd>🖱️ 왼쪽</kbd> 방수');
    const pr = $('prompt');
    if (parts.length) { pr.innerHTML = parts.join(' &nbsp;·&nbsp; '); pr.classList.remove('hidden'); } else pr.classList.add('hidden');
    const sp = $('speedo');
    if (v) { sp.classList.remove('hidden'); sp.textContent = `${Math.round(Math.abs(v.speed) * 3.6)} km/h`; } else sp.classList.add('hidden');

    const tg = currentTarget();
    const cp = $('compass');
    if (tg) {
      let lbl = tg.label, rel = 0, dist;
      if (state.inside && tg.room !== state.inside) { lbl = tg.label + ' — 건물 밖으로 나가세요'; dist = null; }
      else if (state.inside && tg.room === state.inside) { lbl = '근무지 도착 — 출퇴근 기록기에서 출근 체크'; dist = null; }
      else {
        const dx = tg.x - state.pos.x, dz = tg.z - state.pos.z;
        dist = Math.hypot(dx, dz);
        const yaw = v ? -v.a - Math.PI / 2 + look.carLook : look.yaw;
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        rel = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz);
        if (dist < 6) state.waypoint && tg === state.waypoint && (state.waypoint = null);
      }
      $('compass-arrow').style.transform = `rotate(${rel}rad)`;
      $('compass-arrow').style.visibility = dist == null ? 'hidden' : 'visible';
      $('compass-label').textContent = lbl + (dist != null ? ` · ${Math.round(dist)}m` : '');
      cp.classList.toggle('urgent', !!tg.urgent);
      cp.classList.remove('hidden');
      beam.visible = !state.inside; beam.position.set(tg.x, 60, tg.z);
    } else { cp.classList.add('hidden'); beam.visible = false; }

    // 효과
    $('vig-dark').style.opacity = state.rest < 25 ? (1 - state.rest / 25) * 0.85 : 0;
    $('vig-red').style.opacity = state.health < 35 ? (1 - state.health / 35) * 0.8 : 0;
    $('vig-heat').style.opacity = heatLevel * 0.75;

    if (hudT > 0) return;
    hudT = 0.2;
    $('h-date').textContent = dateLabel(state.time);
    $('h-clock').textContent = fmtClock(state.time);
    const mEl = $('h-money'); mEl.textContent = won(state.money); mEl.classList.toggle('neg', state.money < 0);
    const day = dayOf(state.time);
    $('h-pay').textContent = `월급날 D-${nextPayday(day) - day}`;
    for (const [id, val] of [['hunger', state.hunger], ['rest', state.rest], ['health', state.health]]) {
      $('b-' + id).style.width = val + '%';
      $('b-' + id).classList.toggle('low', val < 20);
      $('n-' + id).textContent = Math.round(val);
    }
    // 직업 패널
    const j = state.job, jp = $('hud-job');
    if (!j) jp.innerHTML = '<div class="jt">💼 무직</div><div class="muted">Tab → 구직 탭에서 일자리를 구하세요</div>';
    else {
      const d = JOBS[j.id];
      let status;
      if (j.active != null) {
        const blk = dutyBlocks().find((b) => b.start === j.active);
        status = `<span class="good">🟢 근무 중</span> · ~${blk ? whenLabel(blk.end) : ''}`;
      } else {
        const nb = nextBlock();
        if (!nb) status = '예정된 근무 없음';
        else if (state.time >= nb.start - 60) {
          const left = nb.start + C.ABSENT_AFTER - state.time;
          status = state.time >= nb.start ? `<span class="bad">🔴 지각! 결근 처리까지 ${Math.max(0, Math.round(left))}분</span>` : `<span class="warn">🟡 출근 체크 가능 (${fmtClock(nb.start)} 시작)</span>`;
        } else {
          const m = Math.round(nb.start - state.time);
          status = `다음 근무 ${whenLabel(nb.start)} <span class="muted">(${Math.floor(m / 60)}시간 ${m % 60}분 후)</span>`;
        }
      }
      jp.innerHTML = `<div class="jt">${d.icon} ${d.name} · ${jobTitle()} <small>${yearsOf(j)}년차</small></div>` +
        `<div class="muted">연봉 ${won(annualSalary())}</div><div>${status}</div>` +
        `<div class="muted">결근 경고 ${j.absences}/${C.ABSENCE_LIMIT} · 이번 달 성과 ${j.monthPerf}</div>`;
    }
    // 업무 패널
    const tp = $('hud-task');
    let task = '';
    if (onDutyAs('barista')) {
      const w = cafe.customers.filter((c) => !c.leaving).length;
      task = `☕ 대기 손님 ${w}명` + (cafe.making ? ` · ${cafe.making.drink} 제조 중...` : cafe.holding ? ` · 들고 있는 음료: <b>${cafe.holding}</b>` : '');
    } else if (onDutyAs('doctor')) {
      const ps = er.patients.filter(Boolean);
      task = `🩺 응급실 환자 ${ps.length}명` + (ps.some((p) => p.case.sev === 3) ? ' · <span class="bad">위급 환자 있음!</span>' : '');
    } else if (onDutyAs('police')) {
      task = pol.call ? `📻 출동: ${pol.call.def.type} (${Math.round(pol.call.age)}분 경과)` : '📻 무전 대기 중 — 순찰하세요';
    } else if (onDutyAs('firefighter')) {
      task = fire.active ? `🔥 화재 진압 중 · 불길 ${Math.round(fire.active.hp)}%${hoseAvailable() ? '' : ' · 소방차 근처(45m)에서 방수 가능'}` : '🚒 출동 대기 중 — 대기실에서 쉴 수 있어요';
    }
    tp.innerHTML = task; tp.classList.toggle('hidden', !task);
    // 미니맵
    mctx.clearRect(0, 0, MMS, MMS);
    drawMap(mctx, MMS, false);
    if (state.inside) { mctx.fillStyle = 'rgba(0,0,0,0.5)'; mctx.fillRect(0, MMS - 22, MMS, 22); mctx.fillStyle = '#fff'; mctx.font = '12px "Malgun Gothic"'; mctx.fillText('실내: ' + P[state.inside].name, MMS / 2, MMS - 11); }
    $('clickhint').classList.toggle('hidden', locked || !!uiOpen || !!sleeping);
  }

  // ================================================================ NOTIFY / FX
  function notify(text, kind) {
    const box = $('notify');
    const n = h('div', { class: 'note ' + (kind || '') }, text);
    box.prepend(n);
    while (box.children.length > 6) box.lastChild.remove();
    setTimeout(() => n.classList.add('fade'), 6000);
    setTimeout(() => n.remove(), 6800);
  }
  function fadeFlash() { const f = $('fade'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 700); }

  // ================================================================ SAVE / LOAD
  function saveGame(silent) {
    if (!state || mode !== 'play') return;
    const s = JSON.parse(JSON.stringify(state));
    if (s.inCar && s.inCar.startsWith('job-')) s.inCar = null;
    s.pos.yaw = look.yaw;
    if (s.job) s.job.active = null;   // 근무 중 저장 시 근무는 이어지지 않음
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    if (!silent) notify('💾 저장했어요.');
  }
  function loadSave() {
    try { const raw = localStorage.getItem(SAVE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }

  // ================================================================ LOOP
  function update(dt) {
    if (mode === 'title') { updateTraffic(dt); return; }
    if (mode !== 'play') return;
    crashCd -= dt;
    if (uiOpen) return;
    if (sleeping) { updateSleep(dt); updateTraffic(dt); return; }
    advanceTime(dt * C.MIN_PER_SEC, 'awake');
    if (mode !== 'play' || uiOpen) return;
    updatePlayer(dt);
    updateTraffic(dt);
    updateCafeVisual(dt);
    updateFire(dt);
    if (state.rest < 8 && Math.random() < dt * 0.15) { const b = $('blink'); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 500); }
  }
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    update(dt);
    updateCamera(dt);
    updateSky();
    if (mode === 'play') updateHud(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  // ================================================================ START
  function startGame(s, isNew) {
    state = s;
    mode = 'play';
    for (const c of state.cars) addVehicle({ id: 'my-' + c.id, model: c.model, x: c.x, z: c.z, a: c.a, owner: 'me', rec: c });
    if (state.inCar && !vehicleById(state.inCar)) state.inCar = null;
    if (state.job) state.job.active = null;
    look.yaw = state.pos.yaw || 0; look.pitch = 0;
    $('title').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (isNew) {
      notify(`👋 ${state.name}님, 라이프 시티에 오신 걸 환영해요. 고시원에서 새 인생이 시작됩니다.`, 'good');
      setTimeout(() => notify('📱 Tab을 눌러 휴대폰 → 「구직」 탭에서 직업을 고르세요.'), 1500);
      setTimeout(() => notify('🖱️ 화면을 클릭하면 마우스로 시점을 돌릴 수 있어요. (Esc: 일시정지)'), 3000);
      log('고시원에서 새 인생 시작');
      saveGame(true);
    } else notify(`📂 이어하기: ${dateLabel(state.time)} ${fmtClock(state.time)}`, 'good');
  }
  $('btn-new').onclick = () => {
    const name = $('name-input').value.trim() || '시민';
    if (loadSave() && !confirm('기존 저장 데이터를 지우고 새 인생을 시작할까요?')) return;
    startGame(newState(name), true);
  };
  const saved = loadSave();
  if (saved) {
    $('btn-continue').disabled = false;
    $('btn-continue').textContent = `이어하기 (${saved.name} · ${dayOf(saved.time)}일차)`;
    $('name-input').value = saved.name;
  }
  $('btn-continue').onclick = () => { const s = loadSave(); if (s) startGame(s, false); };
  $('name-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-new').click(); });
  $('btn-rebirth').onclick = () => location.reload();
  $('clickhint').onclick = () => canvas.requestPointerLock();

  initTraffic();
  requestAnimationFrame(frame);

  // 개발/테스트용 콘솔 핸들
  window.LifeCity = {
    get state() { return state; }, get mode() { return mode; }, get sleeping() { return sleeping; },
    P, rooms, vehicles, jobCars, cafe, er, pol, fire, look,
    advance: (m) => advanceTime(m, 'awake'), hire, clockAct, enterRoom, exitRoom, dutyBlocks, nextBlock,
    interact: () => { const f = findInteract(); if (f) f.it.act(); return f && f.lbl; }, findInteract,
    spawnCall, startFire, spawnPatient, lawsuit, toggleCar, treat, resolveCall, die, injure,
    setMouse: (v) => { mouseDown = v; },
  };
})();
