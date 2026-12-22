/* =====================================================================
   CAR DRIVER 3D - Open World Night Island
   Real 3D open-world racer on a flat island: city grid, ring road,
   connector roads, beach, hills, buildings with collision, traffic,
   gold coins, missions, minimap and a touch friendly HUD.

   Vehicles come from cars3d.js (global CarFactory).
   ===================================================================== */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function rndInt(a, b) { return Math.floor(rnd(a, b + 1)); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function show(el) { if (el) el.classList.remove('hidden'); }
  function hide(el) { if (el) el.classList.add('hidden'); }
  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function dist2(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }

  /* ---------------- native ad bridge helpers ---------------- */
  var toastT = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastT) clearTimeout(toastT);
    toastT = setTimeout(function () { el.classList.remove('show'); }, 1200);
  }
  function adEvent(msg) {
    if (window.gradle && typeof gradle.event_ext === 'function') gradle.event_ext(msg);
  }
  function adInter() {
    if (window.gradle && typeof gradle.showInter === 'function') gradle.showInter();
  }

  /* ---------------- sound ---------------- */
  var Sound = (function () {
    var enabled = true;
    try { enabled = localStorage.getItem('cd3d_sound') !== '0'; } catch (e) {}
    function mk(name, loop, vol) {
      try {
        var a = new Audio('audio/' + name + '.ogg');
        a.preload = 'auto'; a.loop = !!loop; a.volume = vol;
        return a;
      } catch (e) { return null; }
    }
    var musicMenu = mk('MusicMenu', true, 0.32);
    var musicGame = mk('MusicGame', true, 0.30);
    var musicLose = mk('MusicLose', false, 0.5);
    var engine = mk('Engines', true, 0.20);
    var sfx = {
      coin: mk('Coin', false, 0.55),
      boost: mk('Boost1', false, 0.6),
      crash: mk('Collision1', false, 0.75),
      click: mk('ButtonOver', false, 0.5)
    };
    var lastPlay = {};

    function tryPlay(a) {
      try { var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    function playSfx(key, gap) {
      if (!enabled) return;
      var a = sfx[key]; if (!a) return;
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      if (gap && now - (lastPlay[key] || 0) < gap) return;
      lastPlay[key] = now;
      try { a.currentTime = 0; } catch (e) {}
      tryPlay(a);
    }
    function stopBgm() {
      [musicMenu, musicGame, musicLose].forEach(function (a) {
        if (a) { try { a.pause(); a.currentTime = 0; } catch (e) {} }
      });
    }
    function startBgm(which) {
      stopBgm();
      if (!enabled) return;
      var a = which === 'menu' ? musicMenu : (which === 'game' ? musicGame : musicLose);
      if (!a) return;
      try { a.currentTime = 0; } catch (e) {}
      tryPlay(a);
    }
    return {
      isOn: function () { return enabled; },
      setOn: function (v) {
        enabled = !!v;
        try { localStorage.setItem('cd3d_sound', enabled ? '1' : '0'); } catch (e) {}
        if (!enabled) { stopBgm(); if (engine) { try { engine.pause(); } catch (e) {} } }
      },
      play: playSfx,
      startBgm: startBgm,
      stopBgm: stopBgm,
      engineStart: function () {
        if (!engine || !enabled) return;
        try { engine.volume = 0.20; engine.currentTime = 0; } catch (e) {}
        tryPlay(engine);
      },
      engineStop: function () { if (engine) { try { engine.pause(); } catch (e) {} } },
      engineRev: function (ratio) {
        if (!engine || !enabled) return;
        try { engine.playbackRate = clamp(0.65 + ratio * 0.85, 0.5, 1.9); } catch (e) {}
      }
    };
  })();

  /* ---------------- three.js check ---------------- */
  if (typeof THREE === 'undefined' || !window.WebGLRenderingContext) {
    var lm = $('loader');
    if (lm) lm.innerHTML = '<div class="loadmsg">THIS DEVICE CANNOT RUN 3D (WEBGL)</div>';
    adEvent('hide_splash');
    return;
  }
  if (!window.CarFactory) {
    var lm2 = $('loader');
    if (lm2) lm2.innerHTML = '<div class="loadmsg">VEHICLE FILE FAILED TO LOAD</div>';
    adEvent('hide_splash');
    return;
  }

  var canvas = $('gl');
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    $('loader').innerHTML = '<div class="loadmsg">THIS DEVICE CANNOT RUN 3D (WEBGL)</div>';
    adEvent('hide_splash');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setClearColor(0x05020f, 1);

  var scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0b0524, 0.0060);
  var camera = new THREE.PerspectiveCamera(66, window.innerWidth / Math.max(1, window.innerHeight), 0.2, 900);

  /* =====================================================================
     WORLD CONSTANTS
     ===================================================================== */
  var SHORE_X = 226, SHORE_Z = 178;   // island ellipse (x radius, z radius)
  var ROAD_W = 12;                    // city street width
  var CITY_X = 84, CITY_Z = 44;
  var GRID_STEP = 28, GRID_HALF = 84;
  var RING_R = 122, RING_W = 16;      // ring road radius / width
  var START_X = 0, START_Z = 128;     // on the south beach / near the beach road
  var BASE_SPEED = 26;                // m/s = 93 km/h cruise
  var BOOST_MULT = 1.55;

  /* =====================================================================
     SHARED TEXTURES / GEOMETRY
     ===================================================================== */
  var glowTexShared = null;
  function glowTex() {
    if (glowTexShared) return glowTexShared;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.28, 'rgba(255,255,255,0.62)');
    grd.addColorStop(0.62, 'rgba(255,255,255,0.18)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    glowTexShared = new THREE.CanvasTexture(c);
    return glowTexShared;
  }
  var UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

  /* =====================================================================
     LIGHTS
     ===================================================================== */
  scene.add(new THREE.AmbientLight(0x6a5aac, 0.75));
  scene.add(new THREE.HemisphereLight(0xb9a6ff, 0x130a2c, 0.85));
  var sunLight = new THREE.DirectionalLight(0xdfe8ff, 1.0);
  sunLight.position.set(-10, 18, -25);
  scene.add(sunLight);

  /* =====================================================================
     SKY / SUN / STARS
     ===================================================================== */
  (function makeSky() {
    var c = document.createElement('canvas'); c.width = 32; c.height = 512;
    var g = c.getContext('2d');
    var grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0.00, '#02010a');
    grd.addColorStop(0.30, '#10052b');
    grd.addColorStop(0.46, '#34106a');
    grd.addColorStop(0.515, '#b62a8e');
    grd.addColorStop(0.545, '#3a1168');
    grd.addColorStop(0.62, '#180a3d');
    grd.addColorStop(1.00, '#070316');
    g.fillStyle = grd; g.fillRect(0, 0, 32, 512);
    var tex = new THREE.CanvasTexture(c);
    var sph = new THREE.Mesh(
      new THREE.SphereGeometry(700, 24, 18),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    sph.renderOrder = -10;
    scene.add(sph);
  })();

  (function makeStars() {
    var n = 520;
    var pos = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var th = rnd(0, Math.PI * 2);
      var ph = rnd(0.06, 0.92) * Math.PI * 0.5;
      var r = 640;
      pos[i * 3] = Math.cos(th) * Math.cos(ph) * r;
      pos[i * 3 + 1] = Math.sin(ph) * r + 18;
      pos[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * r - 40;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var pts = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xd4d8ff, size: 2.1, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.92
    }));
    pts.renderOrder = -8;
    scene.add(pts);
  })();

  /* =====================================================================
     ENVIRONMENT REFLECTION CUBE (looks and paint reflections)
     ===================================================================== */
  (function setupEnv() {
    function face(top, mid, bot, accent, ay) {
      var c = document.createElement('canvas'); c.width = c.height = 128;
      var g = c.getContext('2d');
      var grd = g.createLinearGradient(0, 0, 0, 128);
      grd.addColorStop(0, top); grd.addColorStop(0.52, mid); grd.addColorStop(1, bot);
      g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
      if (accent) {
        var y = 128 * ay;
        var g2 = g.createLinearGradient(0, y - 22, 0, y + 10);
        g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(0.5, accent); g2.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = g2; g.fillRect(0, 0, 128, 128);
      }
      return c;
    }
    var cpx = face('#1a0d3d', '#5a1a8a', '#0a0420', 'rgba(255,61,240,0.9)', 0.5);
    var cnx = face('#160b36', '#4a1678', '#0a0420', 'rgba(0,229,255,0.9)', 0.5);
    var cpy = face('#2a1560', '#3a1c78', '#1a0d3d', null, 0.5);
    var cny = face('#05020f', '#0b0524', '#05020f', null, 0.5);
    var cpz = face('#1c0d44', '#3a1168', '#12062c', 'rgba(255,130,205,0.85)', 0.48);
    var cnz = face('#140a34', '#34106a', '#12062c', 'rgba(130,235,255,0.85)', 0.48);
    var cube = new THREE.CubeTexture([cpx, cnx, cpy, cny, cpz, cnz]);
    cube.needsUpdate = true;
    try {
      var pm = new THREE.PMREMGenerator(renderer);
      var rt = pm.fromCubemap(cube);
      scene.environment = rt.texture;
      pm.dispose();
    } catch (e) { scene.environment = cube; }
  })();

  /* =====================================================================
     MATERIALS + HELPERS
     ===================================================================== */
  function paintMat(color, rough, metal, env) {
    return new THREE.MeshPhysicalMaterial({
      color: color,
      metalness: metal != null ? metal : 0.8,
      roughness: rough != null ? rough : 0.27,
      clearcoat: 1.0, clearcoatRoughness: 0.06,
      envMapIntensity: env != null ? env : 0.8
    });
  }
  function plainMat(color, rough, metal) {
    return new THREE.MeshStandardMaterial({ color: color, roughness: rough != null ? rough : 0.5, metalness: metal != null ? metal : 0.4 });
  }
  var GLASS_MAT = new THREE.MeshPhysicalMaterial({
    color: 0x060b14, metalness: 0.35, roughness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.02,
    envMapIntensity: 1.7
  });
  function keyCurve(keys) {
    return function (z) {
      if (z <= keys[0][0]) return keys[0][1];
      var n = keys.length;
      if (z >= keys[n - 1][0]) return keys[n - 1][1];
      for (var i = 0; i < n - 1; i++) {
        var a = keys[i], b = keys[i + 1];
        if (z >= a[0] && z <= b[0]) {
          var t = (z - a[0]) / (b[0] - a[0]);
          t = t * t * (3 - 2 * t);
          return a[1] + (b[1] - a[1]) * t;
        }
      }
      return keys[n - 1][1];
    };
  }
  function makeLoft(p, mat, segZ, segR) {
    var fw = keyCurve(p.w), fb = keyCurve(p.yb), ft = keyCurve(p.yt);
    var z0 = p.w[0][0], z1 = p.w[p.w.length - 1][0];
    var nExp = p.nExp || 3.0;
    var pos = [], idx = [], i, j;
    for (i = 0; i <= segZ; i++) {
      var z = z0 + (z1 - z0) * (i / segZ);
      var w = Math.max(0.02, fw(z));
      var yb = fb(z), yt = ft(z);
      if (yt < yb + 0.05) yt = yb + 0.05;
      var cy = (yb + yt) / 2, hh = (yt - yb) / 2;
      for (j = 0; j < segR; j++) {
        var t = (j / segR) * Math.PI * 2;
        var ct = Math.cos(t), st = Math.sin(t);
        var x = w * (ct < 0 ? -1 : 1) * Math.pow(Math.abs(ct), 2 / nExp);
        var y = cy + hh * (st < 0 ? -1 : 1) * Math.pow(Math.abs(st), 2 / nExp);
        pos.push(x, y, z);
      }
    }
    for (i = 0; i < segZ; i++) {
      for (j = 0; j < segR; j++) {
        var a2 = i * segR + j, b2 = i * segR + (j + 1) % segR;
        var c2 = a2 + segR, d2 = b2 + segR;
        idx.push(a2, b2, c2, b2, d2, c2);
      }
    }
    var fs = pos.length / 3;
    pos.push(0, (fb(z0) + ft(z0)) / 2, z0);
    pos.push(0, (fb(z1) + ft(z1)) / 2, z1);
    for (j = 0; j < segR; j++) {
      var j2 = (j + 1) % segR;
      idx.push(fs, j2, j);
      idx.push(fs + 1, segZ * segR + j, segZ * segR + j2);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }
  function addPart(parent, geo, mat, x, y, z, rx, ry, rz) {
    var m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    parent.add(m);
    return m;
  }
  function addBar(parent, a, b, radius, mat) {
    var va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2]);
    var dir = vb.clone().sub(va);
    var len = dir.length();
    var m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), mat);
    m.position.copy(va).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    parent.add(m);
    return m;
  }
  function glowSprite(parent, colorHex, size, x, y, z, op) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex(), color: colorHex, transparent: true, opacity: op == null ? 0.85 : op,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    s.scale.set(size, size, 1);
    s.position.set(x, y, z);
    parent.add(s);
    return s;
  }
  function arcGeo(radius, tube, arcLen, start) {
    var g = new THREE.TorusGeometry(radius, tube, 10, 24, arcLen);
    g.rotateZ(start + arcLen / 2);
    return g;
  }

  /* =====================================================================
     VEHICLE POOLS (8 cars + 8 bikes from cars3d.js)
     ===================================================================== */
  var vehicles = [];
  var trafficPool = [];
  var coinPool = [];

  function putDriver(vehicle, cfg, seed) {
    if (!vehicle || !window.DriverFactory) return;
    var kind = cfg.body === 'bike' ? 'bike' : (cfg.body === 'f1' ? 'f1' : 'car');
    DriverFactory.attach(vehicle, kind, seed);
  }

  /* ---- per-frame bike driver animation
     steer: player steer input in [-1,1]
     leanTarget: target body lean derived from bike heading change
     ===================================================================== */
  function animatePlayerDriver(dt) {
    if (vehicleKind !== 'bike' || !playerCar) return;
    var d = playerCar.userData && playerCar.userData.driver;
    if (!d || d.kind !== 'bike') return;
    var steer = clamp(input.left ? -1 : (input.right ? 1 : 0), -1, 1);
    if (touch.steer.active) steer = clamp(touch.steer.v, -1, 1);
    // lean target from how fast we are turning the bike
    var h = player.heading;
    var dh = wrapAngle(player.heading - player._lastHeading || 0);
    player._lastHeading = player.heading;
    var turnRate = dh / Math.max(0.001, dt);
    var leanTarget = -turnRate * 0.012;
    leanTarget = clamp(leanTarget, -0.45, 0.45);
    // add a little speed-based body tuck
    var speedRatio = Math.min(1, Math.abs(player.speed) / 30);
    leanTarget = leanTarget * (1 + speedRatio * 0.5);
    var roadY = groundYAt(player.x, player.z);
    try { window.DriverFactory.animateBikeDriver && window.DriverFactory.animateBikeDriver(d, steer, leanTarget, roadY, dt); } catch (e) {}
  }

  function groundYAt(x, z) {
    // flat island; road/landmark surfaces are at ~0 where the player drives
    return 0.0;
  }

  /* ---- player bike driver animation ----
     steer: player steer input in [-1,1]
     leanTarget: target lean from bike heading change + speed tuck
     ===================================================================== */
  function animatePlayerBikeDriver(dt) {
    if (vehicleKind !== 'bike' || !playerCar) return;
    var d = playerCar.userData && playerCar.userData.driver;
    if (!d || d.kind !== 'bike') return;
    var steer = 0;
    if (input.left) steer = -1;
    else if (input.right) steer = 1;
    if (touch.steer.active) steer = clamp(touch.steer.v, -1, 1);
    steer = clamp(steer, -1, 1);

    // lean from how fast the bike heading is changing
    var dh = player.heading - (player._lastHeading || player.heading);
    player._lastHeading = player.heading;
    var turnRate = dh / Math.max(0.001, dt);
    var leanTarget = -turnRate * 0.012;
    leanTarget = clamp(leanTarget, -0.45, 0.45);

    // speed-based tuck when moving
    var speedRatio = Math.min(1, Math.abs(player.speed) / 30);
    leanTarget = leanTarget * (1 + speedRatio * 0.5);

    var roadY = groundYAt(player.x, player.z);
    try { window.DriverFactory.animateBikeDriver && window.DriverFactory.animateBikeDriver(d, steer, leanTarget, roadY, dt); } catch (e) {}
    if (vehicleKind === 'bike' && typeof RiderModel !== 'undefined' && RiderModel.updateRiderModel) {
      try { RiderModel.updateRiderModel(playerCar, steer, leanTarget, roadY, dt); } catch (e) {}
    }
  }

  function buildTraffic(cfg) {
    var m = CarFactory.build(cfg, false);
    if (cfg.body === 'bike' && typeof RiderModel !== 'undefined' && RiderModel.attachToBike) {
      RiderModel.attachToBike(m, scene);
    } else {
      putDriver(m, cfg, 200 + trafficPool.length * 17);
    }
    scene.add(m);
    m.visible = false;
    return { mesh: m, active: false, x: 0, z: 0, speed: 20, dir: 1, horizontal: false, spawnT: null };
  }
  function makeTraffic() {
    var cfgs = [
      { body: 'coupe', profile: 'super', paint: 0xdfe3ea, rim: 0x8b8f98, spokes: 5, wing: 'none', rough: 0.3, metal: 0.8 },
      { body: 'coupe', profile: 'wedge', paint: 0x23252e, rim: 0x6e727c, spokes: 10, wing: 'lip', wingPaint: 0x111318, rough: 0.3, metal: 0.8 },
      { body: 'coupe', profile: 'super', paint: 0xb02030, rim: 0xc9ccd4, spokes: 5, wing: 'lip', wingPaint: 0x14151c, rough: 0.3, metal: 0.8 },
      { body: 'coupe', profile: 'wedge', paint: 0x1f6f8f, rim: 0x8b8f98, spokes: 5, wing: 'none', rough: 0.3, metal: 0.8 },
      { body: 'coupe', profile: 'super', paint: 0xd9a520, rim: 0x1c1e26, rimDark: true, spokes: 7, wing: 'lip', wingPaint: 0x14151c, rough: 0.3, metal: 0.8 },
      { body: 'coupe', profile: 'wedge', paint: 0x445a9c, rim: 0x8b8f98, spokes: 5, wing: 'lip', wingPaint: 0x14151c, rough: 0.3, metal: 0.8 },
      { body: 'bike', style: 'sport', paint: 0xd0141c, paint2: 0x131418, rim: 0x2b2e38, rimDark: true, spokes: 7, caliper: 0xd0141c, accent: 0xffd400, tireF: 0.35, tireR: 0.37, widF: 0.14, widR: 0.20 },
      { body: 'bike', style: 'electric', paint: 0x2b2f38, rim: 0xb08a3c, spokes: 6, caliper: 0xb08a3c, accent: 0x00e5ff, tireF: 0.36, tireR: 0.36, widF: 0.20, widR: 0.22 }
    ];
    for (var i = 0; i < cfgs.length; i++) {
      trafficPool.push(buildTraffic(cfgs[i]));
      vehicles.push(trafficPool[i]);
    }
  }

  /* =====================================================================
     TERRAIN: ground plane, island water ring, beach, road panels
     ===================================================================== */
  var groundMat = new THREE.MeshStandardMaterial({ color: 0x0d1424, roughness: 0.94, metalness: 0.02 });
  var ground = new THREE.Mesh(new THREE.CircleGeometry(1, 72), groundMat);
  ground.scale.set(SHORE_X, SHORE_Z, 1);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.04;
  scene.add(ground);

  // ocean plane all around the island
  (function makeOcean() {
    var o = new THREE.Mesh(
      new THREE.PlaneGeometry(2000, 2000),
      new THREE.MeshStandardMaterial({ color: 0x041a2e, roughness: 0.3, metalness: 0.35 })
    );
    o.rotation.x = -Math.PI / 2;
    o.position.y = -0.6;
    scene.add(o);
  })();

  // beach ring just inside the shore
  (function makeBeach() {
    var b = new THREE.Mesh(
      new THREE.RingGeometry(1, 1, 40, 2, 0, Math.PI * 2),
      new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 1.0, metalness: 0.0 })
    );
    // ring geometry is an annulus; use a shader-free strip built from a circle instead
    var segs = 64;
    var pos = [], idx = [];
    var inner = SHORE_X - 26, innerZ = SHORE_Z - 22;
    for (var i = 0; i <= segs; i++) {
      var a = (i / segs) * Math.PI * 2;
      var rx = Math.cos(a), rz = Math.sin(a);
      for (var k = 0; k <= 1; k++) {
        var t = k;
        var px = (inner * t + (SHORE_X) * (1 - t)) * rx;
        var pz = (innerZ * t + (SHORE_Z) * (1 - t)) * rz;
        pos.push(px, 0, pz);
      }
    }
    for (i = 0; i < segs; i++) {
      var a1 = i * 2, b1 = i * 2 + 1, a2 = i * 2 + 2, b2 = i * 2 + 3;
      idx.push(a1, b1, a2, b1, b2, a2);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    b.geometry.dispose();
    var m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x9b7a4e, roughness: 1.0, metalness: 0.0 }));
    m.position.y = -0.02;
    scene.add(m);
  })();

  // hills (outside the city ring) with a low-poly look
  (function makeHills() {
    var hillMat = new THREE.MeshStandardMaterial({ color: 0x101b3a, roughness: 0.95, metalness: 0.02, flatShading: true });
    var hillAccent = new THREE.MeshStandardMaterial({ color: 0x0d2f46, roughness: 0.95, metalness: 0.02, flatShading: true });
    for (var i = 0; i < 26; i++) {
      var a = rnd(0, Math.PI * 2);
      var rr = rnd(150, 320);
      var x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (Math.abs(x) < 260 && Math.abs(z) < 220 && Math.hypot(x / SHORE_X, z / SHORE_Z) < 1.0) continue;
      var s = rnd(14, 40);
      var h = rnd(12, 46);
      var m = new THREE.Mesh(new THREE.ConeGeometry(s, h, 6), i % 4 === 0 ? hillAccent : hillMat);
      m.position.set(x, h / 2 - 0.4, z);
      m.rotation.y = rnd(0, Math.PI);
      scene.add(m);
    }
  })();

  // trees scattered outside the city ring
  (function makeTrees() {
    var trunkM = plainMat(0x2a2118, 0.9, 0.1);
    var leafM = new THREE.MeshStandardMaterial({ color: 0x0d2b1e, roughness: 0.95, metalness: 0.02, flatShading: true });
    var leaf2 = new THREE.MeshStandardMaterial({ color: 0x144a33, roughness: 0.95, metalness: 0.02, flatShading: true });
    function distSeg(px, pz, ax, az, bx, bz) {
      var dx = bx - ax, dz = bz - az;
      var t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
      return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
    }
    for (var i = 0; i < 160; i++) {
      var a = rnd(0, Math.PI * 2);
      var rr = rnd(60, 420);
      var x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      var nr = Math.hypot(x / SHORE_X, z / SHORE_Z);
      if (nr > 0.985 || nr < 0.90) continue;  // beach belt only: keeps city, ring, cloverleaf, gate and halls clear
      if (Math.abs(x) < 14 || Math.abs(z) < 14) continue;
      if (distSeg(x, z, -79, -78, -155, -121) < 12) continue;  // southwest beach road
      if (z > 136 && z < 174) continue;                        // south canal
      if (x > 152 && z > -92 && z < 92) continue;              // east canal
      var s = rnd(0.9, 2.0);
      var t = new THREE.Group();
      addPart(t, new THREE.CylinderGeometry(0.22 * s, 0.34 * s, 2.0 * s, 7), trunkM, 0, s, 0);
      var l = new THREE.Mesh(new THREE.ConeGeometry(2.4 * s, 5.0 * s, 6), pick([leafM, leaf2, leaf2]));
      l.position.y = 3.2 * s;
      t.add(l);
      t.position.set(x, 0, z);
      scene.add(t);
    }
  })();

  /* =====================================================================
     ROAD GEOMETRY: asphalt tiles with lane lines, centre dashes and neon edges
     (a road is w wide across and h long; rot turns its length to (sin rot, cos rot))
     ===================================================================== */
  function makeRoadTex(base, edge) {
    var c = document.createElement('canvas'); c.width = 64; c.height = 64;
    var g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(255,255,255,0.035)';
    for (var i = 0; i < 40; i++) g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2);
    g.fillStyle = 'rgba(223,239,255,0.9)';
    g.fillRect(31, 8, 2, 26);
    g.fillStyle = edge;
    g.fillRect(3, 0, 1.5, 64);
    g.fillRect(59.5, 0, 1.5, 64);
    var t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  var roadTexNormal = makeRoadTex('#1a1533', 'rgba(0,229,255,0.35)');
  var roadTexMain = makeRoadTex('#241c48', 'rgba(255,61,240,0.55)');

  var roadZones = [];      // { x, z, w, h, rot }
  var connectorLines = []; // { x1, z1, x2, z2 } for the minimap

  function addRoad(x, z, w, h, rot, main) {
    var tex = (main ? roadTexMain : roadTexNormal).clone();
    tex.needsUpdate = true;
    tex.repeat.set(1, Math.max(1, Math.round(h / 8)));
    var geo = new THREE.PlaneGeometry(w, h);
    geo.rotateX(-Math.PI / 2);
    var m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.35 }));
    rot = rot || 0;
    m.rotation.y = rot + Math.PI;
    m.position.set(x, 0.002 + (roadZones.length % 5) * 0.003, z);
    scene.add(m);
    var rz = { x: x, z: z, w: w, h: h, rot: rot };
    roadZones.push(rz);
    return rz;
  }

  // city grid: vertical streets (along Z) at x = -84 .. 84, horizontal streets (along X) at z = -104 .. 36
  for (var rgx = -GRID_HALF; rgx <= GRID_HALF; rgx += GRID_STEP) {
    if (rgx === 0) addRoad(0, 2, 14, 248, 0, true);          // main north-south street meets the ring at z = -122 and z = 126
    else addRoad(rgx, -30, 12, 172, 0, false);               // z from -116 to 56
  }
  for (var rgz = -104; rgz <= 44; rgz += GRID_STEP) {
    addRoad(0, rgz, 12, 196, Math.PI / 2, false);            // x from -98 to 98
  }
  addRoad(0, 0, 14, 248, Math.PI / 2, true);                 // main east-west street meets the ring at x = -122 and x = 126

  // ring road: 40 small segments around the city
  (function addRingRoad() {
    var segs = 40;
    for (var i = 0; i < segs; i++) {
      var a = (i / segs) * Math.PI * 2;
      addRoad(Math.cos(a) * RING_R, Math.sin(a) * RING_R, RING_W, 20.5, -a, true);
    }
  })();

  // connector roads from the ring to the beaches
  function addConnector(x, z, x2, z2) {
    var dx = x2 - x, dz = z2 - z;
    var len = Math.hypot(dx, dz);
    addRoad((x + x2) / 2, (z + z2) / 2, 12, len + 8, Math.atan2(dx, dz), false);
    connectorLines.push({ x1: x, z1: z, x2: x2, z2: z2 });
  }
  function addRingConnectorAngle(ang) {
    var cx = Math.cos(ang) * RING_R, cz = Math.sin(ang) * RING_R;
    var ex = Math.cos(ang) * SHORE_X * 0.95, ez = Math.sin(ang) * SHORE_Z * 0.95;
    addConnector(cx, cz, ex, ez);
  }
  addRingConnectorAngle(0);              // east beach
  addRingConnectorAngle(Math.PI / 2);    // south beach
  addRingConnectorAngle(Math.PI * 1.25); // southwest beach

  /* =====================================================================
     CITY: BUILDINGS (AABB collision) + street lamps
     ===================================================================== */
  var buildings = [];       // { minX, maxX, minZ, maxZ, mesh }
  var buildingMats = [];
  (function makeCity() {
    var cols = [
      ['#0d0726', '#00e5ff', '#ff3df0', 5, 12],
      ['#120a33', '#9b5cff', '#ffcf4d', 6, 10],
      ['#0a0620', '#ff3df0', '#00e5ff', 4, 14],
      ['#160b3d', '#7dffe6', '#ff7a3d', 7, 9],
      ['#0c0729', '#c9a7ff', '#5ad7ff', 5, 11]
    ];
    function windowTexture(wall, litA, litB, wc, rows) {
      var c = document.createElement('canvas'); c.width = 128; c.height = 256;
      var g = c.getContext('2d');
      g.fillStyle = wall; g.fillRect(0, 0, 128, 256);
      var cw = 128 / wc, ch = 256 / rows;
      for (var y = 0; y < rows; y++) {
        for (var x = 0; x < wc; x++) {
          if (Math.random() < 0.58) {
            g.fillStyle = Math.random() < 0.5 ? litA : litB;
            g.globalAlpha = 0.5 + Math.random() * 0.5;
            g.fillRect(x * cw + cw * 0.2, y * ch + ch * 0.22, cw * 0.6, ch * 0.52);
          }
        }
      }
      g.globalAlpha = 1;
      return new THREE.CanvasTexture(c);
    }
    for (var m = 0; m < 6; m++) {
      var p = cols[Math.floor(Math.random() * cols.length)];
      buildingMats.push(new THREE.MeshBasicMaterial({ map: windowTexture(p[0], p[1], p[2], p[3], p[4]) }));
    }
    buildingMats.push(new THREE.MeshBasicMaterial({ color: 0x1a1140 })); // roofs / solid filler

    var poleMat = new THREE.MeshStandardMaterial({ color: 0x2a1c5e, roughness: 0.6, metalness: 0.5 });
    var poleGeo = new THREE.BoxGeometry(0.14, 6.2, 0.14);
    var armGeo = new THREE.BoxGeometry(1.7, 0.12, 0.14);
    var lampGeo = new THREE.BoxGeometry(0.9, 0.14, 0.42);
    var glowGeo = new THREE.PlaneGeometry(3.2, 3.2);

    // buildings sit on the block edges beside each street
    var CLEAR = 1.5;
    var V_STREETS = [-84, -56, -28, 0, 28, 56, 84];
    var H_STREETS = [-104, -76, -48, -20, 8, 36];

    function addLamp(x, z, rotY) {
      var g = new THREE.Group();
      var pole = new THREE.Mesh(poleGeo, poleMat); pole.position.y = 3.1; g.add(pole);
      var arm = new THREE.Mesh(armGeo, poleMat); arm.position.set(0.8, 6.15, 0); g.add(arm);
      var lamp = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0x8ff4ff })); lamp.position.set(1.35, 6.02, 0); g.add(lamp);
      var gl = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({
        map: glowTex(), color: 0x33d6ff, transparent: true, opacity: 0.36,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      gl.position.set(1.35, 5.9, 0); g.add(gl);
      g.position.set(x, 0, z); g.rotation.y = rotY;
      scene.add(g);
    }

    function tryBuilding(px, pz, sx, sz) {
      if (Math.hypot(px, pz) + Math.max(sx, sz) * 0.72 > 110) return;   // keep inside the ring road
      if (Math.abs(px) + sx / 2 > SHORE_X * 0.7 || Math.abs(pz) + sz / 2 > SHORE_Z * 0.7) return;
      if (Math.random() < 0.22) return;
      var h = rnd(16, 72);
      var mat = pick(buildingMats);
      var b = new THREE.Mesh(UNIT_BOX, mat);
      b.scale.set(sx, h, sz);
      b.position.set(px, h / 2 - 0.05, pz);
      scene.add(b);
      buildings.push({ minX: px - sx / 2, maxX: px + sx / 2, minZ: pz - sz / 2, maxZ: pz + sz / 2, mesh: b });
      var cap = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xff3df0 : 0x00e5ff }));
      cap.scale.set(sx * 0.9, 0.22, sz * 0.9);
      cap.position.set(px, h + 0.06, pz);
      scene.add(cap);
    }

    // vertical streets: one building on each side of every block between cross streets
    V_STREETS.forEach(function (at) {
      var halfW = at === 0 ? 7 : 6;
      var spans = [[-116, -104], [-104, -76], [-76, -48], [-48, -20], [-20, 8], [8, 36], [36, 56]];
      if (at === 0) spans = [[-104, -76], [-76, -48], [-48, -20], [-20, 8], [8, 36]];
      spans.forEach(function (sp) {
        var len = Math.min((sp[1] - sp[0]) - 2 * (6 + CLEAR), 11.5);
        if (len < 4.5) return;
        var zc = (sp[0] + sp[1]) / 2;
        [-1, 1].forEach(function (side) {
          var depth = rnd(4.6, 6.2);
          var px = at + side * (halfW + CLEAR + depth / 2);
          var pz = zc + rnd(-0.6, 0.6);
          tryBuilding(px, pz, depth, len);
          if (Math.random() < 0.55) addLamp(at + side * (halfW + 1.2), zc, side > 0 ? Math.PI : 0);
        });
      });
    });

    // horizontal streets: one building on each side of every block between cross streets
    H_STREETS.forEach(function (at) {
      for (var b = 0; b < V_STREETS.length - 1; b++) {
        var x0 = V_STREETS[b], x1 = V_STREETS[b + 1];
        var len = Math.min((x1 - x0) - 2 * (6 + CLEAR), 11.5);
        if (len < 4.5) continue;
        var xc = (x0 + x1) / 2;
        [-1, 1].forEach(function (side) {
          var depth = rnd(4.6, 6.2);
          var pz = at + side * (6 + CLEAR + depth / 2);
          var px = xc + rnd(-0.6, 0.6);
          tryBuilding(px, pz, len, depth);
          if (Math.random() < 0.55) addLamp(xc, at + side * (6 + 1.2), side > 0 ? Math.PI / 2 : -Math.PI / 2);
        });
      }
    });
  })();

  /* =====================================================================
     NEON ARCHES over the city avenues
     ===================================================================== */
  (function makeArches() {
    var pillarGeo = new THREE.BoxGeometry(0.42, 6.4, 0.42);
    var beamGeo = new THREE.BoxGeometry(17.4, 0.42, 0.42);
    var innerGeo = new THREE.BoxGeometry(16.2, 0.12, 0.12);
    var spots = [];
    [-56, -28, 0, 28, 56].forEach(function (x) {
      [-76, -48, -20, 8].forEach(function (z) {
        if (Math.random() < 0.5) spots.push({ x: x, z: z, rot: 0 });
      });
    });
    [-76, -48, -20, 8].forEach(function (z) {
      [-28, 0, 28].forEach(function (x) {
        if (Math.random() < 0.4) spots.push({ x: x, z: z, rot: Math.PI / 2 });
      });
    });
    for (var j = 0; j < 10 && spots.length; j++) {
      var s = spots.splice(0, 1)[0];
      var col = (j % 2 === 0) ? 0x00e5ff : 0xff3df0;
      var g = new THREE.Group();
      var mat = new THREE.MeshBasicMaterial({ color: col });
      var white = new THREE.MeshBasicMaterial({ color: 0xe8fbff });
      var p1 = new THREE.Mesh(pillarGeo, mat); p1.position.set(-8.2, 3.2, 0); g.add(p1);
      var p2 = new THREE.Mesh(pillarGeo, mat); p2.position.set(8.2, 3.2, 0); g.add(p2);
      var b = new THREE.Mesh(beamGeo, mat); b.position.set(0, 6.35, 0); g.add(b);
      var n = new THREE.Mesh(innerGeo, white); n.position.set(0, 6.02, 0.06); g.add(n);
      g.position.set(s.x, 0, s.z);
      g.rotation.y = s.rot;
      scene.add(g);
    }
  })();

  /* =====================================================================
     DHAKA ROAD LANDMARKS: concrete arch gate, cloverleaf interchange,
     canal + cable-stayed bridge, oval-hole bridge, exhibition halls
     ===================================================================== */
  var cloverLoops = [];
  (function makeLandmarks() {
    var concrete = new THREE.MeshStandardMaterial({ color: 0xb9aa90, roughness: 0.92, metalness: 0.05 });
    var concreteDark = new THREE.MeshStandardMaterial({ color: 0x8d8170, roughness: 0.95, metalness: 0.05 });
    var whiteM = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.55, metalness: 0.2 });
    var steel = new THREE.MeshStandardMaterial({ color: 0xcfd6e2, roughness: 0.35, metalness: 0.85 });
    var grassM = new THREE.MeshStandardMaterial({ color: 0x1d5c35, roughness: 1.0, metalness: 0.0 });
    var waterM = new THREE.MeshStandardMaterial({ color: 0x0e5b6b, roughness: 0.2, metalness: 0.3 });
    var rampM = new THREE.MeshStandardMaterial({ color: 0x1e1b3a, roughness: 0.66, metalness: 0.32 });
    var deckM = new THREE.MeshStandardMaterial({ color: 0x1c1a36, roughness: 0.62, metalness: 0.35 });

    function lbox(x, y, z, sx, sy, sz, mat) {
      var m = new THREE.Mesh(UNIT_BOX, mat);
      m.scale.set(sx, sy, sz); m.position.set(x, y, z);
      scene.add(m); return m;
    }

    // ---- 1. big concrete arch gate over the south entry of the main street
    (function archGate() {
      var gz = 86;
      var outer = new THREE.Mesh(new THREE.TorusGeometry(15, 1.15, 8, 30, Math.PI), concrete);
      outer.position.set(0, 0, gz); scene.add(outer);
      var inner = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.75, 8, 26, Math.PI), concrete);
      inner.position.set(0, 0, gz); scene.add(inner);
      [-1, 1].forEach(function (s) {
        var a1 = 0.62, a2 = 1.05;
        addBar(scene, [s * Math.cos(a1) * 15, Math.sin(a1) * 15, gz], [s * Math.cos(a1) * 10.5, Math.sin(a1) * 10.5, gz], 0.32, concreteDark);
        addBar(scene, [s * Math.cos(a2) * 15, Math.sin(a2) * 15, gz], [s * Math.cos(a2) * 10.5, Math.sin(a2) * 10.5, gz], 0.32, concreteDark);
        lbox(s * 16.3, 0.45, gz, 4.2, 0.9, 3.4, concreteDark);
      });
      // green median strip + yellow bollards (decor)
      lbox(0, 0.055, gz, 2.6, 0.11, 7.5, whiteM);
      lbox(0, 0.13, gz, 1.3, 0.16, 5.6, grassM);
      [-2.4, 2.4].forEach(function (dz) { lbox(0, 0.45, gz + dz, 0.5, 0.9, 0.5, new THREE.MeshBasicMaterial({ color: 0xffd400 })); });
    })();

    // ---- 2. cloverleaf interchange at the north ring junction (0, -122)
    (function cloverleaf() {
      var cz = -122;
      // green ground quadrants (below road level)
      [[-27, -27], [27, -27], [-27, 27], [27, 27]].forEach(function (o) {
        lbox(o[0], -0.009, cz + o[1], 44, 0.02, 44, grassM);
      });
      // four loop ramps
      var R = 19, lw = 7.5;
      [[-26, -27], [26, -27], [-26, 27], [26, 27]].forEach(function (o) {
        var lx = o[0], lz = cz + o[1];
        cloverLoops.push({ x: lx, z: lz, r: R });
        var ring = new THREE.Mesh(new THREE.RingGeometry(R - lw / 2, R + lw / 2, 36), rampM);
        ring.rotation.x = -Math.PI / 2; ring.position.set(lx, 0.02, lz);
        scene.add(ring);
        for (var k = 0; k < 4; k++) {
          var a = k * Math.PI / 2 + Math.PI / 4;
          var px = lx + Math.cos(a) * (R + 0.5), pz = lz + Math.sin(a) * (R + 0.5);
          lbox(px, 3, pz, 0.18, 6, 0.18, whiteM);
          lbox(px, 6, pz, 0.9, 0.16, 0.3, new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
        }
      });
      // green highway sign boards
      [[-50, cz - 46, 1], [50, cz - 46, -1]].forEach(function (p) {
        lbox(p[0], 4.5, p[1], 0.3, 9, 0.3, concreteDark);
        lbox(p[0] + p[2] * 2.2, 8.2, p[1], 5, 1.6, 0.25, new THREE.MeshBasicMaterial({ color: 0x1f8a4c }));
      });
    })();

    // ---- 3. east canal + cable-stayed bridge on the east beach road (x = 176)
    (function eastCanalBridge() {
      var bx = 176;
      var w1 = new THREE.Mesh(new THREE.PlaneGeometry(34, 170), waterM);
      w1.rotation.x = -Math.PI / 2; w1.position.set(bx, -0.012, 0); scene.add(w1);
      lbox(bx - 18, 0.22, 0, 1.6, 0.6, 170, concreteDark);
      lbox(bx + 18, 0.22, 0, 1.6, 0.6, 170, concreteDark);
      // deck (asphalt) + concrete side fascia + white side rails (deck top is at road level)
      lbox(bx, -0.22, 0, 40, 0.5, 13.4, deckM);
      lbox(bx, -0.22, 6.95, 40, 0.5, 0.6, concrete);
      lbox(bx, -0.22, -6.95, 40, 0.5, 0.6, concrete);
      lbox(bx, 0.55, 6.5, 40, 0.75, 0.35, whiteM);
      lbox(bx, 0.55, -6.5, 40, 0.75, 0.35, whiteM);
      // white lane dashes on the deck
      for (var di = 0; di < 5; di++) lbox(bx - 16 + di * 8, 0.035, 0, 3.2, 0.01, 0.28, whiteM);
      // four deck piers
      [-12, 12].forEach(function (dx) {
        lbox(bx + dx, -1.6, 5.2, 1.6, 2.4, 1.6, concreteDark);
        lbox(bx + dx, -1.6, -5.2, 1.6, 2.4, 1.6, concreteDark);
      });
      // white leaning pylon arch spanning across the road
      var R = 13.5, px = bx - 3, lean = 0.16;
      var pGeo = new THREE.TorusGeometry(R, 0.6, 8, 30, Math.PI);
      pGeo.rotateY(Math.PI / 2);
      pGeo.rotateZ(-lean);
      var pyl = new THREE.Mesh(pGeo, whiteM);
      pyl.position.set(px, 0, 0);
      scene.add(pyl);
      // pylon footings under the two legs
      lbox(px, 0.15, R, 2.8, 0.6, 2.8, concreteDark);
      lbox(px, 0.15, -R, 2.8, 0.6, 2.8, concreteDark);
      // cables fanning from the arch down to the deck edges
      var ci, shift = Math.sin(lean);
      for (ci = 0; ci < 5; ci++) {
        var a = 0.5 + ci * 0.22;
        var ay = R * Math.sin(a), az = R * Math.cos(a);
        addBar(scene, [px + ay * shift, ay, az], [bx + 6 + ci * 3.0, 0.32, 6.3], 0.07, steel);
        addBar(scene, [px + ay * shift, ay, -az], [bx + 6 + ci * 3.0, 0.32, -6.3], 0.07, steel);
      }
      for (ci = 0; ci < 3; ci++) {
        var b = 0.85 + ci * 0.3;
        var by = R * Math.sin(b), bz = R * Math.cos(b);
        addBar(scene, [px + by * shift, by, bz], [bx - 8 - ci * 3.0, 0.32, 6.3], 0.07, steel);
        addBar(scene, [px + by * shift, by, -bz], [bx - 8 - ci * 3.0, 0.32, -6.3], 0.07, steel);
      }
    })();

    // ---- 4. south canal + oval-hole bridge on the south beach road (z = 150)
    (function southCanalBridge() {
      var cz = 156;
      var w2 = new THREE.Mesh(new THREE.PlaneGeometry(270, 26), waterM);
      w2.rotation.x = -Math.PI / 2; w2.position.set(0, -0.013, cz); scene.add(w2);
      lbox(0, 0.22, cz - 13, 270, 0.6, 1.4, concreteDark);
      lbox(0, 0.22, cz + 13, 270, 0.6, 1.4, concreteDark);
      // deck (asphalt) + side walls with arches
      lbox(0, -0.22, cz, 13.4, 0.5, 36, deckM);
      lbox(6.95, -0.22, cz, 0.6, 0.5, 36, concrete);
      lbox(-6.95, -0.22, cz, 0.6, 0.5, 36, concrete);
      [-7.3, 7.3].forEach(function (sx) {
        lbox(sx, 0.6, cz, 0.5, 0.9, 36, whiteM);
        for (var i = 0; i < 2; i++) {
          var az = cz + (i === 0 ? -6.5 : 6.5);
          var arch = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.34, 6, 18, Math.PI), concreteDark);
          arch.rotation.y = Math.PI / 2;
          arch.position.set(sx, 0.3, az);
          scene.add(arch);
        }
      });
      // white lane dashes on the deck
      for (var di = 0; di < 4; di++) lbox(0, 0.035, cz - 14 + di * 4.2, 0.28, 0.01, 2.2, whiteM);
      // two oval openings on the deck
      [-9.5, 9.5].forEach(function (dz) {
        var rim = new THREE.Mesh(new THREE.RingGeometry(1.9, 3.2, 24), new THREE.MeshBasicMaterial({ color: 0xd8d2c2 }));
        rim.rotation.x = -Math.PI / 2; rim.scale.set(1, 1.6, 1); rim.position.set(0, 0.05, cz + dz); scene.add(rim);
        var hole = new THREE.Mesh(new THREE.CircleGeometry(1.9, 24), new THREE.MeshBasicMaterial({ color: 0x072c36 }));
        hole.rotation.x = -Math.PI / 2; hole.scale.set(1, 1.6, 1); hole.position.set(0, 0.046, cz + dz); scene.add(hole);
      });
    })();

    // ---- 5. white exhibition halls with arched roofs near the gate
    (function halls() {
      var roofGeo = new THREE.CylinderGeometry(1, 1, 1, 18, 1, false, 0, Math.PI);
      function hall(x, z, len, wid, h, rot) {
        var g = new THREE.Group();
        var wallM = new THREE.MeshStandardMaterial({ color: 0xd7dbe2, roughness: 0.75, metalness: 0.1 });
        var base = new THREE.Mesh(UNIT_BOX, wallM);
        base.scale.set(len, h, wid); base.position.y = h / 2; g.add(base);
        var roof = new THREE.Mesh(roofGeo, whiteM);
        roof.rotation.z = Math.PI / 2;
        roof.scale.set(wid / 2, len, wid / 2);
        roof.position.y = h; g.add(roof);
        // dark glass bands on both long sides + front entrance, so the walls are not blank white
        var glassM = new THREE.MeshBasicMaterial({ color: 0x22304a });
        [-1, 1].forEach(function (s) {
          var strip = new THREE.Mesh(UNIT_BOX, glassM);
          strip.scale.set(len * 0.82, h * 0.34, 0.2);
          strip.position.set(0, h * 0.55, s * (wid / 2 + 0.13));
          g.add(strip);
        });
        var front = new THREE.Mesh(UNIT_BOX, glassM);
        front.scale.set(len * 0.5, h * 0.66, 0.26); front.position.set(0, h * 0.34, wid / 2 + 0.15); g.add(front);
        g.position.set(x, 0, z); g.rotation.y = rot || 0;
        scene.add(g);
      }
      hall(64, 88, 44, 22, 7, 0.12);
      hall(40, 104, 30, 16, 6, -0.10);
    })();
  })();

  /* =====================================================================
     COINS: gold pickups in the city
     ===================================================================== */
  function makeCoins() {
    var geo = new THREE.TorusGeometry(0.42, 0.13, 10, 20);
    var mat = new THREE.MeshStandardMaterial({
      color: 0xffd23f, metalness: 0.9, roughness: 0.22, emissive: 0xff9d1a, emissiveIntensity: 0.85
    });
    for (var i = 0; i < 90; i++) {
      var m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      coinPool.push({ mesh: m, active: false, x: 0, z: 0, spin: 0 });
    }
  }

  function spawnCoinAt(x, z) {
    for (var k = 0; k < coinPool.length; k++) {
      var c = coinPool[k];
      if (c.active) continue;
      c.active = true; c.mesh.visible = true;
      c.x = x; c.z = z;
      c.mesh.position.set(x, 1.05, z);
      return true;
    }
    return false;
  }
  var COIN_AVE_X = [-84, -56, -28, 0, 28, 56, 84];
  var COIN_AVE_Z = [-104, -76, -48, -20, 8, 36];
  function spawnCoinRing() {
    // a row of coins on a city avenue
    var ringX = pick(COIN_AVE_X);
    var n = 7;
    for (var i = 0; i < n; i++) spawnCoinAt(ringX + rnd(-1.5, 1.5), -20 + (i - (n - 1) / 2) * 3.6);
  }
  function spawnMissionCoin() {
    if (Math.random() < 0.6) spawnCoinAt(pick(COIN_AVE_X) + rnd(-2, 2), clamp(player.z + rnd(-45, 25), -110, 50));
    else spawnCoinAt(clamp(player.x + rnd(-45, 45), -90, 90), pick(COIN_AVE_Z) + rnd(-2, 2));
  }
  function spawnMissionCoins(n) { for (var i = 0; i < n; i++) spawnMissionCoin(); }

  /* =====================================================================
     PEOPLE: pedestrians (men, women, children, elderly) on the sidewalks
     ===================================================================== */
  var people = [];
  function facePerson(p) {
    p.g.position.x = p.vertical ? p.line + p.lane : p.pos;
    p.g.position.z = p.vertical ? p.pos : p.line + p.lane;
    if (p.vertical) p.g.rotation.y = p.dir > 0 ? Math.PI : 0;
    else p.g.rotation.y = p.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
  }
  function makePeople() {
    if (!window.PeopleFactory) return;
    var V = [-84, -28, 0, 28, 84];
    var H = [-76, -20, 36];
    var pTypes = ['man', 'woman', 'panjabi', 'child', 'oldman', 'oldwoman', 'teen', 'shopper', 'woman', 'child'];
    var pi = 0;
    function walker(vertical, line, lane, pos, dir, min, max) {
      var type = pTypes[pi % pTypes.length];
      var g = window.PeopleFactory.build(type, 1000 + pi * 37);
      pi++;
      var sp = rnd(1.0, 1.45) * (type === 'child' ? 0.78 : (type === 'oldman' || type === 'oldwoman') ? 0.8 : 1.0);
      scene.add(g);
      var p = { g: g, vertical: vertical, line: line, lane: lane, pos: pos, dir: dir, min: min, max: max, speed: sp, idle: false, wait: 0 };
      facePerson(p);
      people.push(p);
    }
    function idle(type, seed, x, z, ry) {
      var g = window.PeopleFactory.build(type, seed);
      g.position.set(x, 0, z); g.rotation.y = ry;
      scene.add(g);
      people.push({ g: g, idle: true, vertical: true, line: x, lane: 0, pos: z, dir: 1, min: z, max: z, speed: 0, wait: 0 });
    }
    // sidewalk walkers on the vertical streets
    V.forEach(function (sx) {
      var lane = sx === 0 ? 7.8 : 6.75;
      [-1, 1].forEach(function (side) {
        walker(true, sx, side * lane, rnd(-96, 44), Math.random() < 0.5 ? 1 : -1, -104, 48);
      });
    });
    // sidewalk walkers on the horizontal streets
    H.forEach(function (sz) {
      [-1, 1].forEach(function (side) {
        walker(false, sz, side * 6.75, rnd(-78, 78), Math.random() < 0.5 ? 1 : -1, -88, 88);
      });
    });
    // people standing at the landmarks
    idle('oldman', 3001, 9.0, 84.0, -0.9);
    idle('child', 3002, 10.2, 86.5, -1.2);
    idle('woman', 3003, 12.5, 88.0, -1.3);
    idle('shopper', 3004, 50.0, 70.0, -2.4);
    idle('panjabi', 3005, 46.0, 72.0, -2.2);
    idle('oldwoman', 3006, 16.0, 134.0, 0.4);
  }
  function updatePeople(dt) {
    if (!window.PeopleFactory) return;
    for (var i = 0; i < people.length; i++) {
      var p = people[i];
      if (p.idle) { window.PeopleFactory.animate(p.g, 0, dt); continue; }
      var x = p.vertical ? p.line + p.lane : p.pos;
      var z = p.vertical ? p.pos : p.line + p.lane;
      // stop and step aside when the car gets close
      if (Math.abs(x - player.x) < 3.8 && Math.abs(z - player.z) < 3.8 && Math.abs(player.speed) > 2) p.wait = 0.7;
      if (p.wait > 0) {
        p.wait -= dt;
        p.g.rotation.y += (p.lane > 0 ? 0.6 : -0.6) * dt;
        window.PeopleFactory.animate(p.g, 0, dt);
        continue;
      }
      p.pos += p.dir * p.speed * dt;
      if (p.pos > p.max) { p.pos = p.max; p.dir = -1; }
      if (p.pos < p.min) { p.pos = p.min; p.dir = 1; }
      facePerson(p);
      window.PeopleFactory.animate(p.g, p.speed, dt);
    }
  }

  /* =====================================================================
     GAME STATE
     ===================================================================== */
  var state = 'menu'; // menu | playing | paused | over
  var menuT = 0;
  var best = 0;
  try { best = parseInt(localStorage.getItem('cd3d_best') || '0', 10) || 0; } catch (e) {}
  var newBestThisRun = false;
  var coinsTotal = 0;
  var vehicleKind = 'car'; // car | bike
  var slotIndex = 0;

  var player = {
    x: START_X, z: START_Z, heading: 0, speed: 0, targetSpeed: 0,
    boost: 60, boosting: false, coins: 0, cash: 0,
    invuln: 0, crashCd: 0, tilt: 0, lean: 0, dist: 0, offRoad: 0
  };

  var input = { left: false, right: false, gas: false, brake: false, boost: false };
  var touch = { steer: {}, ptr: {}, gas: false, brake: false, boost: false };
  var shake = 0;
  var fovCur = 66;
  var camPos = new THREE.Vector3(0, 4, 10);
  var camLook = new THREE.Vector3(0, 1.2, -8);

  // vehicle references (player object rebuilt when switching)
  var playerCar = null;
  var currentCfg = null;

  function carList() { return window.CarFactory.CAR_LIST; }
  function bikeList() { return window.CarFactory.BIKE_LIST; }
  function allVehicles() { return carList().concat(bikeList()); }

  function currentStats() {
    var list = vehicleKind === 'bike' ? bikeList() : carList();
    var c = list[slotIndex];
    return c ? c.stats : { speed: 3, grip: 3, boost: 3 };
  }

  function buildPlayer() {
    if (playerCar) { scene.remove(playerCar); disposeGroup(playerCar); }
    var list = vehicleKind === 'bike' ? bikeList() : carList();
    var cfg = list[slotIndex];
    currentCfg = cfg;
    playerCar = CarFactory.build(cfg, true);
    // attach rider model if available, else procedural driver fallback
    if (vehicleKind === 'bike' && typeof RiderModel !== 'undefined' && RiderModel.attachToBike) {
      RiderModel.attachToBike(playerCar, scene);
    } else {
      putDriver(playerCar, cfg, 101);
    }
    playerCar.position.set(player.x, 0, player.z);
    playerCar.rotation.set(0, -player.heading, 0);
    scene.add(playerCar);
    updateHudLabels();
  }
  function disposeGroup(g) {
    g.traverse(function (o) {
      if (o.geometry) o.geometry.dispose && o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(function (m) { m.dispose && m.dispose(); });
        else o.material.dispose && o.material.dispose();
      }
    });
  }

  var selectedSaved = 'car';
  var selectedSavedIdx = 0;
  try {
    selectedSaved = localStorage.getItem('cd3d_veh') || 'car';
    if (selectedSaved !== 'car' && selectedSaved !== 'bike') selectedSaved = 'car';
    selectedSavedIdx = parseInt(localStorage.getItem('cd3d_slot') || '0', 10) || 0;
  } catch (e) {}
  vehicleKind = selectedSaved === 'bike' ? 'bike' : 'car';
  slotIndex = clamp(selectedSavedIdx, 0, (vehicleKind === 'bike' ? bikeList().length : carList().length) - 1);

  function applySelection() {
    try {
      localStorage.setItem('cd3d_veh', vehicleKind);
      localStorage.setItem('cd3d_slot', String(slotIndex));
    } catch (e) {}
    buildPlayer();
    updateHudLabels();
  }

  function updateHudLabels() {
    var list = vehicleKind === 'bike' ? bikeList() : carList();
    var c = list[slotIndex] || { name: 'CAR' };
    var label = $('hudVeh');
    if (label) label.textContent = c.name;
    var mv = $('menuVeh');
    if (mv) mv.textContent = c.name;
  }

  function updateGarageUI() {
    var list = vehicleKind === 'bike' ? bikeList() : carList();
    var c = list[slotIndex] || { name: 'CAR', stats: { speed: 3, grip: 3, boost: 3 } };
    $('garName').textContent = c.name;
    var s = c.stats || { speed: 3, grip: 3, boost: 3 };
    $('garSpeed').style.width = (s.speed * 20) + '%';
    $('garGrip').style.width = (s.grip * 20) + '%';
    $('garBoost').style.width = (s.boost * 20) + '%';
    $('garSpeedV').textContent = s.speed;
    $('garGripV').textContent = s.grip;
    $('garBoostV').textContent = s.boost;
  }

  function setVehicle(kind, idx) {
    var list = kind === 'bike' ? bikeList() : carList();
    if (idx < 0 || idx >= list.length) return;
    vehicleKind = kind;
    slotIndex = idx;
    applySelection();
    updateGarageUI();
  }

  function selectVehicle(idx) {
    var list = vehicleKind === 'bike' ? bikeList() : carList();
    var n = list.length;
    if (!n) return;
    idx = ((idx % n) + n) % n;
    slotIndex = idx;
    applySelection();
    updateGarageUI();
  }

  /* =====================================================================
     TRAFFIC: simple cars and bikes driving on the city streets
     ===================================================================== */
  function spawnTraffic(t) {
    var vertical = Math.random() < 0.6;
    var dir = Math.random() < 0.5 ? 1 : -1;
    if (vertical) {
      t.horizontal = false;
      t.x = pick([-84, -56, -28, 0, 28, 56, 84]) + (dir > 0 ? 2.7 : -2.7);
      t.z = clamp(player.z + (Math.random() < 0.5 ? 1 : -1) * rnd(45, 85), -110, 50);
      t.mesh.rotation.y = dir > 0 ? Math.PI : 0;
    } else {
      t.horizontal = true;
      t.z = pick([-104, -76, -48, -20, 8, 36]) + (dir > 0 ? -2.7 : 2.7);
      t.x = clamp(player.x + (Math.random() < 0.5 ? 1 : -1) * rnd(45, 85), -90, 90);
      t.mesh.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    }
    t.dir = dir; t.speed = rnd(11, 19);
    t.active = true; t.mesh.visible = true;
    t.mesh.position.set(t.x, 0, t.z);
  }

  function updateTraffic(dt) {
    for (var i = 0; i < trafficPool.length; i++) {
      var t = trafficPool[i];
      if (!t.active) {
        t.spawnT = (t.spawnT == null ? rnd(0.5, 3) : t.spawnT) - dt;
        if (t.spawnT <= 0) { spawnTraffic(t); t.spawnT = null; }
        continue;
      }
      if (t.horizontal) {
        t.x += t.speed * dt * t.dir;
        if (t.x > 92) t.x = -90;
        if (t.x < -92) t.x = 90;
      } else {
        t.z += t.speed * dt * t.dir;
        if (t.z > 52) t.z = -110;
        if (t.z < -112) t.z = 50;
      }
      t.mesh.position.set(t.x, 0, t.z);
      if (Math.abs(t.x - player.x) > 170 || Math.abs(t.z - player.z) > 170) {
        t.active = false; t.mesh.visible = false; t.spawnT = rnd(1, 4);
        continue;
      }
      // animate traffic bike drivers along their current path
      if (vehicleKind === 'bike') {
        var td = t.mesh.userData && t.mesh.userData.driver;
        if (td && td.kind === 'bike') {
          var tsteer = t.horizontal ? (t.dir > 0 ? 0.35 : -0.35) : (t.dir > 0 ? 0.35 : -0.35);
          try { window.DriverFactory.animateBikeDriver && window.DriverFactory.animateBikeDriver(td, tsteer, 0, 0.0, dt); } catch (e) {}
        }
        if (typeof RiderModel !== 'undefined' && RiderModel.updateRiderModel) {
          try { RiderModel.updateRiderModel(t.mesh, tsteer, 0, 0.0, dt); } catch (e) {}
        }
      }
      var hitX = t.horizontal ? 3.2 : 1.8, hitZ = t.horizontal ? 1.8 : 3.2;
      if (player.invuln <= 0 && Math.abs(t.x - player.x) < hitX && Math.abs(t.z - player.z) < hitZ) {
        player.invuln = 1.1; player.speed *= 0.35;
        Sound.play('crash'); shake = 1.1; flashCrash(); registerCrash();
      }
    }
  }

  /* =====================================================================
     MISSION HELPERS
     ===================================================================== */
  var speedHold = 0, speedArmed = true;
  function registerCrash() {
    if (activeMission && activeMission.type === 'laps') { activeMission.progress = 0; laps = 0; lastLapMarker = null; }
    if (activeMission && activeMission.type === 'speed') { speedHold = 0; }
  }
  function updateLapMission() {
    var rr = Math.hypot(player.x, player.z);
    if (Math.abs(rr - RING_R) > RING_W * 0.9 + 2) { lastLapMarker = null; return; }
    var ang = Math.atan2(player.z, player.x);
    if (lastLapMarker === null) { lastLapMarker = ang; return; }
    var d = wrapAngle(ang - lastLapMarker);
    lastLapMarker = ang;
    if (Math.abs(d) > 0.6) return;
    laps += d;
    if (laps >= Math.PI * 2) { laps -= Math.PI * 2; activeMission.progress++; }
    else if (laps <= -Math.PI * 2) { laps += Math.PI * 2; activeMission.progress++; }
  }

  /* =====================================================================
     WORLD SCROLL / STATIC WORLD: the island is fixed and infinite looking
     (ground + ocean + hills + trees do not move, buildings are static)
     ===================================================================== */
  function updatePlay(dt) {
    playTime += dt;

    // ---- steering ----
    var dir = 0;
    if (input.left || touch.steer.left || touch.ptr.left) dir -= 1;
    if (input.right || touch.steer.right || touch.ptr.right) dir += 1;
    dir = clamp(dir, -1, 1);
    var st = currentStats();
    var maxTurn = (vehicleKind === 'bike' ? 0.85 : 0.62) + st.grip * 0.045;
    var turn = dir * maxTurn;
    player.heading = wrapAngle(player.heading + turn * dt * clamp(Math.abs(player.speed) / 16, 0, 1.6));

    // ---- braking / reversing ----
    if (input.brake && !input.gas) {
      player.speed -= 20 * dt;
      if (player.speed < -9) player.speed = -9;
    }

    // ---- gas / boost ----
    var wantBoost = input.boost && player.boost > 0.5 && (player.speed > 0 || input.gas);
    if (wantBoost && !player.boosting) Sound.play('boost');
    player.boosting = wantBoost;
    if (player.boosting) player.boost = Math.max(0, player.boost - (26 - st.boost * 1.5) * dt);
    else player.boost = Math.min(100, player.boost + (6 + st.boost) * dt);

    var accel = 0;
    if (input.gas) accel = 15 + st.speed * 1.6;
    else if (!input.brake) accel = player.speed > 0 ? -14 : (player.speed < 0 ? 14 : 0);
    if (input.brake && input.gas) accel = 0;
    player.speed += accel * dt;
    var maxSpeed = BASE_SPEED * (0.86 + st.speed * 0.075);
    if (player.boosting) maxSpeed *= BOOST_MULT;
    if (player.speed > maxSpeed) player.speed = maxSpeed;
    if (player.speed < -9) player.speed = -9;
    player.dist += Math.abs(player.speed) * dt;

    // ---- off-road speed penalty ----
    if (!isOnRoad(player.x, player.z)) {
      player.offRoad += dt;
      player.speed *= Math.pow(0.985, dt * 60);
    } else {
      player.offRoad = Math.max(0, player.offRoad - dt * 1.2);
    }

    // ---- physics position ----
    var fwdX = -Math.sin(player.heading);
    var fwdZ = -Math.cos(player.heading);
    var nx = player.x + fwdX * player.speed * dt;
    var nz = player.z + fwdZ * player.speed * dt;
    if (Math.abs(player.speed) > 0.35) {
      // island boundary: stop at the shoreline
      var shore = islandRadius(nx, nz);
      if (shore > 0.97) {
        nx = nx * 0.97 / shore;
        nz = nz * 0.97 / shore;
        if (player.invuln <= 0) {
          player.invuln = 0.9;
          player.speed *= 0.4;
          Sound.play('crash');
          shake = 0.9;
          flashCrash();
          registerCrash();
        }
      }
      // building collision (slide along walls, hard crash when fully blocked)
      var hit = collideBuildings(nx, nz);
      if (hit) {
        var slideX = !collideBuildings(nx, player.z);
        var slideZ = !collideBuildings(player.x, nz);
        if (slideX) { nz = player.z; player.speed *= Math.pow(0.6, dt * 60); }
        else if (slideZ) { nx = player.x; player.speed *= Math.pow(0.6, dt * 60); }
        else {
          nx = player.x; nz = player.z;
          if (player.invuln <= 0) {
            player.invuln = 1.1;
            player.speed *= 0.35;
            player.crashCd = 0.9;
            Sound.play('crash');
            shake = 1.2;
            flashCrash();
            registerCrash();
          }
        }
      }
      player.x = nx; player.z = nz;
    }

    // ---- invulnerability blink ----
    if (player.invuln > 0) {
      player.invuln -= dt;
      if (playerCar) playerCar.visible = Math.floor(player.invuln * 12) % 2 === 0;
      if (player.invuln <= 0) { player.invuln = 0; if (playerCar) playerCar.visible = true; }
    }

    // ---- vehicle pose ----
    if (playerCar) {
      var bob = Math.sin(playTime * 9) * 0.012;
      playerCar.position.set(player.x, bob + (player.boosting ? 0.03 : 0), player.z);
      var bank = clamp(dir * (vehicleKind === 'bike' ? 0.16 : 0.075), -0.22, 0.22);
      playerCar.rotation.z = lerp(playerCar.rotation.z, bank, Math.min(1, dt * 9));
      playerCar.rotation.y = lerp(playerCar.rotation.y, -player.heading, Math.min(1, dt * 10));
      playerCar.rotation.x = lerp(playerCar.rotation.x, 0, Math.min(1, dt * 6));
      var dz = player.speed * dt;
      CarFactory.spinWheels(playerCar, dz, 0);
      var fl = playerCar.userData && playerCar.userData.flames;
      if (fl) {
        fl[0].visible = player.boosting;
        fl[1].visible = player.boosting;
        if (player.boosting) {
          fl[0].scale.set(1, 0.75 + Math.random() * 0.6, 1);
          fl[1].scale.set(1, 0.7 + Math.random() * 0.7, 1);
        }
      }
      // bike lean into turns
      if (vehicleKind === 'bike' && playerCar.userData) {
        playerCar.rotation.z = lerp(playerCar.rotation.z, bank * 1.9, Math.min(1, dt * 8));
      }
    }

    // ---- coins ----
    updateCoins(dt);

    // ---- traffic + people ----
    updateTraffic(dt);
    updatePeople(dt);

    // ---- bike driver animation (player only) ----
    animatePlayerBikeDriver(dt);

    // ---- mission timer and goals ----
    if (activeMission) {
      if (missionTimeLimit > 0) {
        missionTimer -= dt;
        if (missionTimer <= 0) { missionTimer = 0; updateMissionHud(); failMission(); }
      }
      if (activeMission) {
        if (activeMission.type === 'laps') updateLapMission();
        if (activeMission.type === 'speed') {
          if (player.speed * 3.6 >= activeMission.target) {
            if (speedArmed) {
              speedHold += dt;
              if (speedHold >= 1.2) { speedHold = 0; speedArmed = false; activeMission.progress++; }
            }
          } else {
            speedHold = 0;
            if (player.speed * 3.6 < activeMission.target * 0.85) speedArmed = true;
          }
        }
        checkMission();
      }
    }

    // ---- camera chase ----
    var sx = 0, sy = 0;
    if (shake > 0.001) {
      sx = (Math.random() - 0.5) * shake * 0.7;
      sy = (Math.random() - 0.5) * shake * 0.5;
      shake = Math.max(0, shake - dt * 2.6);
    }
    var distBehind = vehicleKind === 'bike' ? 7.2 : 11.0;
    var camOff = new THREE.Vector3(
      Math.sin(player.heading) * distBehind,
      vehicleKind === 'bike' ? 2.5 : 3.6,
      Math.cos(player.heading) * distBehind
    );
    camPos.lerp(new THREE.Vector3(player.x + camOff.x + sx, camOff.y + sy, player.z + camOff.z), Math.min(1, dt * 5));
    camLook.lerp(new THREE.Vector3(player.x - Math.sin(player.heading) * 8, vehicleKind === 'bike' ? 1.2 : 1.6, player.z - Math.cos(player.heading) * 10), Math.min(1, dt * 6));
    camera.position.set(camPos.x, camPos.y, camPos.z);
    camera.lookAt(camLook.x, camLook.y, camLook.z);
    setFov(72 + Math.max(0, player.speed / BASE_SPEED) * 12, dt, 3.2);
    Sound.engineRev(clamp(player.speed / 40, 0, 1));

    updateHud();
    updateMinimap();
  }

  var playTime = 0;

  function islandRadius(x, z) {
    // distance inside the island (1 = centre, 0 = shore)
    return Math.hypot(x / SHORE_X, z / SHORE_Z);
  }

  function isOnRoad(x, z) {
    // ring road band
    var r = Math.hypot(x, z);
    if (Math.abs(r - RING_R) < RING_W / 2 + 0.5) return true;
    // main cross streets
    if (Math.abs(x) < 7.5 && z > -124 && z < 128) return true;
    if (Math.abs(z) < 7.5 && x > -124 && x < 128) return true;
    // city grid streets
    for (var gx = -GRID_HALF; gx <= GRID_HALF; gx += GRID_STEP) {
      if (Math.abs(x - gx) < 6.5 && z > -117 && z < 57) return true;
    }
    for (var gz = -104; gz <= 44; gz += GRID_STEP) {
      if (Math.abs(z - gz) < 6.5 && Math.abs(x) < 99) return true;
    }
    // cloverleaf loop ramps
    for (var li = 0; li < cloverLoops.length; li++) {
      var lp = cloverLoops[li];
      if (Math.abs(Math.hypot(x - lp.x, z - lp.z) - lp.r) < 4.4) return true;
    }
    // beach connector roads
    for (var i = 0; i < connectorLines.length; i++) {
      var cl = connectorLines[i];
      var dx = x - cl.x1, dz = z - cl.z1;
      var len = Math.hypot(cl.x2 - cl.x1, cl.z2 - cl.z1);
      var ux = (cl.x2 - cl.x1) / len, uz = (cl.z2 - cl.z1) / len;
      var along = dx * ux + dz * uz;
      var across = Math.abs(dx * uz - dz * ux);
      if (along > -2 && along < len + 2 && across < 6.8) return true;
    }
    return false;
  }

  function collideBuildings(nx, nz) {
    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      var pad = 0.55;
      if (nx > b.minX - pad && nx < b.maxX + pad && nz > b.minZ - pad && nz < b.maxZ + pad) return true;
    }
    return false;
  }

  function setFov(target, dt, stiff) {
    fovCur = lerp(fovCur, target, Math.min(1, dt * (stiff || 4)));
    if (Math.abs(camera.fov - fovCur) > 0.02) {
      camera.fov = fovCur;
      camera.updateProjectionMatrix();
    }
  }

  /* =====================================================================
     COINS
     ===================================================================== */
  function updateCoins(dt) {
    for (var i = 0; i < coinPool.length; i++) {
      var c = coinPool[i];
      if (!c.active) continue;
      c.mesh.rotation.y += dt * 3.4;
      c.mesh.position.y = 1.05 + Math.sin(playTime * 2.4 + i) * 0.10;
      if (Math.abs(c.mesh.position.x - player.x) < 1.5 && Math.abs(c.mesh.position.z - player.z) < 2.0) {
        c.active = false; c.mesh.visible = false;
        player.coins++;
        player.boost = Math.min(100, player.boost + 4);
        coinsTotal++;
        Sound.play('coin', 55);
        if (player.coins % 10 === 0) toast('+' + (10 * 10) + ' BONUS');
        if (activeMission && activeMission.type === 'coins') spawnMissionCoin();
      }
    }
  }

  function updateHud() {
    var kmh = Math.round(Math.abs(player.speed) * 3.6);
    $('hudSpeed').textContent = kmh;
    $('hudCash').textContent = String(player.cash + player.coins * 10);
    $('boostFill').style.width = player.boost.toFixed(1) + '%';
    var b = $('btnBoost');
    b.classList.toggle('ready', player.boost > 15 && !player.boosting && input.gas);
    b.classList.toggle('on', player.boosting);
    $('boostfx').classList.toggle('on', player.boosting);
  }

  var hudCache = { speed: -1 };
  function updateHudLabelsFast() {}

  /* =====================================================================
     MINIMAP
     ===================================================================== */
  var miniCtx = null;
  function initMinimap() {
    miniCtx = $('minimap').getContext('2d');
  }
  function updateMinimap() {
    if (!miniCtx) return;
    var W = 168, H = 168, S = 0.34, ox = W / 2, oz = H / 2;
    miniCtx.clearRect(0, 0, W, H);
    miniCtx.fillStyle = 'rgba(8,4,26,0.92)';
    miniCtx.fillRect(0, 0, W, H);
    // island
    miniCtx.save();
    miniCtx.beginPath();
    miniCtx.ellipse(ox, oz, SHORE_X * S, SHORE_Z * S, 0, 0, Math.PI * 2);
    miniCtx.fillStyle = 'rgba(20,40,90,0.55)';
    miniCtx.fill();
    miniCtx.strokeStyle = 'rgba(0,229,255,0.4)';
    miniCtx.lineWidth = 1.2;
    miniCtx.stroke();
    miniCtx.clip();
    // city streets
    miniCtx.strokeStyle = 'rgba(120,110,200,0.85)';
    miniCtx.lineWidth = 1.6;
    miniCtx.beginPath();
    for (var gx = -GRID_HALF; gx <= GRID_HALF; gx += GRID_STEP) {
      var zLen = gx === 0 ? 124 : 56;
      miniCtx.moveTo(ox + gx * S, oz - zLen * S);
      miniCtx.lineTo(ox + gx * S, oz + zLen * S);
    }
    for (var gz = -104; gz <= 44; gz += GRID_STEP) {
      miniCtx.moveTo(ox - 98 * S, oz + gz * S);
      miniCtx.lineTo(ox + 98 * S, oz + gz * S);
    }
    miniCtx.moveTo(ox - 124 * S, oz);
    miniCtx.lineTo(ox + 124 * S, oz);
    miniCtx.stroke();
    // beach connector roads
    miniCtx.beginPath();
    for (var ci = 0; ci < connectorLines.length; ci++) {
      var cl = connectorLines[ci];
      miniCtx.moveTo(ox + cl.x1 * S, oz + cl.z1 * S);
      miniCtx.lineTo(ox + cl.x2 * S, oz + cl.z2 * S);
    }
    miniCtx.stroke();
    // ring road
    miniCtx.strokeStyle = 'rgba(255,61,240,0.9)';
    miniCtx.lineWidth = 2.4;
    miniCtx.beginPath();
    miniCtx.arc(ox, oz, RING_R * S, 0, Math.PI * 2);
    miniCtx.stroke();
    // buildings
    miniCtx.fillStyle = 'rgba(255,120,220,0.5)';
    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      miniCtx.fillRect(ox + b.minX * S, oz + b.minZ * S, Math.max(1.4, (b.maxX - b.minX) * S), Math.max(1.4, (b.maxZ - b.minZ) * S));
    }
    // coins
    miniCtx.fillStyle = 'rgba(255,215,60,0.95)';
    for (var c = 0; c < coinPool.length; c++) {
      if (!coinPool[c].active) continue;
      miniCtx.beginPath();
      miniCtx.arc(ox + coinPool[c].x * S, oz + coinPool[c].z * S, 1.9, 0, Math.PI * 2);
      miniCtx.fill();
    }
    // traffic
    miniCtx.fillStyle = 'rgba(255,255,255,0.8)';
    for (var ti = 0; ti < trafficPool.length; ti++) {
      var tt = trafficPool[ti];
      if (!tt.active) continue;
      miniCtx.fillRect(ox + tt.x * S - 1.4, oz + tt.z * S - 1.4, 2.8, 2.8);
    }
    miniCtx.restore();
    // player arrow
    var px = ox + player.x * S, pz = oz + player.z * S;
    miniCtx.save();
    miniCtx.translate(px, pz);
    miniCtx.rotate(-player.heading);
    miniCtx.fillStyle = '#8ff4ff';
    miniCtx.shadowColor = '#00e5ff';
    miniCtx.shadowBlur = 6;
    miniCtx.beginPath();
    miniCtx.moveTo(0, -9); miniCtx.lineTo(6.5, 7); miniCtx.lineTo(0, 3.5); miniCtx.lineTo(-6.5, 7);
    miniCtx.closePath();
    miniCtx.fill();
    miniCtx.restore();
    miniCtx.shadowBlur = 0;
    // off-road warning frame
    if (!isOnRoad(player.x, player.z)) {
      miniCtx.strokeStyle = 'rgba(255,60,120,0.9)';
      miniCtx.lineWidth = 2;
      miniCtx.strokeRect(2, 2, W - 4, H - 4);
    }
  }

  /* =====================================================================
     HUD + MISSIONS
     ===================================================================== */
  var missions = [
    { id: 1, name: 'RACE TO THE RING', desc: 'Reach 100 km/h with boost, 3 times.', reward: 400, type: 'speed', target: 100, times: 3, done: false, progress: 0 },
    { id: 2, name: 'COIN RUSH', desc: 'Collect 40 gold coins anywhere.', reward: 600, type: 'coins', target: 40, done: false, progress: 0 },
    { id: 3, name: 'BEACH RUN', desc: 'Drive to the east beach and back to the city.', reward: 500, type: 'beach', done: false, progress: 0 },
    { id: 4, name: 'NIGHT DRIFT', desc: 'Finish 2 laps of the ring road without crashing.', reward: 800, type: 'laps', target: 2, done: false, progress: 0 }
  ];
  var activeMission = null;
  var missionTimer = 0;
  var missionTimeLimit = 0;
  var missionStartDist = 0;
  var laps = 0;
  var lastLapMarker = null;

  function refreshMissionList() {
    var box = $('missionList');
    if (!box) return;
    box.innerHTML = '';
    for (var i = 0; i < missions.length; i++) {
      var m = missions[i];
      var row = document.createElement('div');
      row.className = 'mrow' + (m.done ? ' done' : '');
      var info = document.createElement('div');
      info.className = 'minfo';
      info.innerHTML = '<b>' + (i + 1) + '. ' + m.name + '</b><span>' + m.desc + '</span>';
      var rew = document.createElement('div');
      rew.className = 'mrew';
      rew.innerHTML = '$' + m.reward + '<small>REWARD</small>';
      var go = document.createElement('button');
      go.className = 'btn small mgo';
      if (m.done) { go.textContent = 'DONE'; go.disabled = true; }
      else {
        go.textContent = 'START';
        (function (mm) { go.addEventListener('click', function (e) { e.preventDefault(); startMission(mm); }); })(m);
      }
      row.appendChild(info);
      row.appendChild(rew);
      row.appendChild(go);
      box.appendChild(row);
    }
  }

  function startMission(m) {
    startGame();
    activeMission = m;
    missionTimer = missionTimeLimit = (m.type === 'coins' ? 0 : 120);
    missionStartDist = player.dist;
    laps = 0; lastLapMarker = null; speedHold = 0; speedArmed = true;
    m.progress = 0;
    showMissionBox(true);
    if (m.type === 'coins') spawnMissionCoins(12);
    updateMissionHud();
  }

  function showMissionBox(on) {
    $('missionBox').classList.toggle('hidden', !on);
  }
  function updateMissionHud() {
    if (!activeMission) return;
    $('mName').textContent = activeMission.name;
    var t = Math.ceil(missionTimer);
    var el = $('mTime');
    el.textContent = String(t);
    el.classList.toggle('low', t <= 15);
    if (activeMission.type === 'coins') {
      $('mObj').textContent = 'Collect ' + activeMission.progress + ' / ' + activeMission.target + ' coins';
      $('mDist').textContent = '';
    } else if (activeMission.type === 'speed') {
      var kmh = Math.round(player.speed * 3.6);
      $('mObj').textContent = 'Hold ' + kmh + ' km/h (target ' + activeMission.target + ')';
      $('mDist').textContent = activeMission.progress + '/' + activeMission.times;
    } else if (activeMission.type === 'beach') {
      var dBeach = Math.hypot(player.x - 205, player.z);
      $('mObj').textContent = activeMission.progress >= 1 ? 'Head back to the city centre!' : 'Drive to the east beach';
      $('mDist').textContent = activeMission.progress >= 1 ? Math.round(Math.hypot(player.x, player.z)) + ' m' : Math.round(dBeach) + ' m';
    } else if (activeMission.type === 'laps') {
      $('mObj').textContent = 'Complete ' + activeMission.progress + ' / ' + activeMission.target + ' laps without a crash';
      $('mDist').textContent = '';
    }
  }

  function checkMission() {
    if (!activeMission) return;
    var m = activeMission;
    if (m.type === 'coins') {
      m.progress = player.coins;
      if (m.progress >= m.target) return completeMission();
    } else if (m.type === 'speed') {
      if (m.progress >= m.times) return completeMission();
    } else if (m.type === 'beach') {
      if (m.progress === 0) {
        if (Math.hypot(player.x - 205, player.z) < 42) m.progress = 1;
      } else if (Math.hypot(player.x, player.z) < 75) {
        m.progress = 2;
      }
      if (m.progress >= 2) return completeMission();
    } else if (m.type === 'laps') {
      if (m.progress >= m.target) return completeMission();
    }
    updateMissionHud();
  }

  function completeMission() {
    var m = activeMission;
    m.done = true;
    player.cash += m.reward;
    showResult(true, m);
  }

  function failMission() {
    var m = activeMission;
    showResult(false, m);
  }

  function showResult(win, m) {
    activeMission = null;
    state = 'over';
    showMissionBox(false);
    var title = $('resTitle');
    var desc = $('resDesc');
    var tag = $('resTag');
    if (win) {
      title.textContent = 'MISSION COMPLETE';
      title.classList.remove('pink');
      tag.textContent = 'REWARD';
      desc.innerHTML = 'You earned <b>$' + (m ? m.reward : 0) + '</b><br>Total cash: <b>$' + (player.cash + player.coins * 10) + '</b>';
    } else {
      title.textContent = 'MISSION FAILED';
      title.classList.add('pink');
      tag.textContent = 'TIME UP';
      desc.innerHTML = 'Try again. Your coins and cash stay with you.';
    }
    hide($('menu')); hide($('garage')); hide($('missions')); hide($('howto')); hide($('pause'));
    show($('result'));
    Sound.stopBgm(); Sound.engineStop();
  }

  /* =====================================================================
     CRASHES / GAME FLOW
     ===================================================================== */
  function flashCrash() {
    var f = $('flash');
    f.classList.remove('fade');
    f.classList.add('on');
    setTimeout(function () {
      f.classList.remove('on');
      f.classList.add('fade');
      setTimeout(function () { f.classList.remove('fade'); }, 500);
    }, 70);
  }

  function releaseInputs() {
    input.left = false; input.right = false; input.gas = false; input.brake = false; input.boost = false;
    touch.steer = {}; touch.ptr = {}; touch.gas = false; touch.brake = false; touch.boost = false;
  }

  function startGame() {
    state = 'playing';
    activeMission = null; laps = 0; lastLapMarker = null; speedHold = 0; speedArmed = true;
    missionTimer = 0; missionTimeLimit = 0;
    showMissionBox(false);
    player.x = START_X; player.z = START_Z;
    player.heading = 0;
    player.speed = 10; player.targetSpeed = 10;
    player.boost = 60; player.boosting = false;
    player.coins = 0; player.cash = player.cash || 0;
    player.invuln = 1.2; player.crashCd = 0;
    player.dist = 0; player.offRoad = 0;
    shake = 0;
    if (!playerCar) buildPlayer();
    else {
      playerCar.visible = true;
      playerCar.position.set(player.x, 0, player.z);
      playerCar.rotation.set(0, -player.heading, 0);
    }
    hideAllScreens();
    show($('hud'));
    Sound.startBgm('game');
    Sound.engineStart();
    adEvent('hide_banner');
    spawnCoinRing();
  }

  function hideAllScreens() {
    hide($('menu')); hide($('garage')); hide($('missions')); hide($('howto')); hide($('pause')); hide($('over')); hide($('result'));
  }

  function setPause(on) {
    if (on && state === 'playing') {
      state = 'paused';
      Sound.stopBgm(); Sound.engineStop();
      releaseInputs();
      show($('pause'));
    } else if (!on && state === 'paused') {
      state = 'playing';
      hide($('pause'));
      Sound.startBgm('game'); Sound.engineStart();
      last = nowMs();
    }
  }

  function enterMenu() {
    state = 'menu';
    hideAllScreens();
    hide($('hud'));
    show($('menu'));
    $('menuCash').textContent = String(player.cash + player.coins * 10);
    updateHudLabels();
    updateGarageUI();
    player.speed = 0;
    if (playerCar) {
      playerCar.visible = true;
      playerCar.position.set(player.x, 0, player.z);
      playerCar.rotation.set(0, -player.heading, 0);
    }
    Sound.stopBgm(); Sound.engineStop();
    Sound.startBgm('menu');
    adEvent('show_banner');
  }

  /* =====================================================================
     GARAGE
     ===================================================================== */
  function enterGarage() {
    state = 'garage';
    hideAllScreens();
    hide($('hud'));
    show($('garage'));
    if (playerCar) {
      playerCar.visible = true;
      playerCar.position.set(0, 0, 0);
      playerCar.rotation.set(0, 0.35, 0);
    }
    updateGarageUI();
    Sound.stopBgm(); Sound.engineStop(); Sound.startBgm('menu');
    adEvent('show_banner');
  }

  function updateGarage(dt) {
    menuT += dt;
    if (playerCar) {
      playerCar.position.set(0, 0, 0);
      playerCar.rotation.set(0, 0.35 + Math.sin(menuT * 0.5) * 0.08, 0);
    }
    // slow orbit of the camera to show the vehicle
    var a = 0.6 + Math.sin(menuT * 0.22) * 1.1;
    camPos.lerp(new THREE.Vector3(Math.sin(a) * 9.5, 3.0, Math.cos(a) * 9.5), Math.min(1, dt * 2.0));
    camLook.lerp(new THREE.Vector3(0, 1.0, 0), Math.min(1, dt * 2.6));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    setFov(52, dt, 2.0);
  }

  /* =====================================================================
     MAIN LOOP
     ===================================================================== */
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  var last = nowMs();
  var firstFrame = true;
  var useTimer = /[?&]tick=1/.test(window.location.search);

  function scheduleNext() {
    if (useTimer) setTimeout(function () { frame(nowMs()); }, 16);
    else requestAnimationFrame(frame);
  }

  function frame(now) {
    scheduleNext();
    if (typeof now !== 'number') now = nowMs();
    var dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.05) dt = 0.05;

    if (state === 'playing') updatePlay(dt);
    else if (state === 'garage') updateGarage(dt);
    else if (state === 'menu') {
      menuT += dt;
      // slow orbit of the player car in the menu
      if (playerCar) {
        playerCar.position.set(player.x, 0, player.z);
        playerCar.rotation.y = -player.heading;
      }
      camera.position.set(player.x + 11, 3.4, player.z + 11);
      camera.lookAt(player.x, 1, player.z);
      setFov(60, dt, 2.0);
    }

    renderer.render(scene, camera);

    if (firstFrame) {
      firstFrame = false;
      hide($('loader'));
      show($('menu'));
      adEvent('hide_splash');
    }
  }

  /* =====================================================================
     INPUT
     ===================================================================== */
  function bindInput() {
    window.addEventListener('keydown', function (e) {
      var k = e.key;
      if (state === 'garage') {
        if (k === 'ArrowLeft' || k === 'a' || k === 'A') { selectVehicle(slotIndex - 1); e.preventDefault(); }
        else if (k === 'ArrowRight' || k === 'd' || k === 'D') { selectVehicle(slotIndex + 1); e.preventDefault(); }
        return;
      }
      if (state !== 'playing') return;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { input.left = true; e.preventDefault(); }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { input.right = true; e.preventDefault(); }
      else if (k === 'ArrowUp' || k === 'w' || k === 'W') { input.gas = true; e.preventDefault(); }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { input.brake = true; e.preventDefault(); }
      else if (k === ' ' || k === 'Shift') { input.boost = true; e.preventDefault(); }
      else if (k === 'p' || k === 'P') { setPause(true); }
      else if (k === 'Escape') { setPause(true); }
    });
    window.addEventListener('keyup', function (e) {
      var k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') input.left = false;
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') input.right = false;
      else if (k === 'ArrowUp' || k === 'w' || k === 'W') input.gas = false;
      else if (k === 'ArrowDown' || k === 's' || k === 'S') input.brake = false;
      else if (k === ' ' || k === 'Shift') input.boost = false;
    });

    // ---- touch buttons ----
    function bindHold(id, on, off) {
      var el = $(id);
      if (!el) return;
      function d(e) { e.preventDefault(); e.stopPropagation(); on(); }
      function u(e) { e.stopPropagation(); off(); }
      el.addEventListener('touchstart', d, { passive: false });
      el.addEventListener('touchend', u);
      el.addEventListener('touchcancel', u);
      el.addEventListener('mousedown', d);
      el.addEventListener('mouseup', u);
      el.addEventListener('mouseleave', u);
    }
    bindHold('btnGas', function () { input.gas = true; touch.gas = true; }, function () { input.gas = false; touch.gas = false; });
    bindHold('btnBrake', function () { input.brake = true; touch.brake = true; }, function () { input.brake = false; touch.brake = false; });
    bindHold('btnBoost', function () { input.boost = true; touch.boost = true; }, function () { input.boost = false; touch.boost = false; });

    // ---- steering buttons ----
    var steerTimer = null;
    function steerOn(side) {
      if (state !== 'playing') return;
      touch.steer[side] = true;
    }
    function steerOff(side) {
      delete touch.steer[side];
    }
    function bindSteer(id, side) {
      var el = $(id);
      if (!el) return;
      function d(e) { e.preventDefault(); e.stopPropagation(); steerOn(side); }
      function u(e) { e.stopPropagation(); steerOff(side); }
      el.addEventListener('touchstart', d, { passive: false });
      el.addEventListener('touchend', u);
      el.addEventListener('touchcancel', u);
      el.addEventListener('mousedown', d);
      el.addEventListener('mouseup', u);
      el.addEventListener('mouseleave', u);
    }
    bindSteer('btnLeft', 'left');
    bindSteer('btnRight', 'right');

    // ---- pointer steering fallback (touch anywhere outside buttons) ----
    function isNoSteer(target) {
      return !!(target && target.closest && target.closest('.noSteer, button, .screen'));
    }
    window.addEventListener('touchstart', function (e) {
      if (state !== 'playing') return;
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (isNoSteer(t.target)) continue;
        if (e.cancelable) e.preventDefault();
        var side = t.clientX < window.innerWidth * 0.5 ? 'left' : 'right';
        touch.ptr[side] = true;
        touch.ptr['id' + t.identifier] = side;
      }
    }, { passive: false });
    window.addEventListener('touchend', function (e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        var side = touch.ptr['id' + t.identifier];
        if (side) { delete touch.ptr[side]; delete touch.ptr['id' + t.identifier]; }
      }
    }, { passive: true });

    // ---- pause button ----
    var bp = $('btnPause');
    if (bp) bp.addEventListener('click', function (e) { e.stopPropagation(); Sound.play('click'); setPause(true); });
  }

  /* =====================================================================
     UI BUTTONS
     ===================================================================== */
  function bindUI() {
    function click(id, fn) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        Sound.play('click');
        fn(e);
      });
    }
    click('btnPlay', function () { adInter(); startGame(); });
    click('btnGarage', function () { enterGarage(); });
    click('btnMissions', function () { hideAllScreens(); show($('missions')); refreshMissionList(); });
    click('msBack', function () { enterMenu(); });
    click('btnHowto', function () { hideAllScreens(); show($('howto')); });
    click('btnHowClose', function () { hide($('howto')); show($('menu')); });
    click('btnSound', function () {
      var on = !Sound.isOn();
      Sound.setOn(on);
      $('btnSound').textContent = 'SOUND: ' + (on ? 'ON' : 'OFF');
      if (on) {
        if (state === 'playing' || state === 'paused') Sound.startBgm('game');
        else if (state === 'menu') Sound.startBgm('menu');
      }
    });
    click('btnMore', function () { adEvent('show_more'); });
    click('btnRate', function () { adEvent('show_rate'); });
    click('btnShare', function () { adEvent('show_share'); });
    click('btnPrivacy', function () { adEvent('show_privacy'); });

    // garage
    click('tabCars', function () { setTab('car'); });
    click('tabBikes', function () { setTab('bike'); });
    click('garPrev', function () { selectVehicle(slotIndex - 1); });
    click('garNext', function () { selectVehicle(slotIndex + 1); });
    click('garRace', function () { adInter(); startGame(); });
    click('garBack', function () { enterMenu(); });

    // pause
    click('btnResume', function () { setPause(false); });
    click('btnRestartP', function () { adInter(); startGame(); });
    click('btnMissionsP', function () { hide($('pause')); show($('missions')); refreshMissionList(); });
    click('btnMenuP', function () { enterMenu(); });

    // results
    click('resAgain', function () { adInter(); startGame(); });
    click('resRoam', function () { enterMenu(); });
    click('resList', function () { hide($('result')); hideAllScreens(); show($('missions')); refreshMissionList(); });
  }

  function setTab(kind) {
    if (vehicleKind === kind && $('tab' + (kind === 'car' ? 'Cars' : 'Bikes')).classList.contains('active')) return;
    vehicleKind = kind;
    var cb = $('tabCars'), bb = $('tabBikes');
    if (cb) cb.classList.toggle('active', kind === 'car');
    if (bb) bb.classList.toggle('active', kind === 'bike');
    // keep the index inside the new list
    if (slotIndex >= allVehicles().length) slotIndex = 0;
    applySelection();
    updateGarageUI();
  }

  /* =====================================================================
     LIFECYCLE
     ===================================================================== */
  window.addEventListener('resize', function () {
    var w = window.innerWidth, h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });

  // Phone call / app switch: pause the run, drop all held inputs and sounds.
  function pauseForSystem() {
    releaseInputs();
    if (state === 'playing') setPause(true);
    Sound.stopBgm(); Sound.engineStop();
  }
  // Back in the app: reset the clock (no time jump), keep the PAUSED screen on top
  // so the player can tap RESUME (or MAIN MENU) and nothing moves while away.
  function resumeFromSystem() {
    if (document.hidden) return;
    last = nowMs();
    releaseInputs();
    if (state === 'paused') {
      hide($('menu')); hide($('garage')); hide($('missions')); hide($('howto')); hide($('result'));
      show($('pause'));
    } else if (state === 'menu' || state === 'garage') {
      if (Sound.isOn()) Sound.startBgm('menu');
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseForSystem();
    else resumeFromSystem();
  });
  window.addEventListener('blur', function () { if (state === 'playing') { pauseForSystem(); last = nowMs(); } });
  window.addEventListener('focus', function () { resumeFromSystem(); });
  window.addEventListener('pagehide', function () { pauseForSystem(); });
  window.addEventListener('pageshow', function () { resumeFromSystem(); });

  /* =====================================================================
     BOOT
     ===================================================================== */
  initMinimap();
  bindInput();
  bindUI();
  makeTraffic();
  makeCoins();
  makePeople();
  buildPlayer();
  refreshMissionList();
  enterMenu();
  scheduleNext();

  // test hook, only active with ?tick=1 (preview / automated tests)
  if (useTimer) {
    window.__cd = {
      step: function (n, sec) {
        n = n || 1; sec = sec || 0.033;
        for (var i = 0; i < n; i++) frame(last + sec * 1000);
      },
      info: function () {
        return {
          state: state, x: player.x, z: player.z, heading: player.heading, speed: player.speed,
          coins: player.coins, cash: player.cash, boost: player.boost, boostOn: player.boosting,
          onRoad: isOnRoad(player.x, player.z),
          mission: activeMission ? { name: activeMission.name, progress: activeMission.progress, timer: missionTimer } : null,
          car: playerCar ? { parts: playerCar.children.length, wheels: (playerCar.userData.wheels || []).length } : null,
          buildings: buildings.length, traffic: trafficPool.filter(function (t) { return t.active; }).length
        };
      },
      tp: function (x, z, h) { player.x = x; player.z = z; if (h != null) player.heading = h; },
      setTimer: function (s) { missionTimer = s; },
      add: function (g) { scene.add(g); return g; },
      driver: function () { var d = playerCar && playerCar.userData && playerCar.userData.driver; return d ? { kind: d.kind, x: d.root.position.x, y: d.root.position.y, z: d.root.position.z, children: d.root.children.length } : null; },
      peopleCount: function () { return people.length; },
      ppl: function () { return people.slice(0, 4).map(function (p) { return [p.g.position.x, p.g.position.z, p.g.rotation.y]; }); },
      coins: function () { var o = []; for (var i = 0; i < coinPool.length; i++) if (coinPool[i].active) o.push([coinPool[i].x, coinPool[i].z]); return o; },
      input: input
    };
  }
})();
