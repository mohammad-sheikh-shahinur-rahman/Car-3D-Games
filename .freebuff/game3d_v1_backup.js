/* =====================================================================
   CAR DRIVER 3D - Neon Night Racer
   Real 3D endless highway racer built on Three.js (global THREE, r147).
   Works offline inside the Android WebView shell.
   ===================================================================== */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function show(el) { if (el) el.classList.remove('hidden'); }
  function hide(el) { if (el) el.classList.add('hidden'); }

  /* ---------------- native ad bridge helpers ---------------- */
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
        if (!enabled) { stopBgm(); engineStop(); }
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
  scene.fog = new THREE.FogExp2(0x0b0524, 0.0072);
  var camera = new THREE.PerspectiveCamera(72, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 1400);

  /* =====================================================================
     WORLD CONSTANTS
     ===================================================================== */
  var LANES = [-4.5, -1.5, 1.5, 4.5];
  var ROAD_HALF = 6.0;
  var X_LIMIT = 4.85;
  var BASE_SPEED = 33;
  var BOOST_MULT = 1.62;
  var TRAFFIC_COLORS = [0xff2bd6, 0x00d0ff, 0x9b5cff, 0xffd23f, 0xf2ecff];
  var CITY_L = 340;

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
  scene.add(new THREE.AmbientLight(0x6a5aac, 0.62));
  scene.add(new THREE.HemisphereLight(0xb9a6ff, 0x130a2c, 0.62));
  var sunLight = new THREE.DirectionalLight(0xdfe8ff, 1.15);
  sunLight.position.set(-10, 18, -25);
  scene.add(sunLight);

  /* =====================================================================
     SKY, SUN, STARS, GROUND, ROAD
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

  (function makeSun() {
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(128, 128, 8, 128, 128, 126);
    grd.addColorStop(0.0, '#fff59a');
    grd.addColorStop(0.45, '#ffb13d');
    grd.addColorStop(0.8, '#ff2d95');
    grd.addColorStop(1.0, 'rgba(255,45,149,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (var i = 0; i < 7; i++) {
      g.fillRect(0, 136 + i * 17, 256, 4 + i * 1.3);
    }
    var m = new THREE.Mesh(
      new THREE.PlaneGeometry(170, 170),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false })
    );
    m.position.set(10, 40, -560);
    m.renderOrder = -9;
    scene.add(m);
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

  var groundTex;
  (function makeGround() {
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d');
    g.fillStyle = '#0a0420'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(120,70,255,0.85)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 1); g.lineTo(256, 1); g.moveTo(1, 0); g.lineTo(1, 256); g.stroke();
    g.strokeStyle = 'rgba(0,229,255,0.32)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
    groundTex = new THREE.CanvasTexture(c);
    groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(70, 70);
    groundTex.anisotropy = 4;
    var m = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400),
      new THREE.MeshBasicMaterial({ map: groundTex })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, -0.06, -320);
    scene.add(m);
  })();

  var ROAD_LEN = 420;
  (function makeRoad() {
    var road = new THREE.Mesh(
      new THREE.PlaneGeometry(12, ROAD_LEN),
      new THREE.MeshStandardMaterial({ color: 0x120a2c, roughness: 0.7, metalness: 0.38 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, 20 - ROAD_LEN / 2);
    scene.add(road);

    var stripGeo = new THREE.PlaneGeometry(0.22, ROAD_LEN);
    var l = new THREE.Mesh(stripGeo, new THREE.MeshBasicMaterial({ color: 0xff3df0 }));
    l.rotation.x = -Math.PI / 2; l.position.set(-5.86, 0.02, 20 - ROAD_LEN / 2); scene.add(l);
    var r = new THREE.Mesh(stripGeo, new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
    r.rotation.x = -Math.PI / 2; r.position.set(5.86, 0.02, 20 - ROAD_LEN / 2); scene.add(r);

    var barMat = new THREE.MeshStandardMaterial({ color: 0x1b1140, roughness: 0.6, metalness: 0.5 });
    [-1, 1].forEach(function (s) {
      var b = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, ROAD_LEN), barMat);
      b.position.set(s * 6.25, 0.25, 20 - ROAD_LEN / 2);
      scene.add(b);
    });
  })();

  /* lane dashes: one scrolling group, pattern repeats every 8 units */
  var dashGroup = new THREE.Group();
  (function makeDashes() {
    var geo = new THREE.PlaneGeometry(0.15, 3.0);
    var mat = new THREE.MeshBasicMaterial({ color: 0xbfe9ff });
    [-3, 0, 3].forEach(function (x) {
      for (var k = 0; k < 32; k++) {
        var m = new THREE.Mesh(geo, mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, 0.015, -8 * k);
        dashGroup.add(m);
      }
    });
    scene.add(dashGroup);
  })();

  /* =====================================================================
     CITY: BUILDINGS + STREET LAMPS (two copies of a 340 unit strip)
     ===================================================================== */
  function windowTexture(wall, litA, litB, cols, rows) {
    var c = document.createElement('canvas'); c.width = 128; c.height = 256;
    var g = c.getContext('2d');
    g.fillStyle = wall; g.fillRect(0, 0, 128, 256);
    var cw = 128 / cols, ch = 256 / rows;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        if (Math.random() < 0.58) {
          g.fillStyle = Math.random() < 0.5 ? litA : litB;
          g.globalAlpha = 0.5 + Math.random() * 0.5;
          g.fillRect(x * cw + cw * 0.2, y * ch + ch * 0.22, cw * 0.6, ch * 0.52);
        }
      }
    }
    g.globalAlpha = 1;
    var t = new THREE.CanvasTexture(c);
    return t;
  }

  var cityGroup = new THREE.Group();
  (function makeCity() {
    var mats = [
      new THREE.MeshBasicMaterial({ map: windowTexture('#0d0726', '#00e5ff', '#ff3df0', 5, 12) }),
      new THREE.MeshBasicMaterial({ map: windowTexture('#120a33', '#9b5cff', '#ffcf4d', 6, 10) }),
      new THREE.MeshBasicMaterial({ map: windowTexture('#0a0620', '#ff3df0', '#00e5ff', 4, 14) }),
      new THREE.MeshBasicMaterial({ map: windowTexture('#160b3d', '#7dffe6', '#ff7a3d', 7, 9) }),
      new THREE.MeshBasicMaterial({ map: windowTexture('#0c0729', '#c9a7ff', '#5ad7ff', 5, 11) })
    ];
    var lampMatCyan = new THREE.MeshBasicMaterial({ color: 0x8ff4ff });
    var lampMatPink = new THREE.MeshBasicMaterial({ color: 0xff7be9 });
    var poleMat = new THREE.MeshStandardMaterial({ color: 0x2a1c5e, roughness: 0.6, metalness: 0.5 });
    var lampGeo = new THREE.BoxGeometry(0.9, 0.14, 0.42);
    var poleGeo = new THREE.BoxGeometry(0.14, 6.2, 0.14);
    var armGeo = new THREE.BoxGeometry(1.7, 0.12, 0.14);
    var glowGeo = new THREE.PlaneGeometry(3.2, 3.2);

    function buildStrip(extraZ) {
      var i;
      // buildings
      for (var side = -1; side <= 1; side += 2) {
        var z = -4;
        while (z > -CITY_L) {
          var d = rnd(13, 22);
          var w = rnd(9, 17);
          var h = rnd(18, 74);
          var b = new THREE.Mesh(UNIT_BOX, pick(mats));
          b.scale.set(w, h, d);
          var x = side * (ROAD_HALF + 6.5 + w / 2 + rnd(0, 12));
          b.position.set(x, h / 2 - 0.05, z - d / 2 + extraZ);
          cityGroup.add(b);
          z -= d + rnd(2, 8);
        }
      }
      // street lamps
      for (var k = 0; k < 14; k++) {
        var s = (k % 2 === 0) ? -1 : 1;
        var lz = -10 - k * 24 + extraZ;
        var pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(s * 7.0, 3.1, lz);
        cityGroup.add(pole);
        var arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(s * 6.25, 6.15, lz);
        cityGroup.add(arm);
        var lamp = new THREE.Mesh(lampGeo, s < 0 ? lampMatCyan : lampMatPink);
        lamp.position.set(s * 5.6, 6.02, lz);
        cityGroup.add(lamp);
        var gl = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({
          map: glowTex(), color: s < 0 ? 0x33d6ff : 0xff3df0, transparent: true,
          opacity: s < 0 ? 0.4 : 0.36, blending: THREE.AdditiveBlending, depthWrite: false
        }));
        gl.position.set(s * 5.6, 5.9, lz);
        cityGroup.add(gl);
        i = k;
      }
    }
    buildStrip(0);
    buildStrip(-CITY_L);
    scene.add(cityGroup);
  })();

  /* =====================================================================
     NEON ARCHES over the road
     ===================================================================== */
  var arches = [];
  (function makeArches() {
    var pillarGeo = new THREE.BoxGeometry(0.42, 6.4, 0.42);
    var beamGeo = new THREE.BoxGeometry(14.6, 0.42, 0.42);
    var innerGeo = new THREE.BoxGeometry(13.6, 0.12, 0.12);
    for (var i = 0; i < 6; i++) {
      var g = new THREE.Group();
      var col = (i % 2 === 0) ? 0x00e5ff : 0xff3df0;
      var mat = new THREE.MeshBasicMaterial({ color: col });
      var white = new THREE.MeshBasicMaterial({ color: 0xe8fbff });
      var p1 = new THREE.Mesh(pillarGeo, mat); p1.position.set(-6.75, 3.2, 0); g.add(p1);
      var p2 = new THREE.Mesh(pillarGeo, mat); p2.position.set(6.75, 3.2, 0); g.add(p2);
      var b = new THREE.Mesh(beamGeo, mat); b.position.set(0, 6.35, 0); g.add(b);
      var n = new THREE.Mesh(innerGeo, white); n.position.set(0, 6.02, 0.06); g.add(n);
      g.position.z = -34 - i * 46;
      scene.add(g);
      arches.push(g);
    }
  })();

  /* =====================================================================
     ENVIRONMENT REFLECTIONS (realistic paint and glass reflections)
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
     MATERIALS + SCULPTED GEOMETRY HELPERS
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

  // smooth sculpted shell built from rounded cross-sections along the car length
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

  // wheel with rounded tire, rim barrel, spokes / aero cover and brake disc
  function makeWheel(r, width, o) {
    o = o || {};
    var pivot = new THREE.Group();
    var side = new THREE.Group();
    var spin = new THREE.Group();
    var rubber = new THREE.MeshStandardMaterial({ color: 0x0a0a0f, roughness: 0.92, metalness: 0.04 });
    var rimM = new THREE.MeshStandardMaterial({ color: o.rim != null ? o.rim : 0x9aa0ad, roughness: 0.2, metalness: 1.0, envMapIntensity: 1.4 });
    var darkM = new THREE.MeshStandardMaterial({ color: 0x2a2d38, roughness: 0.34, metalness: 0.9, envMapIntensity: 1.3 });
    var tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, width, 24, 1), rubber);
    tire.rotation.z = Math.PI / 2; spin.add(tire);
    var shoulder = new THREE.Mesh(new THREE.TorusGeometry(r - 0.075, 0.085, 8, 24), rubber);
    shoulder.rotation.y = Math.PI / 2; spin.add(shoulder);
    var rimR = r * (o.cover ? 0.76 : 0.65);
    var barrelM = o.rimDark ? darkM : rimM;
    var barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, width * 0.98, 22), barrelM);
    barrel.rotation.z = Math.PI / 2; spin.add(barrel);
    var faceX = width / 2 + 0.012;
    var i, ang;
    if (o.cover) {
      var cov = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.95, rimR * 0.95, 0.04, 24), barrelM);
      cov.rotation.z = Math.PI / 2; cov.position.x = faceX - 0.02; spin.add(cov);
      var slotM = new THREE.MeshBasicMaterial({ color: 0x05050a });
      for (i = 0; i < 5; i++) {
        ang = i * Math.PI * 2 / 5;
        var slot = new THREE.Mesh(new THREE.BoxGeometry(0.03, rimR * 0.7, rimR * 0.16), slotM);
        slot.position.set(faceX + 0.004, Math.cos(ang) * rimR * 0.62, Math.sin(ang) * rimR * 0.62);
        slot.rotation.x = ang; spin.add(slot);
      }
    } else {
      var nSpokes = o.spokes || 5;
      for (i = 0; i < nSpokes; i++) {
        ang = (i / nSpokes) * Math.PI * 2;
        var sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, rimR * 1.75, rimR * 0.24), rimM);
        sp.position.set(faceX, Math.cos(ang) * rimR * 0.5, Math.sin(ang) * rimR * 0.5);
        sp.rotation.x = ang;
        spin.add(sp);
      }
    }
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.34, rimR * 0.34, 0.06, 14), rimM);
    hub.rotation.z = Math.PI / 2; hub.position.x = faceX + 0.02; spin.add(hub);
    // brake disc spins, caliper stays
    var disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.74, rimR * 0.74, 0.035, 20), new THREE.MeshStandardMaterial({ color: 0x80838d, roughness: 0.32, metalness: 0.95 }));
    disc.rotation.z = Math.PI / 2; disc.position.x = faceX - 0.14; spin.add(disc);
    if (o.caliper != null) {
      var cal = new THREE.Mesh(new THREE.BoxGeometry(0.075, rimR * 0.62, rimR * 0.36), plainMat(o.caliper, 0.35, 0.6));
      cal.position.set(faceX - 0.11, rimR * 0.45, -rimR * 0.38); side.add(cal);
    }
    if (o.tireRing != null) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(r - 0.085, 0.022, 6, 28), new THREE.MeshBasicMaterial({ color: o.tireRing }));
      ring.rotation.y = Math.PI / 2; ring.position.x = width / 2 + 0.02; spin.add(ring);
    }
    side.add(spin);
    pivot.add(side);
    return { pivot: pivot, side: side, spin: spin, r: r };
  }

  /* =====================================================================
     CAR BODY PROFILES (dimensions in metres, front = -z, rear = +z)
     ===================================================================== */
  var BODY = {
    super: {
      w:  [[-2.25, 0.58], [-2.0, 0.80], [-1.5, 0.93], [-0.7, 0.98], [0.3, 1.00], [1.3, 1.03], [1.9, 0.98], [2.25, 0.80]],
      yb: [[-2.25, 0.38], [-1.9, 0.27], [1.55, 0.26], [1.95, 0.34], [2.25, 0.44]],
      yt: [[-2.25, 0.50], [-1.9, 0.60], [-1.3, 0.72], [-0.7, 0.84], [0.2, 0.90], [1.2, 0.92], [1.85, 0.96], [2.25, 0.88]],
      nExp: 3.1,
      canopyW: [[-1.05, 0.66], [-0.62, 0.73], [0.0, 0.72], [0.45, 0.66], [0.9, 0.53], [1.4, 0.30]],
      canopyT: [[-1.05, 0.85], [-0.62, 1.07], [-0.22, 1.27], [0.25, 1.31], [0.7, 1.19], [1.05, 0.99], [1.4, 0.86]],
      canopyB: [[-1.05, 0.80], [0.0, 0.86], [1.4, 0.82]],
      roofW: [[-0.45, 0.56], [0.05, 0.60], [0.55, 0.52], [0.85, 0.40]],
      roofT: [[-0.45, 1.13], [-0.2, 1.28], [0.25, 1.325], [0.7, 1.21], [0.85, 1.09]],
      roofB: [[-0.45, 1.08], [0.2, 1.28], [0.85, 1.06]],
      wf: [-1.40, 0.88, 0.42, 0.32], wr: [1.40, 0.88, 0.42, 0.32]
    },
    wedge: {
      w:  [[-2.2, 0.62], [-1.9, 0.84], [-1.2, 0.97], [0.0, 1.02], [1.3, 1.05], [1.9, 1.0], [2.2, 0.86]],
      yb: [[-2.2, 0.36], [-1.9, 0.25], [1.6, 0.25], [2.0, 0.36], [2.2, 0.46]],
      yt: [[-2.2, 0.44], [-1.8, 0.52], [-1.1, 0.63], [-0.5, 0.78], [0.3, 0.86], [1.2, 0.90], [1.9, 0.96], [2.2, 0.90]],
      nExp: 4.4,
      canopyW: [[-1.1, 0.66], [-0.6, 0.72], [0.0, 0.70], [0.5, 0.62], [1.0, 0.46], [1.45, 0.26]],
      canopyT: [[-1.1, 0.80], [-0.55, 0.97], [-0.1, 1.15], [0.3, 1.18], [0.7, 1.10], [1.1, 0.95], [1.45, 0.86]],
      canopyB: [[-1.1, 0.76], [0.2, 0.84], [1.45, 0.82]],
      roofW: [[-0.35, 0.55], [0.1, 0.58], [0.6, 0.48], [0.95, 0.36]],
      roofT: [[-0.35, 1.02], [-0.1, 1.16], [0.3, 1.19], [0.7, 1.11], [0.95, 1.0]],
      roofB: [[-0.35, 0.98], [0.3, 1.15], [0.95, 0.98]],
      wf: [-1.42, 0.88, 0.42, 0.32], wr: [1.40, 0.90, 0.44, 0.36]
    },
    muscle: {
      w:  [[-2.3, 0.80], [-2.0, 0.95], [-1.0, 1.02], [0.0, 1.03], [1.2, 1.04], [1.9, 1.0], [2.3, 0.9]],
      yb: [[-2.3, 0.42], [-2.0, 0.30], [1.7, 0.30], [2.3, 0.50]],
      yt: [[-2.3, 0.78], [-2.0, 0.86], [-1.0, 0.95], [-0.7, 1.0], [0.1, 1.02], [0.9, 1.02], [1.6, 1.0], [2.3, 0.92]],
      nExp: 4.8,
      canopyW: [[-0.95, 0.78], [-0.6, 0.82], [0.0, 0.80], [0.5, 0.76], [1.0, 0.62]],
      canopyT: [[-0.95, 1.0], [-0.6, 1.28], [-0.1, 1.42], [0.4, 1.42], [0.85, 1.26], [1.05, 1.04]],
      canopyB: [[-0.95, 0.95], [0.0, 1.0], [1.05, 0.94]],
      roofW: null,
      wf: [-1.42, 0.92, 0.42, 0.34], wr: [1.38, 0.95, 0.48, 0.44]
    }
  };

  var rustTexCache = null;
  function rustTexture() {
    if (rustTexCache) return rustTexCache;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    g.fillStyle = '#7d6f63'; g.fillRect(0, 0, 128, 128);
    var cols = ['#8a5a3a', '#a3622f', '#6e5d52', '#4c4a4a', '#9b6a3c', '#5d5148', '#b06d36'];
    for (var i = 0; i < 280; i++) {
      g.fillStyle = cols[Math.floor(Math.random() * cols.length)];
      g.globalAlpha = 0.25 + Math.random() * 0.5;
      g.fillRect(Math.random() * 128, Math.random() * 128, 4 + Math.random() * 26, 3 + Math.random() * 12);
    }
    g.globalAlpha = 1;
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
    rustTexCache = t;
    return t;
  }

  /* =====================================================================
     COUPE / MUSCLE CAR BUILDER (sculpted body, glass canopy, detailed wheels)
     ===================================================================== */
  function buildCoupe(cfg, isPlayer) {
    var g = new THREE.Group();
    var P = BODY[cfg.profile || 'super'];
    var paint = cfg.rust
      ? new THREE.MeshStandardMaterial({ map: rustTexture(), color: 0xffffff, roughness: 0.82, metalness: 0.28 })
      : paintMat(cfg.paint, cfg.rough, cfg.metal, cfg.env);
    var dark = plainMat(0x0c0b12, 0.5, 0.55);
    var accentMat = new THREE.MeshBasicMaterial({ color: cfg.accent != null ? cfg.accent : 0x00e5ff });
    var glass = cfg.rust ? new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.45, metalness: 0.4 }) : GLASS_MAT;

    // sculpted shell + glass greenhouse + painted roof
    g.add(makeLoft({ w: P.w, yb: P.yb, yt: P.yt, nExp: P.nExp }, paint, 28, 20));
    g.add(makeLoft({ w: P.canopyW, yb: P.canopyB, yt: P.canopyT, nExp: 2.6 }, glass, 18, 16));
    if (P.roofW) {
      var roofPaint = cfg.roofPaint != null ? paintMat(cfg.roofPaint, cfg.rough, cfg.metal, cfg.env) : paint;
      g.add(makeLoft({ w: P.roofW, yb: P.roofB, yt: P.roofT, nExp: 2.4 }, roofPaint, 10, 12));
    }

    // wheels
    var wheels = [];
    var wo = { rim: cfg.rim != null ? cfg.rim : 0x9aa0ad, rimDark: !!cfg.rimDark, cover: !!cfg.cover, spokes: cfg.spokes || 5, caliper: cfg.caliper };
    function wheel(z, x, r, width, o, front) {
      var w = makeWheel(r, width, o);
      w.pivot.position.set(x, r, z);
      if (x < 0) w.side.rotation.y = Math.PI;
      w.pivot.userData.front = !!front;
      g.add(w.pivot);
      wheels.push(w);
    }
    wheel(P.wf[0], P.wf[1], P.wf[2], P.wf[3], wo, true);
    wheel(P.wf[0], -P.wf[1], P.wf[2], P.wf[3], wo, true);
    wheel(P.wr[0], P.wr[1], P.wr[2], P.wr[3], cfg.rearWO || wo, false);
    wheel(P.wr[0], -P.wr[1], P.wr[2], P.wr[3], cfg.rearWO || wo, false);

    var fw = keyCurve(P.w), fy = keyCurve(P.yt), fb = keyCurve(P.yb);
    var frontZ = P.w[0][0], rearZ = P.w[P.w.length - 1][0];
    var beltF = fy(-0.65), beltR = fy(rearZ - 0.3);
    var noseTop = fy(frontZ + 0.2), noseBot = fb(frontZ + 0.05);

    // front grille, splitter
    addPart(g, new THREE.BoxGeometry(fw(frontZ + 0.2) * 1.15, (noseTop - noseBot) * 0.5, 0.10), dark, 0, (noseTop + noseBot) / 2 - 0.02, frontZ + 0.03);
    addPart(g, new THREE.BoxGeometry(fw(frontZ + 0.3) * 1.5, 0.055, 0.30), dark, 0, Math.max(0.25, noseBot - 0.04), frontZ + 0.08);

    // headlights
    var headMat = new THREE.MeshBasicMaterial({ color: 0xeafcff });
    [-1, 1].forEach(function (s) {
      var hx = s * fw(frontZ + 0.25) * 0.64, hy = fy(frontZ + 0.22) - 0.055;
      addPart(g, new THREE.BoxGeometry(0.44, 0.07, 0.06), headMat, hx, hy, frontZ + 0.09, 0, 0, s * -0.14);
      glowSprite(g, 0xbff6ff, 1.05, hx, hy, frontZ + 0.02, 0.78);
      if (cfg.drl) {
        addPart(g, new THREE.BoxGeometry(0.62, 0.045, 0.05), accentMat, s * fw(frontZ + 0.4) * 0.66, hy - 0.085, frontZ + 0.10, 0, 0, s * -0.10);
      }
    });

    // tail light bar + glow
    var ty = beltR - 0.06;
    var tailMat = new THREE.MeshBasicMaterial({ color: cfg.tail != null ? cfg.tail : 0xff1740 });
    addPart(g, new THREE.BoxGeometry(fw(rearZ - 0.15) * 1.42, 0.085, 0.07), tailMat, 0, ty, rearZ - 0.035);
    var tg = cfg.tailGlow != null ? cfg.tailGlow : 0xff2b6a;
    glowSprite(g, tg, 0.85, -0.55, ty, rearZ + 0.05, 0.6);
    glowSprite(g, tg, 0.85, 0.55, ty, rearZ + 0.05, 0.6);

    // diffuser + exhausts
    addPart(g, new THREE.BoxGeometry(fw(rearZ - 0.2) * 1.5, 0.16, 0.14), dark, 0, 0.33, rearZ - 0.02);
    [-1, 1].forEach(function (s) {
      addPart(g, new THREE.CylinderGeometry(0.075, 0.085, 0.28, 12), plainMat(0x3a3d46, 0.3, 0.95), s * fw(rearZ - 0.3) * 0.46, 0.40, rearZ + 0.01, Math.PI / 2, 0, 0);
    });

    // side skirts, neon strip, side intake, mirrors
    [-1, 1].forEach(function (s) {
      addPart(g, new THREE.BoxGeometry(0.08, 0.10, 2.25), dark, s * (fw(0) - 0.015), 0.30, 0);
      if (cfg.accent != null) {
        addPart(g, new THREE.BoxGeometry(0.035, 0.035, 2.1), accentMat, s * (fw(0) + 0.03), 0.36, 0);
      }
      if (cfg.intake) {
        addPart(g, new THREE.BoxGeometry(0.06, 0.30, 0.86), dark, s * (fw(0.55) + 0.006), beltF - 0.20, 0.55);
      }
      addPart(g, new THREE.BoxGeometry(0.20, 0.085, 0.15), paint, s * (fw(-0.5) + 0.12), beltF + 0.09, -0.64);
      addPart(g, new THREE.BoxGeometry(0.10, 0.035, 0.06), dark, s * (fw(-0.5) + 0.03), beltF + 0.045, -0.62);
    });

    // rear wing styles
    var deckY = fy(rearZ - 0.45);
    if (cfg.wing === 'lip') {
      var lipMat = cfg.wingPaint != null ? paintMat(cfg.wingPaint, 0.32, 0.6) : paint;
      addPart(g, new THREE.BoxGeometry(fw(rearZ - 0.45) * 1.55, 0.055, 0.28), lipMat, 0, deckY + 0.11, rearZ - 0.30);
      addPart(g, new THREE.BoxGeometry(0.08, 0.11, 0.12), dark, -0.55, deckY + 0.04, rearZ - 0.32);
      addPart(g, new THREE.BoxGeometry(0.08, 0.11, 0.12), dark, 0.55, deckY + 0.04, rearZ - 0.32);
    } else if (cfg.wing === 'big') {
      var wingMat = cfg.wingPaint != null ? paintMat(cfg.wingPaint, 0.3, 0.7) : paint;
      [-1, 1].forEach(function (s) {
        addPart(g, new THREE.BoxGeometry(0.085, 0.28, 0.16), dark, s * 0.60, deckY + 0.14, rearZ - 0.32);
        addPart(g, new THREE.BoxGeometry(0.055, 0.20, 0.54), dark, s * 0.97, deckY + 0.30, rearZ - 0.16);
      });
      addPart(g, new THREE.BoxGeometry(1.93, 0.065, 0.48), wingMat, 0, deckY + 0.29, rearZ - 0.16);
    }

    // rust muscle extras: roll cage, roof gun, bull bar
    if (cfg.cage) {
      var barM = plainMat(0x26272d, 0.45, 0.8);
      [-1, 1].forEach(function (s) {
        addBar(g, [s * 0.70, 1.0, -0.95], [s * 0.62, 1.40, -0.42], 0.045, barM);
        addBar(g, [s * 0.62, 1.42, -0.42], [s * 0.62, 1.42, 0.55], 0.045, barM);
        addBar(g, [s * 0.62, 1.42, 0.55], [s * 0.76, 1.0, 0.95], 0.045, barM);
      });
      addBar(g, [-0.62, 1.42, 0.55], [0.62, 1.42, 0.55], 0.045, barM);
      addBar(g, [-0.62, 1.42, -0.42], [0.62, 1.42, -0.42], 0.045, barM);
      addBar(g, [-0.62, 1.42, -0.42], [0.62, 1.42, 0.55], 0.04, barM);
    }
    if (cfg.gun) {
      var gunM = plainMat(0x17181d, 0.45, 0.75);
      addPart(g, new THREE.BoxGeometry(0.52, 0.15, 0.52), gunM, 0, 1.53, 0.16);
      addPart(g, new THREE.CylinderGeometry(0.075, 0.075, 1.15, 10), gunM, -0.11, 1.64, -0.48, Math.PI / 2, 0, 0);
      addPart(g, new THREE.CylinderGeometry(0.075, 0.075, 1.15, 10), gunM, 0.11, 1.64, -0.48, Math.PI / 2, 0, 0);
      addPart(g, new THREE.BoxGeometry(0.42, 0.12, 0.22), gunM, 0, 1.63, 0.02);
      addPart(g, new THREE.BoxGeometry(0.10, 0.30, 0.10), gunM, 0, 1.44, 0.55);
    }
    if (cfg.rust) {
      addPart(g, new THREE.BoxGeometry(1.9, 0.09, 0.14), plainMat(0x2a2a2c, 0.6, 0.6), 0, 0.62, frontZ - 0.02);
    }

    finalizeCar(g, cfg, isPlayer, wheels, rearZ);
    return g;
  }

  /* =====================================================================
     F1 CAR BUILDER (open wheels, halo, wings)
     ===================================================================== */
  function buildF1(cfg, isPlayer) {
    var g = new THREE.Group();
    var paint = paintMat(cfg.paint, cfg.rough != null ? cfg.rough : 0.25, cfg.metal != null ? cfg.metal : 0.7, cfg.env);
    var dark = plainMat(0x0b0b11, 0.42, 0.65);
    var carbon = new THREE.MeshStandardMaterial({ color: 0x101017, roughness: 0.35, metalness: 0.7, envMapIntensity: 1.2 });
    var accentMat = new THREE.MeshBasicMaterial({ color: cfg.accent != null ? cfg.accent : 0xffd400 });

    // monocoque, nose and engine cover
    var bodyP = {
      w:  [[-2.5, 0.10], [-2.25, 0.16], [-1.6, 0.24], [-0.9, 0.34], [-0.3, 0.44], [0.35, 0.46], [1.0, 0.40], [1.65, 0.26], [2.1, 0.14]],
      yb: [[-2.5, 0.20], [-1.6, 0.15], [1.5, 0.16], [2.1, 0.26]],
      yt: [[-2.5, 0.28], [-2.1, 0.34], [-1.4, 0.45], [-0.7, 0.62], [-0.15, 0.82], [0.35, 0.88], [0.95, 0.78], [1.6, 0.56], [2.1, 0.40]],
      nExp: 2.6
    };
    g.add(makeLoft(bodyP, paint, 30, 16));

    // sidepods with dark intakes
    var podGeo = new THREE.CapsuleGeometry(0.20, 1.35, 4, 12);
    [-1, 1].forEach(function (s) {
      var p = new THREE.Mesh(podGeo, paint);
      p.rotation.x = Math.PI / 2; p.scale.set(1.5, 1, 0.9);
      p.position.set(s * 0.48, 0.40, 0.10);
      g.add(p);
      addPart(g, new THREE.BoxGeometry(0.42, 0.24, 0.10), dark, s * 0.48, 0.43, -0.70);
    });
    // floor
    addPart(g, new THREE.BoxGeometry(1.5, 0.05, 3.6), carbon, 0, 0.13, 0.1);

    // cockpit, driver helmet, halo
    addPart(g, new THREE.SphereGeometry(0.30, 16, 10), dark, 0, 0.72, -0.10).scale.set(1, 0.5, 1.5);
    addPart(g, new THREE.SphereGeometry(0.165, 18, 14), paintMat(0xf0f2f6, 0.3, 0.4), 0, 0.86, -0.06);
    addPart(g, new THREE.BoxGeometry(0.26, 0.07, 0.06), new THREE.MeshStandardMaterial({ color: 0x0c1018, roughness: 0.1, metalness: 0.8 }), 0, 0.87, -0.20);
    addPart(g, new THREE.TorusGeometry(0.37, 0.035, 8, 22), dark, 0, 0.94, -0.05, Math.PI / 2, 0, 0);
    addPart(g, new THREE.BoxGeometry(0.055, 0.30, 0.06), dark, 0, 0.83, -0.43);
    // airbox + shark fin
    addPart(g, new THREE.SphereGeometry(0.20, 12, 10), paint, 0, 0.98, 0.42).scale.set(0.85, 0.95, 1.6);
    addPart(g, new THREE.CylinderGeometry(0.085, 0.085, 0.10, 12), dark, 0, 1.03, 0.16, Math.PI / 2, 0, 0);
    addPart(g, new THREE.BoxGeometry(0.035, 0.22, 0.70), paint, 0, 1.02, 1.05);

    // front wing + endplates
    addPart(g, new THREE.BoxGeometry(1.95, 0.045, 0.44), carbon, 0, 0.115, -2.12);
    addPart(g, new THREE.BoxGeometry(1.75, 0.04, 0.26), carbon, 0, 0.17, -2.34, -0.16, 0, 0);
    [-1, 1].forEach(function (s) {
      addPart(g, new THREE.BoxGeometry(0.055, 0.24, 0.60), paint, s * 0.975, 0.16, -2.2);
      addPart(g, new THREE.BoxGeometry(0.045, 0.20, 0.44), paint, s * 0.90, 0.15, -2.2);
    });

    // rear wing + endplates
    var wingMat = cfg.wingDark ? carbon : paint;
    addPart(g, new THREE.BoxGeometry(1.34, 0.05, 0.48), wingMat, 0, 1.00, 2.30);
    addPart(g, new THREE.BoxGeometry(1.30, 0.04, 0.22), carbon, 0, 1.10, 2.42, 0.38, 0, 0);
    [-1, 1].forEach(function (s) {
      addPart(g, new THREE.BoxGeometry(0.055, 0.50, 0.66), paint, s * 0.67, 0.92, 2.30);
    });
    addPart(g, new THREE.BoxGeometry(0.08, 0.42, 0.18), carbon, 0, 0.72, 2.22);

    // rain light, exhaust, nose accent
    addPart(g, new THREE.BoxGeometry(0.12, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0xff1740 }), 0, 0.56, 2.18);
    glowSprite(g, 0xff2b6a, 0.9, 0, 0.56, 2.25, 0.85);
    addPart(g, new THREE.CylinderGeometry(0.06, 0.07, 0.28, 10), dark, 0, 0.48, 1.98, Math.PI / 2, 0, 0);
    if (cfg.accent != null) {
      addPart(g, new THREE.BoxGeometry(0.10, 0.02, 2.2), accentMat, 0, 0.31, -1.25);
    }

    // exposed wheels + suspension arms
    var wheels = [];
    var wo = { rim: cfg.rim != null ? cfg.rim : 0x20222c, rimDark: true, spokes: 10, caliper: cfg.caliper, tireRing: cfg.tireRing };
    function fw(z, x, r, width, front) {
      var w = makeWheel(r, width, wo);
      w.pivot.position.set(x, r, z);
      if (x < 0) w.side.rotation.y = Math.PI;
      w.pivot.userData.front = !!front;
      g.add(w.pivot);
      wheels.push(w);
      var sx = x > 0 ? 1 : -1;
      [-0.10, 0.10].forEach(function (dz) {
        addBar(g, [sx * 0.30, r - 0.06, z + dz], [x - sx * 0.16, r - 0.04, z + dz], 0.022, dark);
        addBar(g, [sx * 0.34, r + 0.10, z - dz * 2], [x - sx * 0.16, r + 0.08, z - dz * 2], 0.022, dark);
      });
    }
    fw(-1.56, 0.93, 0.40, 0.34, true);
    fw(-1.56, -0.93, 0.40, 0.34, true);
    fw(1.44, 0.95, 0.46, 0.44, false);
    fw(1.44, -0.95, 0.46, 0.44, false);

    finalizeCar(g, cfg, isPlayer, wheels, 2.3);
    return g;
  }

  // shadow, neon under-glow, headlight beams and exhaust flames
  function finalizeCar(g, cfg, isPlayer, wheels, rearZ) {
    var sh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.2), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(0, 0.022, 0); g.add(sh);
    if (isPlayer) {
      var accent = cfg.accent != null ? cfg.accent : 0x00e5ff;
      var ug = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 5.8), new THREE.MeshBasicMaterial({ map: glowTex(), color: accent, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false }));
      ug.rotation.x = -Math.PI / 2; ug.position.set(0, 0.042, 0); g.add(ug);
      var sl1 = new THREE.SpotLight(0xcff4ff, 1.7, 75, 0.44, 0.55, 1.1);
      sl1.position.set(-0.55, 0.85, -1.9); sl1.target.position.set(-1.0, 0.1, -24); g.add(sl1); g.add(sl1.target);
      var sl2 = new THREE.SpotLight(0xcff4ff, 1.7, 75, 0.44, 0.55, 1.1);
      sl2.position.set(0.55, 0.85, -1.9); sl2.target.position.set(1.0, 0.1, -24); g.add(sl2); g.add(sl2.target);
      var under = new THREE.PointLight(accent, 1.0, 9, 2); under.position.set(0, 0.5, 0.3); g.add(under);
      var flameMat = new THREE.MeshBasicMaterial({ color: 0x7df3ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      var coneGeo = new THREE.ConeGeometry(0.13, 1.0, 8);
      var fz = rearZ + 0.45;
      var f1 = new THREE.Mesh(coneGeo, flameMat); f1.rotation.x = Math.PI / 2; f1.position.set(-0.40, 0.42, fz); f1.visible = false; g.add(f1);
      var f2 = new THREE.Mesh(coneGeo, flameMat); f2.rotation.x = Math.PI / 2; f2.position.set(0.40, 0.42, fz); f2.visible = false; g.add(f2);
      g.userData.flames = [f1, f2];
    }
    g.userData.wheels = wheels;
  }

  /* =====================================================================
     CAR CATALOG - 8 selectable cars (stats 1..5)
     ===================================================================== */
  var CAR_LIST = [
    { name: 'AUDI R8', body: 'coupe', profile: 'super', paint: 0xc6cad2, rough: 0.24, metal: 0.9,
      rim: 0xc9ccd4, spokes: 5, caliper: 0xd11a2c, wing: 'lip', wingPaint: 0x14151c,
      tail: 0xff1f4d, accent: 0x35d7ff, intake: true, stats: { speed: 4, grip: 4, boost: 4 } },
    { name: 'COUNTACH', body: 'coupe', profile: 'wedge', paint: 0xedece6, rough: 0.22, metal: 0.75,
      rim: 0xa9762e, spokes: 5, caliper: 0x1a1a1a, wing: 'big', wingPaint: 0xedece6,
      tail: 0xff1f2d, accent: 0xffb347, intake: true, stats: { speed: 4, grip: 3, boost: 4 } },
    { name: 'AERO BLUE', body: 'coupe', profile: 'super', paint: 0x1687e8, rough: 0.2, metal: 0.85, roofPaint: 0x0d1118,
      rim: 0x1c1e26, rimDark: true, spokes: 7, caliper: 0xd11a2c, wing: 'lip', wingPaint: 0x0d1118,
      tail: 0xff1f4d, accent: 0x00e5ff, intake: true, stats: { speed: 4, grip: 4, boost: 3 } },
    { name: 'FUTURA', body: 'coupe', profile: 'super', paint: 0xf2f4f8, rough: 0.22, metal: 0.55, roofPaint: 0xe8ebf2,
      rim: 0xe9edf5, cover: true, caliper: 0x00b8d4, wing: 'none',
      tail: 0x00c8ff, tailGlow: 0x35d7ff, accent: 0x00e5ff, drl: true, stats: { speed: 3, grip: 5, boost: 4 } },
    { name: 'STEALTH', body: 'coupe', profile: 'wedge', paint: 0x14151b, rough: 0.32, metal: 0.65,
      rim: 0x2a2d36, rimDark: true, spokes: 10, caliper: 0xff2bd6, wing: 'lip', wingPaint: 0x14151b,
      tail: 0xff1f4d, accent: 0x9b5cff, stats: { speed: 5, grip: 3, boost: 4 } },
    { name: 'F1 RED', body: 'f1', paint: 0xd7141f, rough: 0.24, metal: 0.6,
      rim: 0x15161c, rimDark: true, caliper: 0xffd400, tireRing: 0xffd400, wingDark: false, accent: 0xffd400,
      stats: { speed: 5, grip: 3, boost: 5 } },
    { name: 'RUST', body: 'coupe', profile: 'muscle', rust: true, paint: 0x8a5a3a,
      rim: 0x3a3a40, rimDark: true, spokes: 5, caliper: null, wing: 'lip', wingPaint: 0x2a2a2a,
      rearWO: { rim: 0x3a3a40, rimDark: true, spokes: 5 },
      tail: 0xffb020, tailGlow: 0xffb020, accent: 0xff8a3d, gun: true, cage: true, stats: { speed: 3, grip: 3, boost: 5 } },
    { name: 'F1 BLACK', body: 'f1', paint: 0x121319, rough: 0.28, metal: 0.7,
      rim: 0x2b2e38, rimDark: true, caliper: 0xc4141e, tireRing: null, wingDark: true, accent: 0xff2b5c,
      stats: { speed: 5, grip: 4, boost: 4 } }
  ];

  function buildCarFromCfg(cfg, isPlayer) {
    if (cfg.body === 'f1') return buildF1(cfg, isPlayer);
    return buildCoupe(cfg, isPlayer);
  }

  var selectedCar = 0;
  try { selectedCar = parseInt(localStorage.getItem('cd3d_car') || '0', 10) || 0; } catch (e) {}
  if (selectedCar < 0 || selectedCar >= CAR_LIST.length) selectedCar = 0;

  var playerCar = null;
  function applySelectedCar() {
    if (playerCar) scene.remove(playerCar);
    playerCar = buildCarFromCfg(CAR_LIST[selectedCar], true);
    playerCar.position.set(0, 0, 0);
    scene.add(playerCar);
  }
  applySelectedCar();

  function spinWheels(car, dz, steer) {
    var ws = car && car.userData.wheels;
    if (!ws) return;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      w.spin.rotation.x -= dz / w.r;
      if (w.pivot.userData.front) w.pivot.rotation.y = steer;
    }
  }

  /* =====================================================================
     TRAFFIC (pool of 6 realistic coupes)
     ===================================================================== */
  var TRAFFIC_CFGS = [
    { body: 'coupe', profile: 'super', paint: 0xdfe3ea, rim: 0x8b8f98, spokes: 5, wing: 'none', rough: 0.3, metal: 0.8 },
    { body: 'coupe', profile: 'wedge', paint: 0x23252e, rim: 0x6e727c, spokes: 10, wing: 'lip', wingPaint: 0x111318, rough: 0.3, metal: 0.8 },
    { body: 'coupe', profile: 'super', paint: 0xb02030, rim: 0xc9ccd4, spokes: 5, wing: 'lip', wingPaint: 0x14151c, rough: 0.3, metal: 0.8 },
    { body: 'coupe', profile: 'wedge', paint: 0x1f6f8f, rim: 0x8b8f98, spokes: 5, wing: 'none', rough: 0.3, metal: 0.8 },
    { body: 'coupe', profile: 'super', paint: 0xd9a520, rim: 0x1c1e26, rimDark: true, spokes: 7, wing: 'lip', wingPaint: 0x14151c, rough: 0.3, metal: 0.8 },
    { body: 'coupe', profile: 'wedge', paint: 0x445a9c, rim: 0x8b8f98, spokes: 5, wing: 'lip', wingPaint: 0x14151c, rough: 0.3, metal: 0.8 }
  ];
  var traffic = [];
  (function makeTraffic() {
    for (var i = 0; i < 6; i++) {
      var mesh = buildCarFromCfg(TRAFFIC_CFGS[i], false);
      mesh.rotation.y = 0; // same driving direction: we see their tail lights
      scene.add(mesh);
      traffic.push({ mesh: mesh, lane: 0, speed: 22, active: false });
    }
  })();


  function respawnTraffic(t, zPos) {
    var lane, tries = 0;
    do {
      lane = Math.floor(Math.random() * 4);
      tries++;
    } while (tries < 8 && traffic.some(function (o) {
      return o !== t && o.active && o.lane === lane && Math.abs(o.mesh.position.z - zPos) < 26;
    }));
    t.lane = lane;
    t.mesh.position.set(LANES[lane], 0, (zPos !== undefined) ? zPos : rnd(-275, -235));
    t.speed = rnd(15, 27);
    t.active = true;
    t.mesh.visible = true;
  }
  function clearTraffic() {
    traffic.forEach(function (t) { t.active = false; t.mesh.visible = false; });
  }

  /* =====================================================================
     COINS (pool of 64)
     ===================================================================== */
  var coins = [];
  var coinTimer = 0;
  var coinGeo = new THREE.TorusGeometry(0.42, 0.13, 10, 20);
  var coinMat = new THREE.MeshStandardMaterial({
    color: 0xffd23f, metalness: 0.9, roughness: 0.22, emissive: 0xff9d1a, emissiveIntensity: 0.85
  });
  (function makeCoins() {
    for (var i = 0; i < 64; i++) {
      var m = new THREE.Mesh(coinGeo, coinMat);
      m.visible = false;
      scene.add(m);
      coins.push({ mesh: m, active: false });
    }
  })();

  function spawnCoinRow() {
    var count = 4 + Math.floor(Math.random() * 3);
    var lane = Math.floor(Math.random() * 4);
    var z = -252;
    for (var i = 0; i < count; i++) {
      var c = null;
      for (var k = 0; k < coins.length; k++) { if (!coins[k].active) { c = coins[k]; break; } }
      if (!c) break;
      if (i > 0 && Math.random() < 0.32) lane = clamp(lane + (Math.random() < 0.5 ? -1 : 1), 0, 3);
      c.active = true;
      c.mesh.visible = true;
      c.mesh.position.set(LANES[lane], 1.05, z - i * 3.4);
    }
  }
  function clearCoins() {
    coins.forEach(function (c) { c.active = false; c.mesh.visible = false; });
  }

  /* =====================================================================
     GAME STATE
     ===================================================================== */
  var state = 'menu'; // menu | playing | paused | over
  var menuT = 0;
  var best = 0;
  try { best = parseInt(localStorage.getItem('cd3d_best') || '0', 10) || 0; } catch (e) {}
  var newBestThisRun = false;

  var player = {
    x: 0, vx: 0, speed: BASE_SPEED, targetSpeed: BASE_SPEED,
    boost: 60, boosting: false, coins: 0, lives: 3,
    dist: 0, invuln: 0, flame: 0
  };

  var input = { left: false, right: false, boostKey: false, boostBtn: false };
  var touchSteer = { L: {}, R: {} };
  var shake = 0;
  var fovCur = 72;
  var hintTimer = null;

  function steerDir() {
    var l = input.left || Object.keys(touchSteer.L).length > 0;
    var r = input.right || Object.keys(touchSteer.R).length > 0;
    return (r ? 1 : 0) - (l ? 1 : 0);
  }
  function wantBoost() { return input.boostKey || input.boostBtn; }

  var camPos = new THREE.Vector3(0, 3.2, 8.6);
  var camLook = new THREE.Vector3(0, 1.15, -9);

  /* ------------------------------------------------ HUD helpers */
  var hudCache = { speed: -1, dist: -1, score: -1, coins: -1 };
  var lifeEls = document.querySelectorAll('#lives .life');

  function updateLivesHud() {
    for (var i = 0; i < lifeEls.length; i++) {
      if (i < player.lives) lifeEls[i].classList.remove('off');
      else lifeEls[i].classList.add('off');
    }
  }
  function updateHud() {
    var kmh = Math.round(player.speed * 3.6);
    if (kmh !== hudCache.speed) {
      hudCache.speed = kmh;
      $('hudSpeed').textContent = kmh;
      $('speedFill').style.width = clamp((player.speed / (BASE_SPEED * BOOST_MULT)) * 100, 2, 100).toFixed(1) + '%';
    }
    var d = Math.floor(player.dist);
    if (d !== hudCache.dist) {
      hudCache.dist = d;
      $('hudDist').textContent = d + ' M';
      var sc = scoreNow();
      if (sc !== hudCache.score) { hudCache.score = sc; $('hudScore').textContent = sc; }
    }
    if (player.coins !== hudCache.coins) {
      hudCache.coins = player.coins;
      $('hudCoins').textContent = player.coins;
    }
    $('boostFill').style.width = player.boost.toFixed(1) + '%';
    $('btnBoost').classList.toggle('ready', player.boost > 15 && !player.boosting);
    $('btnBoost').classList.toggle('on', player.boosting);
  }
  function scoreNow() { return Math.floor(player.dist) + player.coins * 25; }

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

  function showHints() {
    var l = $('hintL'), r = $('hintR');
    l.classList.add('show'); r.classList.add('show');
    if (hintTimer) clearTimeout(hintTimer);
    hintTimer = setTimeout(function () {
      l.classList.remove('show'); r.classList.remove('show');
    }, 3800);
  }

  /* =====================================================================
     WORLD SCROLL
     ===================================================================== */
  var playTime = 0;

  function scrollWorld(dz) {
    groundTex.offset.y = (groundTex.offset.y + dz / 20) % 1;
    dashGroup.position.z = (dashGroup.position.z + dz) % 8;
    cityGroup.position.z = (cityGroup.position.z + dz) % CITY_L;
    for (var i = 0; i < arches.length; i++) {
      var a = arches[i];
      a.position.z += dz;
      if (a.position.z > 16) a.position.z -= 46 * arches.length;
    }
  }

  function scrollTraffic(speed, dt, collide) {
    var dz = speed * dt;
    for (var i = 0; i < traffic.length; i++) {
      var t = traffic[i];
      if (!t.active) continue;
      t.mesh.position.z += (speed - t.speed) * dt;
      // keep in lane with a tiny sway
      t.mesh.position.x = LANES[t.lane] + Math.sin(playTime * 1.3 + i * 2.1) * 0.12;
      if (t.mesh.position.z > 18) {
        respawnTraffic(t);
        continue;
      }
      if (collide && player.invuln <= 0) {
        var dx = Math.abs(t.mesh.position.x - player.x);
        var dzp = Math.abs(t.mesh.position.z - 0);
        if (dx < 1.85 && dzp < 3.9) crash(t);
      }
    }
  }

  function scrollCoins(dz, dt, collect) {
    for (var i = 0; i < coins.length; i++) {
      var c = coins[i];
      if (!c.active) continue;
      c.mesh.rotation.y += dt * 3.4;
      c.mesh.position.z += dz;
      c.mesh.position.y = 1.05 + Math.sin(playTime * 2.4 + i) * 0.08;
      if (c.mesh.position.z > 12) {
        c.active = false; c.mesh.visible = false;
        continue;
      }
      if (collect && Math.abs(c.mesh.position.z) < 1.9 && Math.abs(c.mesh.position.x - player.x) < 1.45) {
        c.active = false; c.mesh.visible = false;
        player.coins++;
        player.boost = Math.min(100, player.boost + 5);
        Sound.play('coin', 55);
      }
    }
    coinTimer -= dt;
    if (coinTimer <= 0) {
      spawnCoinRow();
      coinTimer = rnd(1.0, 2.0);
    }
  }

  /* =====================================================================
     GAME FLOW
     ===================================================================== */
  function resetRun() {
    player.x = 0; player.vx = 0;
    player.speed = BASE_SPEED * 0.6; player.targetSpeed = BASE_SPEED;
    player.boost = 55; player.boosting = false;
    player.coins = 0; player.lives = 3;
    player.dist = 0; player.invuln = 0; player.flame = 0;
    newBestThisRun = false;
    hudCache = { speed: -1, dist: -1, score: -1, coins: -1 };
    clearTraffic();
    clearCoins();
    var zs = [-95, -150, -200, -245, -285, -110];
    for (var i = 0; i < traffic.length; i++) respawnTraffic(traffic[i], zs[i] + rnd(-12, 12));
    coinTimer = 0.6;
    updateLivesHud();
    updateHud();
    playerCar.visible = true;
    playerCar.rotation.set(0, 0, 0);
    hideAllScreens();
  }

  function hideAllScreens() {
    hide($('menu')); hide($('garage')); hide($('howto')); hide($('pause')); hide($('over'));
  }

  function startGame() {
    resetRun();
    state = 'playing';
    show($('hud'));
    Sound.startBgm('game');
    Sound.engineStart();
    adEvent('hide_banner');
    showHints();
  }

  function enterMenu() {
    state = 'menu';
    menuT = 0;
    hideAllScreens();
    hide($('hud'));
    show($('menu'));
    $('menuBest').textContent = best;
    updateGarageUI();
    clearTraffic();
    clearCoins();
    for (var i = 0; i < 4; i++) respawnTraffic(traffic[i], -70 - i * 62 + rnd(-8, 8));
    coinTimer = 1.0;
    player.x = 0; player.vx = 0; player.speed = 20; player.boosting = false;
    player.invuln = 0; playerCar.visible = true;
    playerCar.rotation.set(0, 0, 0);
    boostFx(false);
    flamesVisible(false);
    Sound.stopBgm(); Sound.engineStop();
    Sound.startBgm('menu');
    adEvent('show_banner');
  }

  /* =====================================================================
     GARAGE (car select)
     ===================================================================== */
  function updateGarageUI() {
    var c = CAR_LIST[selectedCar];
    $('garName').textContent = c.name;
    $('garSpeed').style.width = (c.stats.speed * 20) + '%';
    $('garGrip').style.width = (c.stats.grip * 20) + '%';
    $('garBoost').style.width = (c.stats.boost * 20) + '%';
    $('garSpeedV').textContent = c.stats.speed;
    $('garGripV').textContent = c.stats.grip;
    $('garBoostV').textContent = c.stats.boost;
    $('menuCar').textContent = c.name;
  }
  function selectCar(idx) {
    selectedCar = ((idx % CAR_LIST.length) + CAR_LIST.length) % CAR_LIST.length;
    try { localStorage.setItem('cd3d_car', String(selectedCar)); } catch (e) {}
    applySelectedCar();
    playerCar.rotation.set(0, 0, 0);
    updateGarageUI();
  }
  function enterGarage() {
    state = 'garage';
    menuT = 0;
    hideAllScreens();
    hide($('hud'));
    show($('garage'));
    clearTraffic();
    clearCoins();
    player.x = 0; player.vx = 0; player.speed = 16; player.boosting = false;
    player.invuln = 0;
    playerCar.visible = true;
    playerCar.position.set(0, 0, 0);
    playerCar.rotation.set(0, 0, 0);
    boostFx(false);
    flamesVisible(false);
    updateGarageUI();
    Sound.stopBgm(); Sound.engineStop(); Sound.startBgm('menu');
    adEvent('show_banner');
  }
  function updateGarage(dt) {
    menuT += dt;
    playTime += dt;
    scrollWorld(16 * dt);
    playerCar.position.set(0, 0, 0);
    playerCar.rotation.set(0, menuT * 0.5 + 0.30, 0);
    spinWheels(playerCar, 0, 0);
    camPos.lerp(new THREE.Vector3(4.05, 1.7, -5.75), Math.min(1, dt * 2.2));
    camLook.lerp(new THREE.Vector3(0, 0.68, 0), Math.min(1, dt * 2.6));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    setFov(46, dt, 2.0);
  }

  function setPause(on) {
    if (on && state === 'playing') {
      state = 'paused';
      Sound.stopBgm(); Sound.engineStop();
      boostFx(false); flamesVisible(false);
      releaseInputs();
      show($('pause'));
    } else if (!on && state === 'paused') {
      state = 'playing';
      hide($('pause'));
      Sound.startBgm('game'); Sound.engineStart();
      last = nowMs();
    }
  }

  function gameOver() {
    state = 'over';
    Sound.stopBgm(); Sound.engineStop();
    boostFx(false); flamesVisible(false);
    releaseInputs();
    var score = scoreNow();
    var dist = Math.floor(player.dist);
    if (score > best) {
      best = score; newBestThisRun = true;
      try { localStorage.setItem('cd3d_best', String(best)); } catch (e) {}
    }
    $('ovScore').textContent = score;
    $('ovDist').textContent = dist + ' M';
    $('ovCoins').textContent = player.coins;
    $('ovBest').textContent = best;
    if (newBestThisRun) show($('newBest')); else hide($('newBest'));
    show($('over'));
    Sound.startBgm('lose');
    adEvent('show_banner');
  }

  function crash(t) {
    if (player.invuln > 0 || state !== 'playing') return;
    player.lives--;
    player.invuln = 1.7;
    player.speed *= 0.55;
    shake = 1.1;
    Sound.play('crash');
    flashCrash();
    updateLivesHud();
    if (t) {
      t.mesh.position.z -= 2.5;
      t.mesh.position.x += (t.mesh.position.x < player.x ? -0.7 : 0.7);
    }
    player.vx = (player.x > 0 ? -1 : 1) * 6;
    if (player.lives <= 0) gameOver();
  }

  function releaseInputs() {
    input.left = false; input.right = false; input.boostKey = false; input.boostBtn = false;
    touchSteer.L = {}; touchSteer.R = {};
  }

  function boostFx(on) { $('boostfx').classList.toggle('on', !!on); }
  function flamesVisible(on) {
    var f = playerCar.userData.flames;
    if (!f) return;
    f[0].visible = !!on;
    f[1].visible = !!on;
  }

  /* =====================================================================
     UPDATE: MENU (attract mode)
     ===================================================================== */
  function updateMenu(dt) {
    menuT += dt;
    playTime += dt;
    var sp = 20;
    scrollWorld(sp * dt);
    scrollTraffic(sp, dt, false);
    scrollCoins(sp * dt, dt, false);

    player.x = Math.sin(menuT * 0.45) * 2.5 + Math.sin(menuT * 0.21) * 0.8;
    player.vx = Math.cos(menuT * 0.45) * 2.5 * 0.45;
    playerCar.position.set(player.x, 0, 0);
    playerCar.rotation.set(0, -player.vx * 0.03, -player.vx * 0.05);
    spinWheels(playerCar, sp * dt, Math.sin(menuT * 0.45) * 0.12);

    // slow orbit camera to show the car from all sides
    var a = 0.75 + Math.sin(menuT * 0.20) * 1.25;
    var tx = player.x * 0.3 + Math.sin(a) * 7.8;
    var ty = 2.5 + Math.sin(menuT * 0.31) * 0.5;
    var tz = Math.cos(a) * 7.8;
    camPos.lerp(new THREE.Vector3(tx, ty, tz), Math.min(1, dt * 2.0));
    camLook.lerp(new THREE.Vector3(player.x, 1.0, -0.3), Math.min(1, dt * 2.4));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    setFov(70, dt, 2.0);
  }

  /* =====================================================================
     UPDATE: PLAY
     ===================================================================== */
  function setFov(target, dt, stiff) {
    fovCur = lerp(fovCur, target, Math.min(1, dt * (stiff || 4)));
    if (Math.abs(camera.fov - fovCur) > 0.02) {
      camera.fov = fovCur;
      camera.updateProjectionMatrix();
    }
  }

  function updatePlay(dt) {
    playTime += dt;

    // ---- steering ----
    var dir = steerDir();
    var cstats = CAR_LIST[selectedCar].stats;
    player.vx = lerp(player.vx, dir * (10.4 + cstats.grip * 0.72), Math.min(1, dt * 9));
    player.x += player.vx * dt;
    if (player.x > X_LIMIT) { player.x = X_LIMIT; if (player.vx > 0) player.vx = 0; }
    if (player.x < -X_LIMIT) { player.x = -X_LIMIT; if (player.vx < 0) player.vx = 0; }

    // ---- boost ----
    var want = wantBoost() && player.boost > 0.5;
    if (want && !player.boosting) Sound.play('boost');
    player.boosting = want;
    if (player.boosting) player.boost = Math.max(0, player.boost - (30 - cstats.boost * 1.5) * dt);
    boostFx(player.boosting);

    // ---- speed ----
    var base = (BASE_SPEED + Math.min(13, player.dist * 0.011)) * (0.90 + cstats.speed * 0.04);
    player.targetSpeed = player.boosting ? base * (1.5 + (cstats.boost - 1) * 0.075) : base;
    player.speed += (player.targetSpeed - player.speed) * Math.min(1, dt * (player.boosting ? 2.6 : 1.7));
    player.dist += player.speed * dt;

    // ---- world ----
    scrollWorld(player.speed * dt);
    scrollTraffic(player.speed, dt, true);
    scrollCoins(player.speed * dt, dt, true);

    // ---- invulnerability blink ----
    if (player.invuln > 0) {
      player.invuln -= dt;
      playerCar.visible = Math.floor(player.invuln * 12) % 2 === 0;
      if (player.invuln <= 0) playerCar.visible = true;
    }

    // ---- player car pose ----
    var bob = Math.sin(playTime * 9) * 0.012;
    playerCar.position.set(player.x, bob + (player.boosting ? 0.03 : 0), 0);
    playerCar.rotation.z = lerp(playerCar.rotation.z, -player.vx * 0.028, Math.min(1, dt * 10));
    playerCar.rotation.y = lerp(playerCar.rotation.y, -player.vx * 0.014, Math.min(1, dt * 10));
    playerCar.rotation.x = lerp(playerCar.rotation.x, player.boosting ? -0.045 : 0, Math.min(1, dt * 6));
    spinWheels(playerCar, player.speed * dt, clamp(-player.vx * 0.026, -0.42, 0.42));

    // exhaust flames flicker
    var fl = playerCar.userData.flames;
    if (fl) {
      flamesVisible(player.boosting);
      if (player.boosting) {
        var s = 0.75 + Math.random() * 0.6;
        fl[0].scale.set(1, s, 1);
        fl[1].scale.set(1, 0.7 + Math.random() * 0.7, 1);
      }
    }

    // ---- camera chase ----
    var sx = 0, sy = 0;
    if (shake > 0.001) {
      sx = (Math.random() - 0.5) * shake * 0.7;
      sy = (Math.random() - 0.5) * shake * 0.5;
      shake = Math.max(0, shake - dt * 2.6);
    }
    camPos.lerp(new THREE.Vector3(player.x * 0.42, 3.3, 8.6), Math.min(1, dt * 5));
    camLook.lerp(new THREE.Vector3(player.x * 0.34, 1.15, -9), Math.min(1, dt * 6));
    camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z);
    camera.lookAt(camLook.x + sx * 0.5, camLook.y, camLook.z);

    // ---- speed feel ----
    var speedRatio = clamp((player.speed - BASE_SPEED) / (BASE_SPEED * (BOOST_MULT - 1)), -1, 1);
    setFov(73 + Math.max(0, speedRatio) * 14, dt, 3.2);
    Sound.engineRev(clamp((player.speed - 18) / 42, 0, 1));

    updateHud();
  }

  /* =====================================================================
     MAIN LOOP
     ===================================================================== */
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  var last = nowMs();
  var firstFrame = true;
  // ?tick=1 drives frames with timers instead of requestAnimationFrame (used only for automated tests)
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
    else if (state === 'menu') updateMenu(dt);
    else if (state === 'garage') updateGarage(dt);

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
    // keyboard
    window.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
        if (state === 'garage') selectCar(selectedCar - 1);
        else input.left = true;
        e.preventDefault();
      }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') {
        if (state === 'garage') selectCar(selectedCar + 1);
        else input.right = true;
        e.preventDefault();
      }
      else if (k === ' ' || k === 'Shift' || k === 'ArrowUp' || k === 'w' || k === 'W') {
        if (state === 'playing') { input.boostKey = true; e.preventDefault(); }
      }
      else if (k === 'p' || k === 'P') {
        if (state === 'playing') setPause(true);
        else if (state === 'paused') setPause(false);
      }
      else if (k === 'Escape') {
        if (state === 'playing') setPause(true);
        else if (state === 'paused') setPause(false);
        else if (state === 'garage') enterMenu();
        else if (state === 'menu' && !$('howto').classList.contains('hidden')) hide($('howto'));
      }
      else if (k === 'Enter') {
        if (state === 'garage') $('garRace').click();
        else if (state === 'menu' && !$('howto').classList.contains('hidden')) hide($('howto'));
        else if (state === 'menu') $('btnPlay').click();
        else if (state === 'over') $('btnRetry').click();
      }
    });
    window.addEventListener('keyup', function (e) {
      var k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') input.left = false;
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') input.right = false;
      else if (k === ' ' || k === 'Shift' || k === 'ArrowUp' || k === 'w' || k === 'W') input.boostKey = false;
    });

    // touch steering: hold left half or right half of the screen
    function isNoSteer(target) {
      return !!(target && target.closest && target.closest('.noSteer, button, .screen'));
    }
    function touchSide(clientX) {
      return clientX < window.innerWidth * 0.5 ? 'L' : 'R';
    }
    function onTouchStart(e) {
      if (state !== 'playing') return;
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (isNoSteer(t.target)) continue;
        if (e.cancelable) e.preventDefault();
        touchSteer[touchSide(t.clientX)][t.identifier] = true;
      }
    }
    function onTouchMove(e) {
      if (state !== 'playing') return;
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (isNoSteer(t.target)) continue;
        if (e.cancelable) e.preventDefault();
        var side = touchSide(t.clientX);
        touchSteer.L[t.identifier] = false; delete touchSteer.L[t.identifier];
        touchSteer.R[t.identifier] = false; delete touchSteer.R[t.identifier];
        touchSteer[side][t.identifier] = true;
      }
    }
    function onTouchEnd(e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        delete touchSteer.L[t.identifier];
        delete touchSteer.R[t.identifier];
      }
    }
    window.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: false });
    window.addEventListener('touchcancel', onTouchEnd, { passive: false });

    // mouse steering (desktop testing)
    var mouseDown = false;
    window.addEventListener('mousedown', function (e) {
      if (state !== 'playing' || e.button !== 0 || isNoSteer(e.target)) return;
      mouseDown = true;
      touchSteer[touchSide(e.clientX)]['m'] = true;
    });
    window.addEventListener('mousemove', function (e) {
      if (!mouseDown || state !== 'playing') return;
      delete touchSteer.L['m']; delete touchSteer.R['m'];
      touchSteer[touchSide(e.clientX)]['m'] = true;
    });
    window.addEventListener('mouseup', function () {
      mouseDown = false;
      delete touchSteer.L['m']; delete touchSteer.R['m'];
    });

    // boost button (hold)
    var bb = $('btnBoost');
    function boostDown(e) { if (e) { e.preventDefault(); e.stopPropagation(); } input.boostBtn = true; }
    function boostUp(e) { if (e) { e.stopPropagation(); } input.boostBtn = false; }
    bb.addEventListener('touchstart', boostDown, { passive: false });
    bb.addEventListener('touchend', boostUp);
    bb.addEventListener('touchcancel', boostUp);
    bb.addEventListener('mousedown', boostDown);
    bb.addEventListener('mouseup', boostUp);
    bb.addEventListener('mouseleave', boostUp);

    // HUD pause button
    $('btnPause').addEventListener('click', function (e) {
      e.stopPropagation();
      Sound.play('click');
      setPause(true);
    });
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
    click('garPrev', function () { selectCar(selectedCar - 1); });
    click('garNext', function () { selectCar(selectedCar + 1); });
    click('garRace', function () { adInter(); startGame(); });
    click('garBack', function () { enterMenu(); });
    click('btnHowto', function () { show($('howto')); });
    click('btnHowClose', function () { hide($('howto')); });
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
    click('btnResume', function () { setPause(false); });
    click('btnRestartP', function () { adInter(); startGame(); });
    click('btnMenuP', function () { enterMenu(); });
    click('btnRetry', function () { adInter(); startGame(); });
    click('btnMenuO', function () { enterMenu(); });

    $('btnSound').textContent = 'SOUND: ' + (Sound.isOn() ? 'ON' : 'OFF');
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

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      releaseInputs();
      if (state === 'playing') setPause(true);
      Sound.stopBgm(); Sound.engineStop();
    } else {
      last = nowMs();
      if (state === 'menu' && Sound.isOn()) Sound.startBgm('menu');
    }
  });

  // auto pause when app goes to background
  window.addEventListener('blur', function () {
    if (state === 'playing') setPause(true);
  });

  /* =====================================================================
     BOOT
     ===================================================================== */
  bindInput();
  bindUI();
  enterMenu();
  scheduleNext();
})();
