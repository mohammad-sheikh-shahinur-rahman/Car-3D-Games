/* =====================================================================
   people3d.js - 3D pedestrians for Car Driver 3D (man, woman, child, etc.)
   Exposes global PeopleFactory = { TYPES, build(type, seed), animate(g, speed, dt) }
   Each person is built with natural body proportions, a face (eyes, brows,
   nose, mouth, ears), hair, clothes and a walk cycle (legs, arms, body bob).
   Model faces -Z (same forward as the cars).
   ===================================================================== */
(function (global) {
  'use strict';

  var SKIN = [0xf2c9a8, 0xe8b890, 0xd8a074, 0xc08a5e, 0x9e6a44, 0x80512f];
  var HAIR = [0x15100d, 0x221711, 0x3a2415, 0x0d0b0a, 0x5a5a60, 0xb8b8be];
  var SHIRT = [0xe23b3b, 0x2f7de1, 0x2fa85a, 0xf2b632, 0x8a4fd8, 0xf06a9a, 0x18a6a6, 0xe6e6ee, 0xff7a2f, 0x394867];
  var PANTS = [0x23252e, 0x2c3340, 0x3a3f4e, 0x4b3a2a, 0x1c1f2a, 0x3f3552];
  var KURTI = [0xe94f6b, 0x1fa3a3, 0xf08a2c, 0x7a4fd0, 0x2f7de1, 0xd6346f, 0x2fa85a, 0xe8c33a];
  var SAREE = [0xd83b4a, 0x1f8a70, 0xe8892b, 0x7b3fa8, 0x2a6fd6, 0xc2185b, 0x0f8f8f];
  var TYPES = ['man', 'woman', 'child', 'oldman', 'oldwoman', 'teen', 'shopper', 'panjabi'];

  function rng(seed) {
    var s = (seed == null ? 12345 : seed) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function pick(R, arr) { return arr[Math.floor(R() * arr.length) % arr.length]; }
  function m(hex, rough, metal) {
    return new THREE.MeshStandardMaterial({
      color: hex,
      roughness: rough == null ? 0.85 : rough,
      metalness: metal == null ? 0.02 : metal
    });
  }
  function add(parent, geo, mat, x, y, z, rx, ry, rz) {
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x || 0, y || 0, z || 0);
    if (rx) mesh.rotation.x = rx;
    if (ry) mesh.rotation.y = ry;
    if (rz) mesh.rotation.z = rz;
    parent.add(mesh);
    return mesh;
  }

  // small geometry cache (shared between all people to save memory)
  var G = {
    box: new THREE.BoxGeometry(1, 1, 1),
    eyeW: new THREE.SphereGeometry(0.0135, 8, 6),
    eyeB: new THREE.SphereGeometry(0.0078, 8, 6),
    ear: new THREE.SphereGeometry(0.024, 8, 6),
    nose: new THREE.ConeGeometry(0.021, 0.058, 8),
    hand: new THREE.SphereGeometry(0.050, 10, 8),
    head: new THREE.SphereGeometry(0.104, 18, 14),
    hair: new THREE.SphereGeometry(0.110, 16, 12),
    bun: new THREE.SphereGeometry(0.058, 10, 8),
    shoe: new THREE.BoxGeometry(0.115, 0.085, 0.27),
    neck: new THREE.CylinderGeometry(0.048, 0.055, 0.10, 10),
    pelvis: new THREE.SphereGeometry(0.16, 12, 10),
    thigh: new THREE.CapsuleGeometry(0.080, 0.22, 4, 10),
    shin: new THREE.CapsuleGeometry(0.062, 0.25, 4, 10),
    upArm: new THREE.CapsuleGeometry(0.055, 0.18, 4, 10),
    loArm: new THREE.CapsuleGeometry(0.047, 0.19, 4, 10),
    torsoM: new THREE.CapsuleGeometry(0.180, 0.30, 6, 14),
    torsoF: new THREE.CapsuleGeometry(0.165, 0.30, 6, 14),
    hem: new THREE.CylinderGeometry(0.165, 0.235, 0.46, 16),
    skirt: new THREE.CylinderGeometry(0.168, 0.265, 0.86, 18),
    tunic: new THREE.CylinderGeometry(0.175, 0.215, 0.40, 16),
    cap: new THREE.CylinderGeometry(0.090, 0.098, 0.070, 14),
    cane: new THREE.CylinderGeometry(0.013, 0.013, 0.92, 6),
    bag: new THREE.BoxGeometry(0.27, 0.30, 0.11),
    bagStrap: new THREE.TorusGeometry(0.11, 0.012, 6, 12, Math.PI),
    pack: new THREE.BoxGeometry(0.27, 0.34, 0.14),
    hood: new THREE.SphereGeometry(0.13, 12, 10),
    glasses: new THREE.TorusGeometry(0.036, 0.007, 6, 14)
  };

  function build(type, seed) {
    var R = rng(seed);
    var g = new THREE.Group();
    var body = new THREE.Group();
    g.add(body);

    var isF = (type === 'woman' || type === 'oldwoman' || type === 'shopper');
    var isChild = type === 'child';
    var isOldM = type === 'oldman';
    var isOldW = type === 'oldwoman';
    var isTeen = type === 'teen';
    var isPanjabi = type === 'panjabi';

    var height = isChild ? 1.14 : (type === 'woman' || type === 'shopper') ? 1.64 : isOldW ? 1.56 : isTeen ? 1.62 : isOldM ? 1.70 : 1.76;
    var k = height / 1.76;

    var skin = m(pick(R, SKIN), 0.78, 0.0);
    var hairCol = isOldM || isOldW ? (R() < 0.75 ? 0xbcbcc2 : pick(R, HAIR)) : pick(R, HAIR);
    var hairMat = m(hairCol, 0.9, 0.0);
    var topCol, bottomCol, topMat, bottomMat;

    if (isF) {
      topCol = type === 'shopper' ? pick(R, KURTI) : pick(R, KURTI);
      bottomCol = pick(R, [0x23252e, 0x2c3340, 0x4b3a2a, 0x3f3552]);
    } else if (isPanjabi || isOldM) {
      topCol = isOldM ? (R() < 0.6 ? 0xf0f0f2 : pick(R, SHIRT)) : pick(R, SHIRT);
      bottomCol = isOldM ? 0x2c3340 : pick(R, PANTS);
    } else if (isChild) {
      topCol = pick(R, [0xff5a5a, 0x38a8ff, 0xffc63a, 0x4fd37a, 0xff8a3d, 0xc06bff]);
      bottomCol = pick(R, [0x2c3340, 0x3a3f4e, 0x4b3a2a]);
    } else {
      topCol = pick(R, SHIRT);
      bottomCol = pick(R, PANTS);
    }
    topMat = m(topCol, 0.86, 0.0);
    bottomMat = m(bottomCol, 0.88, 0.0);

    var shoeMat = m(pick(R, [0x17181d, 0x2b2320, 0xe8e8ea, 0x3a2a20]), 0.55, 0.05);
    var sareeMat = m(pick(R, SAREE), 0.8, 0.05);
    var borderMat = m(0xf2c94c, 0.5, 0.35);

    // ---------------- legs ----------------
    var shortsChild = isChild && R() < 0.6;
    function makeLeg(sx) {
      var lg = new THREE.Group();
      lg.position.set(sx * 0.095, 0.86, 0);
      body.add(lg);
      add(lg, G.thigh, bottomMat, 0, -0.16, 0);
      add(lg, G.shin, shortsChild ? skin : bottomMat, 0, -0.47, 0.005);
      add(lg, G.shoe, shoeMat, 0, -0.795, -0.045);
      return lg;
    }
    var legL = makeLeg(-1), legR = makeLeg(1);

    // ---------------- torso ----------------
    var torso = new THREE.Group();
    body.add(torso);
    // pelvis / hips
    add(torso, G.pelvis, isOldW ? sareeMat : bottomMat, 0, 0.89, 0).scale.set(1.04, 0.72, 0.76);
    // chest + shoulders
    add(torso, isF ? G.torsoF : G.torsoM, topMat, 0, 1.19, 0).scale.set(isF ? 0.98 : 1.08, 1.0, 0.74);
    [-1, 1].forEach(function (s) {
      add(torso, G.hand, topMat, s * 0.195, 1.41, 0).scale.set(1.7, 1.4, 1.5);
    });

    // clothing details
    if (type === 'woman' || type === 'shopper') {
      // kurti hem over the hips
      add(torso, G.hem, topMat, 0, 0.80, 0).scale.set(1.0, 1.0, 0.76);
      // thin dupatta / scarf across the chest
      var sc = m(pick(R, [0xf2c94c, 0xffffff, 0xff7aa8, 0x7df3ff]), 0.85, 0.0);
      add(torso, G.box, sc, 0.02, 1.21, -0.128, 0, 0, 0.62).scale.set(0.085, 0.64, 0.025);
      add(torso, G.box, sc, 0.03, 1.22, 0.128, 0, 0, -0.55).scale.set(0.085, 0.60, 0.025);
    } else if (isOldW) {
      // saree skirt + pallu drape + gold border
      add(torso, G.skirt, sareeMat, 0, 0.49, 0).scale.set(1.0, 1.0, 0.82);
      add(torso, G.box, borderMat, 0, 0.075, 0).scale.set(0.50, 0.045, 0.42);
      add(torso, G.box, sareeMat, -0.02, 1.20, -0.13, 0, 0, 0.66).scale.set(0.115, 0.70, 0.03);
      add(torso, G.box, sareeMat, 0.02, 1.20, 0.13, 0, 0, -0.60).scale.set(0.115, 0.68, 0.03);
      add(torso, G.box, borderMat, -0.02, 1.44, -0.10, 0, 0, 0.66).scale.set(0.03, 0.52, 0.035);
      // shawl over the shoulders
      add(torso, G.box, m(pick(R, [0xd9d9e0, 0xe8a0b4, 0xa0d8d0]), 0.9, 0.0), 0, 1.42, 0).scale.set(0.46, 0.09, 0.27);
    } else if (isPanjabi) {
      // long panjabi tunic
      add(torso, G.tunic, topMat, 0, 0.80, 0).scale.set(1.0, 1.0, 0.74);
    } else if (isTeen) {
      // hoodie: hood behind neck + front pocket + backpack
      add(torso, G.hood, topMat, 0, 1.45, 0.10).scale.set(1.12, 0.62, 0.85);
      add(torso, G.box, m(topCol, 0.9, 0.0), 0, 1.02, -0.13).scale.set(0.22, 0.10, 0.03);
      add(torso, G.pack, m(pick(R, [0x2b2f3a, 0x3a4a6a, 0x5a2f2f, 0x2f5a4a]), 0.8, 0.0), 0, 1.20, 0.185).scale.set(1, 1, 1);
    }
    if (isOldM) {
      // white tupi cap and a walking cane
      add(torso, G.cap, m(0xf2f2f2, 0.85, 0.0), 0, 1.745, 0.01);
    }
    if (isChild) {
      // little backpack for some children
      if (R() < 0.5) add(torso, G.pack, m(pick(R, [0xff6b6b, 0x4dabf7, 0xffd43b]), 0.8, 0.0), 0, 1.20, 0.17).scale.set(0.8, 0.78, 0.75);
    }

    // neck
    add(torso, G.neck, skin, 0, 1.515, 0);

    // ---------------- head + face ----------------
    var head = new THREE.Group();
    head.position.set(0, 1.63, 0);
    torso.add(head);
    add(head, G.head, skin, 0, 0, 0).scale.set(0.94, 1.13, 0.98);
    add(head, G.nose, skin, 0, -0.008, -0.102, -Math.PI / 2, 0, 0);
    add(head, G.box, m(0xa8524a, 0.6, 0.0), 0, -0.054, -0.093).scale.set(0.050, 0.013, 0.014);
    [-1, 1].forEach(function (s) {
      add(head, G.eyeW, m(0xf3efe9, 0.45, 0.0), s * 0.037, 0.020, -0.089);
      add(head, G.eyeB, m(0x1b120c, 0.3, 0.0), s * 0.037, 0.020, -0.098);
      add(head, G.box, hairMat, s * 0.038, 0.050, -0.096, 0, 0, s * -0.12).scale.set(0.040, 0.008, 0.012);
      add(head, G.ear, skin, s * 0.098, 0.002, 0.006).scale.set(0.55, 1.0, 0.8);
    });
    if (isOldW || isOldM) {
      // reading glasses (thin gold rings + bridge)
      var gm = m(0xd9b23a, 0.3, 0.8);
      [-1, 1].forEach(function (s) {
        add(head, G.glasses, gm, s * 0.038, 0.022, -0.108);
      });
      add(head, G.box, gm, 0, 0.024, -0.110).scale.set(0.034, 0.006, 0.006);
    }

    // hair styles
    if (isF || isTeen) {
      if (isOldW) {
        add(head, G.hair, hairMat, 0, 0.042, 0.014).scale.set(0.98, 0.80, 0.98);
        add(head, G.bun, hairMat, 0, 0.00, 0.115);
        // white shawl edge over the head
        add(head, G.box, m(0xe4e4ea, 0.9, 0.0), 0, 0.095, 0.02, 0.18, 0, 0).scale.set(0.215, 0.035, 0.225);
      } else {
        add(head, G.hair, hairMat, 0, 0.040, 0.012).scale.set(1.0, 0.88, 1.02);
        // long hair down the back
        var back = add(head, G.thigh, hairMat, 0, -0.115, 0.070, 0, 0, 0);
        back.scale.set(1.28, 1.05, 0.62);
        // side strands
        [-1, 1].forEach(function (s) {
          add(head, G.box, hairMat, s * 0.088, -0.06, 0.010).scale.set(0.034, 0.21, 0.055);
        });
        if (type === 'woman' || type === 'shopper') {
          // hair clip
          add(head, G.box, m(pick(R, [0xffd400, 0xff5a8a, 0x00e5ff]), 0.4, 0.2), 0.072, 0.062, -0.05).scale.set(0.035, 0.022, 0.02);
        }
      }
    } else if (isChild) {
      add(head, G.hair, hairMat, 0, 0.045, 0.012).scale.set(0.98, 0.82, 1.0);
      if (R() < 0.5) {
        // two little pigtails
        [-1, 1].forEach(function (s) { add(head, G.bun, hairMat, s * 0.098, 0.028, 0.02).scale.set(0.8, 0.9, 0.8); });
      }
    } else {
      add(head, G.hair, hairMat, 0, 0.045, 0.012).scale.set(0.98, 0.82, 1.0);
    }

    // ---------------- arms ----------------
    var shortSleeve = isChild || isTeen || (type === 'man' && R() < 0.5);
    function makeArm(sx) {
      var ag = new THREE.Group();
      ag.position.set(sx * 0.238, 1.405, 0);
      torso.add(ag);
      add(ag, G.upArm, shortSleeve ? skin : topMat, 0, -0.14, 0).scale.set(1.0, 1.0, 1.0);
      add(ag, G.loArm, shortSleeve ? skin : topMat, 0, -0.40, 0.012);
      add(ag, G.hand, skin, 0, -0.56, 0.012);
      if (shortSleeve && !isChild) {
        // t-shirt sleeve cap on the shoulder
        add(ag, G.hand, topMat, 0, -0.02, 0).scale.set(1.25, 1.35, 1.25);
      }
      return ag;
    }
    var armL = makeArm(-1), armR = makeArm(1);

    if (type === 'shopper') {
      // shopping bag hanging from the left hand
      var bagMat = m(pick(R, [0xff6b9a, 0xffc94a, 0x5ac8fa, 0xa0e07a, 0xffffff]), 0.75, 0.0);
      add(armL, G.bag, bagMat, 0, -0.78, 0.0);
      add(armL, G.bagStrap, m(0x2a2a30, 0.6, 0.1), 0, -0.63, 0.0);
    }
    if (isOldM) {
      // walking cane in the right hand
      add(armR, G.cane, m(0x5a3a22, 0.6, 0.05), 0, -1.02, -0.03, 0, 0, 0);
      add(armR, G.hand, m(0x3a2415, 0.6, 0.05), 0, -0.57, -0.03).scale.set(0.75, 0.75, 0.75);
    }

    // ---------------- proportions ----------------
    body.scale.setScalar(k);
    if (isChild) head.scale.setScalar(1.24);
    else if (isF) head.scale.setScalar(0.95);
    if (isOldM) torso.rotation.x = 0.10;     // slight hunch
    if (isOldW) torso.rotation.x = 0.07;

    // soft blob shadow
    if (global.CarFactory && global.CarFactory.glowTex) {
      var sh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.95),
        new THREE.MeshBasicMaterial({ map: global.CarFactory.glowTex(), color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false })
      );
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.018;
      g.add(sh);
    }

    g.userData = {
      kind: 'person', type: type, height: height, scale: k,
      legL: legL, legR: legR, armL: armL, armR: armR, torso: torso, head: head, body: body,
      phase: R() * 6.283, bob: 0.026 * k, old: isOldM || isOldW
    };
    return g;
  }

  // walk / idle animation. speed = metres per second (0 = standing still)
  function animate(g, speed, dt) {
    var u = g && g.userData;
    if (!u || u.kind !== 'person') return;
    dt = dt || 0.016;
    if (speed > 0.05) {
      var spd = u.old ? Math.min(speed, 1.25) : speed;
      u.phase += spd * dt * 3.6;
      var amp = Math.min(1, spd / 1.35);
      var s = Math.sin(u.phase);
      u.legL.rotation.x = s * 0.62 * amp;
      u.legR.rotation.x = -s * 0.62 * amp;
      u.armL.rotation.x = -s * 0.46 * amp;
      u.armR.rotation.x = s * 0.46 * amp;
      u.torso.rotation.z = s * 0.035 * amp;
      u.body.position.y = Math.abs(Math.cos(u.phase)) * u.bob * amp;
      u.head.rotation.y = Math.sin(u.phase * 0.5) * 0.07;
      u.head.rotation.x = 0;
    } else {
      u.phase += dt * 1.4;
      u.legL.rotation.x = 0; u.legR.rotation.x = 0;
      u.armL.rotation.x = Math.sin(u.phase) * 0.045;
      u.armR.rotation.x = -Math.sin(u.phase) * 0.045;
      u.torso.rotation.z = Math.sin(u.phase * 0.5) * 0.012;
      u.body.position.y = Math.sin(u.phase) * 0.006;
      u.head.rotation.y = Math.sin(u.phase * 0.55) * 0.32;
    }
  }

  global.PeopleFactory = { TYPES: TYPES, build: build, animate: animate };
})(window);
