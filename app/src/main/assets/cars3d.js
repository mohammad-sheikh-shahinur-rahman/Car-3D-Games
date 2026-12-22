/* =====================================================================
   CAR DRIVER 3D - vehicle models (8 cars + 8 bikes)
   Shared model builders. Needs global THREE (r147).
   Exposes global CarFactory: { glowTex, CAR_LIST, BIKE_LIST, build(cfg,isPlayer), spinWheels }
   ===================================================================== */
var CarFactory = (function () {
  'use strict';

  function glowTex() {
    if (glowTex._c) return glowTex._c;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.28, 'rgba(255,255,255,0.62)');
    grd.addColorStop(0.62, 'rgba(255,255,255,0.18)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    glowTex._c = new THREE.CanvasTexture(c);
    return glowTex._c;
  }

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
    var sh = new THREE.Mesh(cfg.narrow ? new THREE.PlaneGeometry(1.7, 3.6) : new THREE.PlaneGeometry(3.2, 6.2), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(0, 0.022, 0); g.add(sh);
    if (isPlayer) {
      var accent = cfg.accent != null ? cfg.accent : 0x00e5ff;
      var ug = new THREE.Mesh(cfg.narrow ? new THREE.PlaneGeometry(1.7, 3.4) : new THREE.PlaneGeometry(3.1, 5.8), new THREE.MeshBasicMaterial({ map: glowTex(), color: accent, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false }));
      ug.rotation.x = -Math.PI / 2; ug.position.set(0, 0.042, 0); g.add(ug);
      var sl1 = new THREE.SpotLight(0xcff4ff, 1.7, 75, 0.44, 0.55, 1.1);
      sl1.position.set(cfg.narrow ? -0.28 : -0.55, 0.85, -1.9); sl1.target.position.set(cfg.narrow ? -0.6 : -1.0, 0.1, -24); g.add(sl1); g.add(sl1.target);
      var sl2 = new THREE.SpotLight(0xcff4ff, 1.7, 75, 0.44, 0.55, 1.1);
      sl2.position.set(cfg.narrow ? 0.28 : 0.55, 0.85, -1.9); sl2.target.position.set(cfg.narrow ? 0.6 : 1.0, 0.1, -24); g.add(sl2); g.add(sl2.target);
      var under = new THREE.PointLight(accent, 1.0, 9, 2); under.position.set(0, 0.5, 0.3); g.add(under);
      var flameMat = new THREE.MeshBasicMaterial({ color: 0x7df3ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      var coneGeo = new THREE.ConeGeometry(0.13, 1.0, 8);
      var fz = rearZ + 0.45;
      var f1 = new THREE.Mesh(coneGeo, flameMat); f1.rotation.x = Math.PI / 2; f1.position.set(cfg.narrow ? -0.20 : -0.40, 0.42, fz); f1.visible = false; g.add(f1);
      var f2 = new THREE.Mesh(coneGeo, flameMat); f2.rotation.x = Math.PI / 2; f2.position.set(cfg.narrow ? 0.20 : 0.40, 0.42, fz); f2.visible = false; g.add(f2);
      g.userData.flames = [f1, f2];
    }
    g.userData.wheels = wheels;
  }



  /* =====================================================================
     MOTORCYCLE BUILDER (procedural 3D bikes)
     ===================================================================== */
  function arcGeo(radius, tube, arcLen, start) {
    var geo = new THREE.TorusGeometry(radius, tube, 6, 14, arcLen);
    geo.rotateZ(start);
    geo.rotateY(Math.PI / 2);
    return geo;
  }

  function buildBike(cfgIn, isPlayer) {
    var cfg = Object.assign({}, cfgIn, { narrow: true });
    var g = new THREE.Group();
    var style = cfg.style || 'cruiser';
    var paint = paintMat(cfg.paint, cfg.rough != null ? cfg.rough : 0.25, cfg.metal != null ? cfg.metal : 0.78, cfg.env);
    var paint2 = cfg.paint2 != null ? paintMat(cfg.paint2, 0.25, 0.72) : paint;
    var chrome = plainMat(cfg.chrome != null ? cfg.chrome : 0xc8ccd4, 0.14, 1.0);
    var dark = plainMat(0x0c0b12, 0.5, 0.55);
    var engineM = plainMat(0x747984, 0.32, 0.95);
    var leather = plainMat(cfg.seat != null ? cfg.seat : 0x14110f, 0.85, 0.05);
    var isElectric = (style === 'electric' || style === 'mini');
    var isGhost = style === 'ghost';
    var isSport = (style === 'sport');
    var isChopper = (style === 'chopper' || style === 'ghost');
    var isMini = style === 'mini';

    var rF = cfg.tireF || (isMini ? 0.28 : 0.35);
    var rR = cfg.tireR || (isMini ? 0.28 : isChopper ? 0.36 : 0.36);
    var wF = cfg.widF || (isMini ? 0.22 : 0.15);
    var wR = cfg.widR || (isMini ? 0.24 : isChopper ? 0.26 : 0.19);
    var zF = cfg.zF != null ? cfg.zF : (isChopper ? -1.05 : -0.80);
    var zR = 0.80;

    var wheels = [];
    var wo = { rim: cfg.rim != null ? cfg.rim : 0x9aa0ad, rimDark: !!cfg.rimDark, cover: !!cfg.cover, spokes: cfg.spokes || 5, caliper: cfg.caliper };
    function addWheel(z, r, width, front) {
      var w = makeWheel(r, width, wo);
      w.pivot.position.set(0, r, z);
      w.pivot.userData.front = !!front;
      g.add(w.pivot); wheels.push(w);
    }
    addWheel(zF, rF, wF, true);
    addWheel(zR, rR, wR, false);

    // engine / motor block
    if (!isMini) {
      addPart(g, new THREE.BoxGeometry(0.36, 0.30, 0.44), engineM, 0, 0.46, 0.02);
      addPart(g, new THREE.BoxGeometry(0.30, 0.10, 0.34), plainMat(0x35373f, 0.45, 0.8), 0, 0.62, 0.0);
      addPart(g, new THREE.CylinderGeometry(0.16, 0.16, 0.42, 16), plainMat(0x8a8f9a, 0.3, 0.95), 0, 0.48, 0.26, 0, 0, Math.PI / 2);
      if (style === 'cruiser' || isChopper) {
        addPart(g, new THREE.BoxGeometry(0.20, 0.16, 0.26), chrome, -0.20, 0.52, 0.02, 0, 0, 0.35);
        addPart(g, new THREE.BoxGeometry(0.20, 0.16, 0.26), chrome, 0.20, 0.52, 0.02, 0, 0, -0.35);
      }
    } else {
      addPart(g, new THREE.BoxGeometry(0.20, 0.22, 0.34), plainMat(0x24262e, 0.6, 0.4), 0, 0.42, 0.05);
    }

    // exhaust pipes
    if (!isElectric && !isGhost) {
      if (isSport) {
        var pipeM = plainMat(0x2a2c33, 0.35, 0.85);
        addPart(g, new THREE.CylinderGeometry(0.055, 0.065, 0.42, 12), pipeM, 0.16, 0.52, 0.62, Math.PI / 2 + 0.22, 0, -0.12);
      } else {
        [-1, 1].forEach(function (s) {
          addBar(g, [s * 0.14, 0.38, 0.10], [s * 0.20, 0.28, 0.55], 0.045, chrome);
          addBar(g, [s * 0.20, 0.28, 0.55], [s * 0.22, 0.31, 1.02], 0.05, chrome);
        });
      }
    }
    if (isGhost) {
      [-1, 1].forEach(function (s) {
        addBar(g, [s * 0.12, 0.36, 0.10], [s * 0.24, 0.26, 0.62], 0.05, chrome);
        addBar(g, [s * 0.24, 0.26, 0.62], [s * 0.28, 0.30, 1.05], 0.06, chrome);
      });
    }

    // tank / main body
    if (!isMini) {
      addPart(g, new THREE.BoxGeometry(0.24, 0.10, 0.90), dark, 0, 0.66, 0.10);
      var tankP = {
        w:  [[-0.30, 0.10], [-0.16, 0.20], [0.10, 0.24], [0.36, 0.22], [0.52, 0.12]],
        yb: [[-0.30, 0.66], [0.10, 0.62], [0.52, 0.68]],
        yt: [[-0.30, 0.74], [-0.16, 0.90], [0.10, 0.96], [0.36, 0.92], [0.52, 0.82]],
        nExp: 2.4
      };
      g.add(makeLoft(tankP, paint, 12, 14));
      if (isSport) {
        // fairing nose + windscreen + side panels
        addPart(g, new THREE.BoxGeometry(0.46, 0.34, 0.52), paint, 0, 0.76, -0.44, 0.18, 0, 0);
        addPart(g, new THREE.BoxGeometry(0.36, 0.26, 0.34), paint2, 0, 0.66, -0.36, 0.24, 0, 0);
        addPart(g, new THREE.BoxGeometry(0.42, 0.05, 0.46), dark, 0, 0.56, -0.42, 0.20, 0, 0);
        addPart(g, new THREE.BoxGeometry(0.34, 0.30, 0.035), GLASS_MAT, 0, 0.99, -0.62, -0.50, 0, 0);
        addPart(g, new THREE.BoxGeometry(0.05, 0.16, 0.22), paint2, 0.24, 0.72, -0.30, 0, 0, 0.1);
        addPart(g, new THREE.BoxGeometry(0.05, 0.16, 0.22), paint2, -0.24, 0.72, -0.30, 0, 0, -0.1);
        // raised tail
        addPart(g, new THREE.BoxGeometry(0.26, 0.14, 0.52), paint, 0, 0.92, 0.72, -0.16, 0, 0);
        addPart(g, new THREE.BoxGeometry(0.14, 0.10, 0.30), paint2, 0, 0.99, 0.86, -0.12, 0, 0);
      }
    }

    // seat
    if (isMini || style === 'electric') {
      addPart(g, new THREE.BoxGeometry(0.26, 0.09, 0.62), leather, 0, 0.80, 0.28);
    } else if (isSport) {
      addPart(g, new THREE.BoxGeometry(0.24, 0.09, 0.44), leather, 0, 0.86, 0.38);
    } else if (isChopper) {
      addPart(g, new THREE.BoxGeometry(0.30, 0.11, 0.46), leather, 0, 0.76, 0.46, -0.08, 0, 0);
      addBar(g, [0.16, 0.80, 0.72], [0.16, 1.12, 0.86], 0.022, chrome);
      addBar(g, [-0.16, 0.80, 0.72], [-0.16, 1.12, 0.86], 0.022, chrome);
      addBar(g, [-0.16, 1.12, 0.86], [0.16, 1.12, 0.86], 0.022, chrome);
    } else {
      addPart(g, new THREE.BoxGeometry(0.26, 0.10, 0.60), leather, 0, 0.84, 0.42, -0.03, 0, 0);
    }

    // forks + handlebar
    var rake = cfg.rake != null ? cfg.rake : (isChopper ? 0.62 : 0.44);
    var topZ = zF + Math.sin(rake) * 0.82, topY = rF + Math.cos(rake) * 0.82;
    var forkM = isSport ? plainMat(cfg.fork != null ? cfg.fork : 0xd8b23a, 0.25, 0.9) : chrome;
    [-1, 1].forEach(function (s) {
      addBar(g, [s * 0.105, rF, zF], [s * 0.105, topY, topZ], 0.035, forkM);
    });
    addBar(g, [-0.14, topY - 0.02, topZ], [0.14, topY - 0.02, topZ], 0.035, dark);
    if (isChopper) {
      [-1, 1].forEach(function (s) {
        addBar(g, [s * 0.10, topY, topZ], [s * 0.22, topY + 0.34, topZ + 0.10], 0.022, chrome);
        addBar(g, [s * 0.22, topY + 0.34, topZ + 0.10], [s * 0.40, topY + 0.36, topZ + 0.16], 0.022, chrome);
        addPart(g, new THREE.CylinderGeometry(0.03, 0.03, 0.12, 8), dark, s * 0.45, topY + 0.36, topZ + 0.18, 0, 0, Math.PI / 2);
      });
    } else {
      addBar(g, [-0.36, topY + 0.10, topZ + 0.06], [0.36, topY + 0.10, topZ + 0.06], 0.022, dark);
      [-1, 1].forEach(function (s) {
        addPart(g, new THREE.CylinderGeometry(0.032, 0.032, 0.13, 8), dark, s * 0.42, topY + 0.10, topZ + 0.06, 0, 0, Math.PI / 2);
        addBar(g, [s * 0.30, topY + 0.10, topZ + 0.06], [s * 0.38, topY + 0.28, topZ + 0.02], 0.012, dark);
        addPart(g, new THREE.BoxGeometry(0.12, 0.08, 0.03), dark, s * 0.40, topY + 0.31, topZ + 0.02);
      });
    }

    // headlight + tail light
    var hlY = isSport ? 0.80 : (topY - 0.20);
    var hlZ = isSport ? -0.76 : (topZ - 0.16);
    addPart(g, new THREE.CylinderGeometry(0.11, 0.12, 0.10, 16), dark, 0, hlY, hlZ, Math.PI / 2, 0, 0);
    addPart(g, new THREE.CylinderGeometry(0.095, 0.095, 0.03, 16), new THREE.MeshBasicMaterial({ color: 0xeafcff }), 0, hlY, hlZ - 0.055, Math.PI / 2, 0, 0);
    glowSprite(g, 0xbff6ff, 0.95, 0, hlY, hlZ - 0.12, 0.75);
    var ty = isSport ? 0.90 : 0.80, tz = isSport ? 1.0 : zR + 0.30;
    addPart(g, new THREE.BoxGeometry(0.14, 0.07, 0.06), new THREE.MeshBasicMaterial({ color: cfg.tail != null ? cfg.tail : 0xff1740 }), 0, ty, tz);
    glowSprite(g, cfg.tailGlow != null ? cfg.tailGlow : 0xff2b6a, 0.65, 0, ty, tz + 0.05, 0.6);

    // swingarm
    addBar(g, [0.13, 0.46, 0.22], [0.13, rR, zR], 0.035, dark);
    addBar(g, [-0.13, 0.46, 0.22], [-0.13, rR, zR], 0.035, dark);

    // mini electric frame
    if (isMini) {
      addBar(g, [0, 0.92, -0.62], [0, 0.62, -0.18], 0.035, dark);
      addBar(g, [0, 0.62, -0.18], [0, 0.66, 0.42], 0.035, dark);
      addBar(g, [0, 0.66, 0.42], [0, 0.82, 0.50], 0.035, dark);
      addPart(g, new THREE.BoxGeometry(0.30, 0.05, 0.34), dark, 0, 0.92, 0.10);
    }
    if (isGhost) {
      addBar(g, [0.14, 0.42, 0.10], [0.16, rR, zR], 0.02, chrome);
      addPart(g, new THREE.CylinderGeometry(0.22, 0.22, 0.05, 18), chrome, 0, 0.60, 0.06, 0, 0, Math.PI / 2);
    }

    // fenders
    var fenderMat = isMini ? dark : paint;
    var arcF = new THREE.Mesh(arcGeo(rF + 0.055, 0.05, Math.PI * 0.62, 0.45), fenderMat);
    arcF.position.set(0, rF, zF); g.add(arcF);
    var arcR = new THREE.Mesh(arcGeo(rR + 0.06, 0.055, Math.PI * 0.7, 0.35), isSport ? paint : fenderMat);
    arcR.position.set(0, rR, zR); g.add(arcR);

    finalizeCar(g, cfg, isPlayer, wheels, zR + 0.42);
    return g;
  }

  /* =====================================================================
     VEHICLE CATALOGS - 8 cars + 8 bikes (stats 1..5)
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

  var BIKE_LIST = [
    { name: 'CRUISER', body: 'bike', style: 'cruiser', paint: 0x6e1f2a, rim: 0xc4c8d0, spokes: 5, caliper: 0x9aa0ad,
      accent: 0x35d7ff, tireF: 0.35, tireR: 0.36, widF: 0.15, widR: 0.19, stats: { speed: 3, grip: 4, boost: 3 } },
    { name: 'CHOPPER', body: 'bike', style: 'chopper', paint: 0x9a1420, seat: 0x2a1c12, rim: 0xc4c8d0, spokes: 8, caliper: 0x9aa0ad,
      accent: 0xff8a3d, tireF: 0.34, tireR: 0.38, widF: 0.12, widR: 0.26, stats: { speed: 4, grip: 2, boost: 3 } },
    { name: 'VOLT', body: 'bike', style: 'electric', paint: 0x2b2f38, rough: 0.45, metal: 0.6, rim: 0xb08a3c, spokes: 6, caliper: 0xb08a3c,
      accent: 0x00e5ff, tireF: 0.36, tireR: 0.36, widF: 0.20, widR: 0.22, stats: { speed: 4, grip: 4, boost: 4 } },
    { name: 'RAPTOR', body: 'bike', style: 'sport', paint: 0xd0141c, paint2: 0x131418, fork: 0xd8b23a, rim: 0x2b2e38, rimDark: true, spokes: 7, caliper: 0xd0141c,
      accent: 0xffd400, tireF: 0.35, tireR: 0.37, widF: 0.14, widR: 0.20, stats: { speed: 5, grip: 5, boost: 4 } },
    { name: 'GP', body: 'bike', style: 'sport', paint: 0xf0f2f5, paint2: 0x1747c8, fork: 0x2b2e38, rim: 0x2b2e38, rimDark: true, spokes: 7, caliper: 0xffd400,
      accent: 0xd0141c, tail: 0xff1740, tireF: 0.35, tireR: 0.37, widF: 0.14, widR: 0.20, stats: { speed: 5, grip: 5, boost: 5 } },
    { name: 'CAFE', body: 'bike', style: 'cafe', paint: 0xd0141c, paint2: 0x131418, rim: 0x2b2e38, rimDark: true, spokes: 6, caliper: 0xd0141c,
      accent: 0xff2b5c, tireF: 0.36, tireR: 0.38, widF: 0.15, widR: 0.22, stats: { speed: 4, grip: 4, boost: 4 } },
    { name: 'MINI', body: 'bike', style: 'mini', paint: 0x1e2128, rough: 0.55, metal: 0.3, rim: 0x2b2e38, rimDark: true, spokes: 5,
      accent: 0x00e5ff, tireF: 0.28, tireR: 0.28, widF: 0.22, widR: 0.24, stats: { speed: 2, grip: 5, boost: 2 } },
    { name: 'GHOST', body: 'bike', style: 'ghost', paint: 0xc9ced8, chrome: 0xe2e6ee, metal: 1.0, rough: 0.08, rim: 0xe2e6ee, cover: true, caliper: null,
      accent: 0xbfe9ff, tireF: 0.36, tireR: 0.40, widF: 0.12, widR: 0.20, stats: { speed: 4, grip: 2, boost: 4 } }
  ];

  function buildCarFromCfg(cfg, isPlayer) {
    if (cfg.body === 'bike') return buildBike(cfg, isPlayer);
    if (cfg.body === 'f1') return buildF1(cfg, isPlayer);
    return buildCoupe(cfg, isPlayer);
  }

  function spinWheels(car, dz, steer) {
    var ws = car && car.userData.wheels;
    if (!ws) return;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      w.spin.rotation.x -= dz / w.r;
      if (w.pivot.userData.front) w.pivot.rotation.y = steer;
    }
  }

  return {
    glowTex: glowTex,
    CAR_LIST: CAR_LIST,
    BIKE_LIST: BIKE_LIST,
    build: buildCarFromCfg,
    spinWheels: spinWheels
  };
})();
