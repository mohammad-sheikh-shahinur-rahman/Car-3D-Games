#!/bin/bash
# Read all files to be committed and output them as JSON for the GitHub tool
cd /d J:/android_car_driver/app/src/main/assets

# List of files with their repo paths
cat << 'FILES'
app/src/main/assets/index.html
app/src/main/assets/rider3d.js
app/src/main/assets/game3d.js
app/src/main/assets/drivers3d.js
app/src/main/assets/cars3d.js
app/src/main/assets/people3d.js
app/src/main/assets/hooks.js
app/src/main/assets/README_integration.md
app/src/main/assets/lib/GLTFLoader.js
app/src/main/assets/lib/DRACOLoader.js
app/src/main/assets/lib/three.min.js
app/src/main/assets/characters/realistic_rider.glb
app/src/main/assets/characters/realistic_rider_idle.glb
app/src/main/assets/characters/realistic_rider_rigged.glb
FILES
