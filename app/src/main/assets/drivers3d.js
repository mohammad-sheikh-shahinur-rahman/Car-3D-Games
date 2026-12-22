/* =====================================================================
   drivers3d.js - drivers that sit inside cars and on bikes.
   Exposes global DriverFactory = { attach(vehicle, kind, seed) }
   kind: 'car' | 'bike' | 'f1'
   ===================================================================== */
(function (global) {
  'use strict';

  function add(parent, geo, mat, x, y, z, rx, ry, rz) {
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x || 0, y || 0, z || 0);
    if (rx) mesh.rotation.x = rx;
    if (ry) mesh.rotation.y = ry;
    if (rz) mesh.rotation.z = rz;
    parent.add(mesh);
    return mesh;
  }
  function m(hex, rough, metal) {
    return new THREE.MeshStandardMaterial({ color: hex, roughness: rough == null ? 0.8 : rough, metalness: metal == null ? 0.02 : metal });
  }

  var G = null;
  function geo() {
    if (G) return G;
    G = {
      torso: new THREE.CapsuleGeometry(0.165, 0.26, 6, 12),
      shoulder: new THREE.SphereGeometry(0.05, 8, 6),
      head: new THREE.SphereGeometry(0.115, 16, 12),
      hair: new THREE.SphereGeometry(0.122, 16, 12),
      eye: new THREE.SphereGeometry(0.012, 6, 5),
      neck: new THREE.CylinderGeometry(0.05, 0.058, 0.10, 8),
      upArm: new THREE.CapsuleGeometry(0.05, 0.18, 4, 8),
      loArm: new THREE.CapsuleGeometry(0.044, 0.18, 4, 8),
      hand: new THREE.SphereGeometry(0.048, 8, 6),
      thigh: new THREE.CapsuleGeometry(0.075, 0.22, 4, 8),
      shin: new THREE.CapsuleGeometry(0.06, 0.22, 4, 8),
      shoe: new THREE.BoxGeometry(0.11, 0.08, 0.24),
      cap: new THREE.CylinderGeometry(0.095, 0.102, 0.07, 14),
      bun: new THREE.SphereGeometry(0.06, 8, 6)
    };
    return G;
  }

  function pick(R, arr) { return arr[Math.floor(R() * arr.length) % arr.length]; }
  function rng(seed) {
    var s = (seed == null ? 7 : seed) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  var SKIN = [0xf2c9a8, 0xe8b890, 0xd8a074, 0xc08a5e, 0x9e6a44, 0x80512f];
  var SHIRT = [0x2f7de1, 0xe23b3b, 0x2fa85a, 0xf2b632, 0x8a4fd8, 0xe6e6ee, 0xff7a2f, 0x18a6a6, 0x394867];

  // builds a seated driver. Returns { root, seed, kind }
  function makeDriver(kind, seed) {
    var G = geo();
    var R = rng(seed);
    var root = new THREE.Group();
    var skin = m(pick(R, SKIN), 0.78, 0.0);
    var shirtCol = pick(R, SHIRT);
    var shirt = m(shirtCol, 0.86, 0.0);
    var pants = m(pick(R, [0x23252e, 0x2c3340, 0x3a3f4e, 0x1b1d26]), 0.88, 0.0);
    var hairMat = m(pick(R, [0x15100d, 0x221711, 0x3a2415, 0x0d0b0a, 0x4a3626]), 0.9, 0.0);
    var shoeMat = m(0x17181d, 0.55, 0.05);
    var isWoman = R() < 0.32;

    var body = new THREE.Group();
    root.add(body);

    // hips + torso (upright; caller tilts for car/bike)
    add(body, G.thigh, pants, -0.10, 0.05, -0.12, 0.9, 0, 0);
    add(body, G.thigh, pants, 0.10, 0.05, -0.12, 0.9, 0, 0);
    add(body, G.shin, pants, -0.10, 0.0, -0.34, -0.35, 0, 0);
    add(body, G.shin, pants, 0.10, 0.0, -0.34, -0.35, 0, 0);
    add(body, G.shoe, shoeMat, -0.10, -0.06, -0.44);
    add(body, G.shoe, shoeMat, 0.10, -0.06, -0.44);
    add(body, G.torso, shirt, 0, 0.30, 0).scale.set(1.0, 1.0, 0.78);
    add(body, G.shoulder, shirt, -0.205, 0.47, 0);
    add(body, G.shoulder, shirt, 0.205, 0.47, 0);

    // arms reach forward to the wheel / handlebar
    var armIn = kind === 'bike' ? 0.62 : 0.95;
    [-1, 1].forEach(function (s) {
      var ag = new THREE.Group();
      ag.position.set(s * 0.225, 0.47, 0);
      body.add(ag);
      add(ag, G.upArm, shirt, 0, -0.10, -0.07, 0.55, 0, 0);
      add(ag, G.loArm, shirt, s * 0.015, -0.19, -0.27, 1.15, 0, 0);
      add(ag, G.hand, skin, s * 0.02, -0.24, -0.42, 0, 0, 0);
    });

    // neck + head
    add(body, G.neck, skin, 0, 0.575, -0.01);
    var head = new THREE.Group();
    head.position.set(0, 0.71, -0.02);
    body.add(head);
    add(head, G.head, skin, 0, 0, 0).scale.set(0.94, 1.1, 0.98);
    add(head, G.eye, m(0x1b120c, 0.3, 0.0), -0.038, 0.015, -0.105);
    add(head, G.eye, m(0x1b120c, 0.3, 0.0), 0.038, 0.015, -0.105);
    add(head, G.hair, hairMat, 0, 0.035, 0.012).scale.set(0.98, 0.86, 1.0);
    if (isWoman) {
      var back = add(head, G.thigh, hairMat, 0, -0.09, 0.065);
      back.scale.set(1.05, 0.9, 0.55);
    } else if (kind === 'f1') {
      // racing helmet + visor
      add(head, new THREE.SphereGeometry(0.155, 16, 12), m(pick(R, [0xf0f2f6, 0xd7141f, 0xffd400, 0x1b6fe0]), 0.3, 0.5), 0, 0.0, 0);
      add(head, new THREE.BoxGeometry(0.24, 0.07, 0.06), new THREE.MeshStandardMaterial({ color: 0x0c1018, roughness: 0.1, metalness: 0.8 }), 0, 0.02, -0.13);
    } else if (kind === 'bike' && R() < 0.45) {
      // cap
      add(head, G.cap, m(pick(R, [0x1b1d26, 0xe23b3b, 0x2f7de1, 0xf0f0f0]), 0.8, 0.0), 0, 0.075, 0);
    }

    root.traverse(function (o) { o.frustumCulled = false; });
    return { root: root, body: body, kind: kind, seed: seed };
  }

  // where the driver sits on each vehicle kind (vehicle forward = -Z)
  var SEAT = {
    car: { x: -0.34, y: 0.52, z: 0.05, lean: 0.10 },
    f1: { x: 0, y: 0.44, z: 0.10, lean: 0.22 },
    bike: { x: 0, y: 0.42, z: 0.26, lean: 0.22 }
  };

  function attach(vehicle, kind, seed) {
    if (!vehicle) return null;
    if (!vehicle.userData) vehicle.userData = {};
    if (vehicle.userData.driver) {
      vehicle.remove(vehicle.userData.driver.root);
    }
    var k = kind || (vehicle.userData.wheels && vehicle.userData.wheels.length === 2 ? 'bike' : 'car');
    var d = makeDriver(k, seed);
    var s = SEAT[k] || SEAT.car;
    d.root.position.set(s.x, s.y, s.z);
    d.body.rotation.x = s.lean;
    vehicle.add(d.root);
    vehicle.userData.driver = d;
    return d;
  }

  global.DriverFactory = { attach: attach, makeDriver: makeDriver, SEAT: SEAT };

  /* ---- live bike driver animation (called each frame from game3d.js)
     steer: current steer input in [-1,1]
     leanTarget: target body lean radians, positive = lean into turn
     roadY: ground height at the bike wheel contact under the driver
     dt: frame time in seconds
     Does not touch pedestrians; only animates an attached bike driver.
     ===================================================================== */
  function animateBikeDriver(d, steer, leanTarget, roadY, dt) {
    if (!d || d.kind !== 'bike' || !d.root) return;
    var root = d.root, body = d.body;
    if (!root || !body) return;

    // 1. steering: whole body turns slightly with the bars
    var steerAngle = steer * 0.18; // radians, capped by the input
    root.rotation.y = steerAngle;

    // 2. body lean: bike leans into the turn
    var smooth = 1 - Math.exp(-dt * 7.0);
    d._lean = d._lean == null ? leanTarget : lerpAngle(d._lean, leanTarget, smooth);
    var lean = d._lean;

    // body lean around the long axis (x) so the rider tilts with the bike
    body.rotation.x = lean * 0.9;
    // small counter tilt so the head stays closer to upright
    body.rotation.z = -lean * 0.25;

    // 3. suspension: driver follows road height at the wheel
    var targetY = s.y + (roadY - s.baseY) * 0.5;
    if (d._baseY == null) d._baseY = s.y;
    s.baseY = s.baseY == null ? s.y : s.baseY;
    var target = s.baseY + (roadY - s.baseY) * 0.5;
    d._y = d._y == null ? target : lerp(d._y, target, 1 - Math.exp(-dt * 9.0));
    root.position.y = d._y;

    // 4. handlebar reach: arms/hands stay forward toward the bars
    //    bikes are short; keep hands in front of the torso
    var handReach = 0.30 + 0.06 * Math.abs(steer);
    var shoulderL = root.getObjectByName('shoulderL');
    var shoulderR = root.getObjectByName('shoulderR');
    if (shoulderL && shoulderR) {
      var hl = root.getObjectByName('handL');
      var hr = root.getObjectByName('handR');
      if (hl && hr) {
        hl.position.x = -handReach;
        hl.position.z = -0.42;
        hr.position.x = handReach;
        hr.position.z = -0.42;
      }
    }
  }

  // keep a stable tilt between two angles across the -PI/PI wrap
  function lerpAngle(a, b, t) {
    var d2 = b - a;
    while (d2 > Math.PI) d2 -= Math.PI * 2;
    while (d2 < -Math.PI) d2 += Math.PI * 2;
    return a + d2 * t;
  }

  /* ---- helper: tag arm/hand subobjects so animateBikeDriver can find them
     Call once after makeDriver if you want reach animation on a bike driver.
     ===================================================================== */
  function tagBikeArms(d) {
    if (!d || d.kind !== 'bike' || !d.body) return;
    var body = d.body, found = 0;
    body.traverse(function (o) {
      if (!o.isMesh) return;
      var name = o.name || '';
      if (name === 'armL' || name === 'armR' || name === 'handL' || name === 'handR') {
        // keep
      }
      if (o === body) return;
      if (o.geometry && o.geometry.type === 'CapsuleGeometry' && Math.abs(o.position.x) > 0.18 && Math.abs(o.position.y - 0.47) < 0.05) {
        o.name = (o.position.x < 0 ? 'armL' : 'armR');
        found++;
      }
      if (o.geometry && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius === 0.048) {
        o.name = (o.position.x < 0 ? 'handL' : 'handR');
        found++;
      }
    });
    return found > 0;
  }

  // patch attach so a bike driver can be animated later
  var _attach = attach;
  attach = function (vehicle, kind, seed) {
    var d = _attach.call(DriverFactory, vehicle, kind, seed);
    if (d && d.kind === 'bike') {
      tagBikeArms(d);
      d._lean = null;
      d._y = null;
      d._baseY = null;
    }
    return d;
  };
  DriverFactory.attach = attach;
})(window);
