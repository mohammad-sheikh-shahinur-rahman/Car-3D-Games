/* =====================================================================
   rider3d.js - optional realistic rider model loader for the bike.
   Loads a GLB rider model and attaches it to a bike vehicle.
   Falls back to the procedural driver from drivers3d.js if the model
   is not available.

   Depends on global THREE and GLTFLoader (loaded in index.html before
   this file). Does not change people3d.js.
   ===================================================================== */

(function (global) {
  'use strict';

  var GLB_PATH = 'characters/realistic_rider.glb';
  var FALLBACK_KIND = 'bike';

  var modelPromise = null;
  var loadedModel = null;
  var loadError = null;

  function getLoader() {
    if (typeof THREE === 'undefined') return null;
    if (typeof THREE.GLTFLoader !== 'undefined') return new THREE.GLTFLoader();
    if (typeof THREE.addons !== 'undefined' && typeof THREE.addons.GLTFLoader !== 'undefined')
      return new THREE.addons.GLTFLoader();
    return null;
  }

  // --- patch JSON: add primitive.skin if missing. Returns patched JSON string. ---
  function patchJSON(jsonStr) {
    var gltf;
    try { gltf = JSON.parse(jsonStr); }
    catch (e) { return jsonStr; }
    var patched = false;
    var meshes = gltf.meshes || [];
    for (var m = 0; m < meshes.length; m++) {
      var mesh = meshes[m];
      var primitives = mesh.primitives || [];
      for (var p = 0; p < primitives.length; p++) {
        var prim = primitives[p];
        if (!('skin' in prim) || prim.skin == null) {
          var skins = gltf.skins || [];
          if (skins.length > 0) { prim.skin = 0; patched = true; }
        }
      }
    }
    if (patched) return JSON.stringify(gltf);
    return jsonStr;
  }

  // --- load the rider model once ---
  function loadModel(scene) {
    if (loadedModel) return Promise.resolve(loadedModel);
    if (modelPromise) return modelPromise;

    var loader = getLoader();
    if (!loader) {
      loadError = new Error('GLTFLoader not available');
      return Promise.reject(loadError);
    }

    var xhr = new XMLHttpRequest();
    xhr.open('GET', GLB_PATH, true);
    xhr.responseType = 'arraybuffer';

    modelPromise = new Promise(function (resolve, reject) {
      xhr.onload = function () {
        if (xhr.status !== 200 && xhr.status !== 0) {
          loadError = new Error('GLB request failed: status ' + xhr.status);
          reject(loadError);
          return;
        }
        try {
          var buf = xhr.response;
          if (!buf || buf.byteLength < 20) {
            loadError = new Error('GLB file too small');
            reject(loadError);
            return;
          }

          // Read JSON from GLB header
          var dv = new DataView(buf);
          var jsonLen = dv.getUint32(12, true);
          var jsonBytes = new Uint8Array(buf, 20, jsonLen);
          var json = new TextDecoder('utf-8').decode(jsonBytes);

          // Patch JSON (add primitive.skin if missing)
          var patchedJson = patchJSON(json);

          // If patched, write back into the ArrayBuffer (pad with spaces if shorter)
          if (patchedJson !== json) {
            var patchedBytes = new TextEncoder('utf-8').encode(patchedJson);
            var padded = new Uint8Array(jsonLen);
            padded.set(patchedBytes);
            for (var i = patchedBytes.byteLength; i < jsonLen; i++) padded[i] = 0x20;
            new Uint8Array(buf, 20, jsonLen).set(padded);
            dv.setUint32(12, jsonLen, true);
          }

          // loader.parse(data, path, onLoad, onError) — data can be GLB ArrayBuffer
          loader.parse(buf, '', function (gltf) {
            var model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
            if (!model) {
              loadError = new Error('No scene in gltf');
              reject(loadError);
              return;
            }
            model.scale.setScalar(1);
            model.position.set(0, 0, 0);
            model.traverse(function (obj) {
              if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
              }
            });
            scene.add(model);
            loadedModel = model;
            resolve(model);
          }, function (err) {
            loadError = err;
            reject(err);
          });
        } catch (e) {
          loadError = e;
          reject(e);
        }
      };
      xhr.onerror = function () {
        loadError = new Error('GLB request failed: network error');
        reject(loadError);
      };
      xhr.ontimeout = function () {
        loadError = new Error('GLB request timed out');
        reject(loadError);
      };
      xhr.send(null);
    });

    return modelPromise;
  }

  // --- attach the rider model to a bike vehicle (or fall back) ---
  function attachToBike(vehicle, scene) {
    if (!vehicle) return null;
    if (vehicle.userData && vehicle.userData.riderRoot) {
      vehicle.remove(vehicle.userData.riderRoot);
      vehicle.userData.riderRoot = null;
    }
    return loadModel(scene).then(function (model) {
      var root = model.clone ? model.clone() : model;
      if (!root) throw new Error('Failed to clone rider model');
      var seat = window.DriverFactory && DriverFactory.SEAT
        ? DriverFactory.SEAT.bike
        : { x: 0, y: 0.42, z: 0.26 };
      root.position.set(seat.x, seat.y, seat.z);
      root.rotation.set(0, 0, 0);
      root.scale.setScalar(1);
      vehicle.add(root);
      vehicle.userData.riderRoot = root;
      vehicle.userData.riderModel = true;
      console.log('[Rider] attached rider to vehicle:', vehicle.name || 'unknown');
      console.log('[Rider] root pos:', root.position.x, root.position.y, root.position.z);
      console.log('[Rider] root scale:', root.scale.x, root.scale.y, root.scale.z);
      console.log('[Rider] root visible:', root.visible);
      console.log('[Rider] root children:', root.children ? root.children.length : 0);
      root.traverse(function (o) {
        if (o.isMesh) {
          console.log('[Rider] mesh:', o.name, 'visible:', o.visible, 'scale:', o.scale.x, o.scale.y, o.scale.z, 'geometry:', o.geometry ? o.geometry.type : 'none');
        }
      });
      return root;
    }).catch(function (err) {
      if (window.DriverFactory && typeof DriverFactory.attach === 'function') {
        DriverFactory.attach(vehicle, FALLBACK_KIND, 101);
      }
      return null;
    });
  }

  // --- per-frame update for the loaded rider (steering + lean + suspension) ---
  function updateRiderModel(vehicle, steer, leanTarget, roadY, dt) {
    if (!vehicle) return;
    var root = vehicle.userData && vehicle.userData.riderRoot;
    if (!root || !root.isGroup) return;
    var steerAngle = steer * 0.18;
    root.rotation.y = steerAngle;
    var smooth = 1 - Math.exp(-dt * 7.0);
    var prevLean = root.userData && root.userData.lean || 0;
    var lean = prevLean + (leanTarget - prevLean) * smooth;
    root.userData = root.userData || {};
    root.userData.lean = lean;
    root.rotation.x = lean * 0.9;
    root.rotation.z = -lean * 0.25;
    var seat = window.DriverFactory && DriverFactory.SEAT
      ? DriverFactory.SEAT.bike
      : { x: 0, y: 0.42, z: 0.26 };
    var baseY = seat.y;
    var targetY = baseY + (roadY - baseY) * 0.5;
    var prevY = root.userData && root.userData.y || baseY;
    var y = prevY + (targetY - prevY) * (1 - Math.exp(-dt * 9.0));
    root.userData.y = y;
    root.position.y = y;
  }

  // --- public API ---
  global.RiderModel = {
    loadModel: function (scene) { return loadModel(scene); },
    attachToBike: attachToBike,
    updateRiderModel: updateRiderModel,
    GLB_PATH: GLB_PATH,
    debug: function () {
      return {
        glbPath: GLB_PATH,
        modelLoaded: !!loadedModel,
        loadingError: loadError ? (loadError.message || loadError.name ? (loadError.message || loadError.name) : String(loadError)) : null,
        modelType: loadedModel ? (loadedModel.type || (loadedModel.constructor && loadedModel.constructor.name) || '?') : null,
        modelName: loadedModel && loadedModel.name ? loadedModel.name : null,
        modelChildren: loadedModel && loadedModel.children ? loadedModel.children.length : null,
        hasClone: loadedModel && typeof loadedModel.clone === 'function' ? true : false
      };
    }
  };
})(window);
