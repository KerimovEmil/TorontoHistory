/**
 * Sculpted 3D Iconic Toronto Landmarks Layer (Three.js + MapLibre GL Custom Layer).
 *
 * Renders dimensionally accurate, multi-material 3D architectural models for 9 iconic
 * Toronto landmarks synchronized to the timeline (activeYear) and lighting atmosphere
 * (Golden Hour / Midday / Night Skyline), using a single downtown origin in local meters
 * so WebGL precision is rock-solid at every zoom level.
 */

import * as THREE from "https://unpkg.com/three@0.169.0/build/three.module.js";

// Exact names in buildings_3d_dated.geojson suppressed when sculpted landmarks are active
export const SCULPTED_LANDMARK_NAMES = [
  "CN Tower",
  "Toronto City Hall (New City Hall)",
  "Old City Hall",
  "Rogers Centre (SkyDome)",
  "Fairmont Royal York Hotel",
  "Gooderham Building (Flatiron)",
  "TD Bank Tower (Toronto-Dominion Centre)",
  "First Canadian Place",
  "Fort York National Historic Site",
];

// Single local-meter origin in downtown Toronto
const ORIGIN_LNG = -79.3832;
const ORIGIN_LAT = 43.6485;

function createLandmarkMaterials() {
  return {
    concrete: new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.78, metalness: 0.05 }),
    concreteLight: new THREE.MeshStandardMaterial({ color: 0xeae6dc, roughness: 0.65, metalness: 0.08 }),
    limestone: new THREE.MeshStandardMaterial({ color: 0xd4c8b0, roughness: 0.72, metalness: 0.05 }),
    sandstone: new THREE.MeshStandardMaterial({ color: 0x9c6448, roughness: 0.82, metalness: 0.04 }),
    redBrick: new THREE.MeshStandardMaterial({ color: 0x9c422c, roughness: 0.84, metalness: 0.04 }),
    timber: new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.9, metalness: 0.02 }),
    copperRoof: new THREE.MeshStandardMaterial({ color: 0x4b7d6a, roughness: 0.55, metalness: 0.35 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.38, metalness: 0.62 }),
    marbleWhite: new THREE.MeshStandardMaterial({ color: 0xeeece7, roughness: 0.35, metalness: 0.12 }),
    domeWhite: new THREE.MeshStandardMaterial({ color: 0xe8e8e6, roughness: 0.45, metalness: 0.08 }),
    glassObs: new THREE.MeshStandardMaterial({
      color: 0x4f7f96,
      roughness: 0.18,
      metalness: 0.65,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    }),
    windowGlow: new THREE.MeshStandardMaterial({
      color: 0x2f4352,
      roughness: 0.25,
      metalness: 0.5,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    }),
    beaconRed: new THREE.MeshStandardMaterial({
      color: 0xd43b2a,
      roughness: 0.3,
      emissive: new THREE.Color(0xff2a14),
      emissiveIntensity: 0.4,
    }),
    clockFace: new THREE.MeshStandardMaterial({
      color: 0xf7f1df,
      roughness: 0.4,
      emissive: new THREE.Color(0xffe7a8),
      emissiveIntensity: 0.2,
    }),
  };
}

function buildCNTower(m) {
  const g = new THREE.Group();

  // Base plaza plinth
  const base = new THREE.Mesh(new THREE.CylinderGeometry(28, 34, 14, 12), m.concrete);
  base.position.y = 7;
  g.add(base);

  // Tapered main concrete core + 3 Y-shaped structural fins (0m to 346m)
  const core = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 13.5, 346, 12), m.concrete);
  core.position.y = 173;
  g.add(core);

  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(5.2, 336, 17), m.concreteLight);
    fin.position.set(Math.sin(angle) * 7.5, 168, Math.cos(angle) * 7.5);
    fin.rotation.y = angle;
    g.add(fin);
  }

  // Main Observation Pod (342m–372m)
  const podLower = new THREE.Mesh(new THREE.CylinderGeometry(27, 13, 14, 24), m.concreteLight);
  podLower.position.y = 345;
  g.add(podLower);

  const podGlass = new THREE.Mesh(new THREE.CylinderGeometry(28.5, 28.5, 9, 24), m.glassObs);
  podGlass.position.y = 356;
  g.add(podGlass);

  const podUpper = new THREE.Mesh(new THREE.CylinderGeometry(16, 28, 12, 24), m.concreteLight);
  podUpper.position.y = 366;
  g.add(podUpper);

  // Upper concrete shaft (372m–447m)
  const upperShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 7.2, 76, 16), m.concrete);
  upperShaft.position.y = 408;
  g.add(upperShaft);

  // SkyPod (447m)
  const skypod = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 9.5, 12, 20), m.glassObs);
  skypod.position.y = 447;
  g.add(skypod);

  // Broadcast Antenna Mast (453m–553.3m)
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 4.2, 98, 12), m.marbleWhite);
  antenna.position.y = 502;
  g.add(antenna);

  // Aviation beacon tip
  const tip = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 12), m.beaconRed);
  tip.position.y = 553;
  g.add(tip);

  return g;
}

function buildNewCityHall(m) {
  const g = new THREE.Group();

  // Elevated Nathan Phillips podium
  const podium = new THREE.Mesh(new THREE.BoxGeometry(92, 11, 74), m.concreteLight);
  podium.position.y = 5.5;
  g.add(podium);

  // Central saucer Council Chamber dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(22, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
    m.domeWhite
  );
  dome.scale.set(1, 0.55, 1);
  dome.position.set(0, 12, 2);
  g.add(dome);

  // East curved clam-shell tower (99.5m tall)
  const eastTower = new THREE.Mesh(
    new THREE.CylinderGeometry(31, 31, 88, 24, 1, false, -Math.PI * 0.35, Math.PI * 0.72),
    m.concreteLight
  );
  eastTower.position.set(22, 55, 0);
  eastTower.rotation.y = Math.PI * 0.65;
  g.add(eastTower);

  // Inner curved glass face for East Tower
  const eastGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(28.5, 28.5, 86, 20, 1, false, -Math.PI * 0.32, Math.PI * 0.66),
    m.windowGlow
  );
  eastGlass.position.set(22, 55, 0);
  eastGlass.rotation.y = Math.PI * 0.65;
  g.add(eastGlass);

  // West curved clam-shell tower (79m tall)
  const westTower = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 28, 69, 24, 1, false, -Math.PI * 0.35, Math.PI * 0.72),
    m.concreteLight
  );
  westTower.position.set(-22, 45.5, 2);
  westTower.rotation.y = -Math.PI * 0.45;
  g.add(westTower);

  const westGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(25.5, 25.5, 67, 20, 1, false, -Math.PI * 0.32, Math.PI * 0.66),
    m.windowGlow
  );
  westGlass.position.set(-22, 45.5, 2);
  westGlass.rotation.y = -Math.PI * 0.45;
  g.add(westGlass);

  g.rotation.y = 0.25;
  return g;
}

function buildOldCityHall(m) {
  const g = new THREE.Group();

  // Romanesque sandstone quadrangle body
  const body = new THREE.Mesh(new THREE.BoxGeometry(74, 27, 56), m.sandstone);
  body.position.y = 13.5;
  g.add(body);

  // Steep hipped green-copper roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(47, 13, 4), m.copperRoof);
  roof.position.y = 33.5;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.15, 1, 0.88);
  g.add(roof);

  // Iconic 103.6m Clock Tower centered on Bay St facade
  const tower = new THREE.Mesh(new THREE.BoxGeometry(13.5, 78, 13.5), m.sandstone);
  tower.position.set(0, 39, 22);
  g.add(tower);

  // Illuminated clock faces (front & sides)
  const clockF = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 14.2, 16), m.clockFace);
  clockF.rotation.x = Math.PI / 2;
  clockF.position.set(0, 68, 22);
  g.add(clockF);

  const clockS = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 14.2, 16), m.clockFace);
  clockS.rotation.z = Math.PI / 2;
  clockS.position.set(0, 68, 22);
  g.add(clockS);

  // Pyramidal copper clock-tower spire
  const spire = new THREE.Mesh(new THREE.ConeGeometry(10.5, 26, 4), m.copperRoof);
  spire.position.set(0, 91, 22);
  spire.rotation.y = Math.PI / 4;
  g.add(spire);

  g.rotation.y = 0.28;
  return g;
}

function buildSkyDome(m) {
  const g = new THREE.Group();

  // Circular concrete stadium bowl
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(96, 92, 34, 32), m.concrete);
  bowl.position.y = 17;
  g.add(bowl);

  // Dark horizontal concourse ring
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(97, 97, 5, 32), m.windowGlow);
  ring.position.y = 26;
  g.add(ring);

  // Signature multi-segment white parabolic retractable dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(95, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.48),
    m.domeWhite
  );
  dome.scale.set(1, 0.56, 1);
  dome.position.y = 33;
  g.add(dome);

  // Subtle ribbed dome arches
  for (let i = 0; i < 3; i++) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(95.4, 1.3, 6, 32, Math.PI), m.concrete);
    arch.scale.set(1, 0.56, 1);
    arch.position.y = 33;
    arch.rotation.y = (i * Math.PI) / 3;
    g.add(arch);
  }

  return g;
}

function buildRoyalYork(m) {
  const g = new THREE.Group();

  // Grand limestone podium
  const base = new THREE.Mesh(new THREE.BoxGeometry(92, 28, 46), m.limestone);
  base.position.y = 14;
  g.add(base);

  // Recessed central H-wing tower
  const mid = new THREE.Mesh(new THREE.BoxGeometry(74, 72, 34), m.limestone);
  mid.position.y = 64;
  g.add(mid);

  // Upper setback pavilion
  const top = new THREE.Mesh(new THREE.BoxGeometry(52, 16, 26), m.limestone);
  top.position.y = 104;
  g.add(top);

  // Iconic steep oxidized green copper chateau roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(34, 18, 4), m.copperRoof);
  roof.position.y = 121;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.25, 1, 0.62);
  g.add(roof);

  g.rotation.y = 0.28;
  return g;
}

function buildGooderhamFlatiron(m) {
  const g = new THREE.Group();

  // Triangular red-brick flatiron wedge (3-sided cylinder prism)
  const wedge = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 18, 3), m.redBrick);
  wedge.position.y = 9;
  g.add(wedge);

  // Steep oxidized copper mansard roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(16.5, 7, 3), m.copperRoof);
  roof.position.y = 21.5;
  g.add(roof);

  // Iconic corner copper turret
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 20, 12), m.redBrick);
  turret.position.set(0, 10, 15.5);
  g.add(turret);

  const turretCap = new THREE.Mesh(new THREE.ConeGeometry(3.6, 6.5, 12), m.copperRoof);
  turretCap.position.set(0, 23, 15.5);
  g.add(turretCap);

  g.rotation.y = -1.25;
  return g;
}

function buildTDBankTower(m) {
  const g = new THREE.Group();

  // Sleek Mies van der Rohe black steel-and-glass slab (222.8m)
  const body = new THREE.Mesh(new THREE.BoxGeometry(58, 222.8, 36), m.darkSteel);
  body.position.y = 111.4;
  g.add(body);

  // Subtle recessed glass faces that glow warmly at night
  const glass = new THREE.Mesh(new THREE.BoxGeometry(58.8, 214, 34), m.windowGlow);
  glass.position.y = 110;
  g.add(glass);

  // Crisp vertical steel I-beam fins on the broad faces
  for (let x = -24; x <= 24; x += 8) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 222.8, 37.2), m.darkSteel);
    fin.position.set(x, 111.4, 0);
    g.add(fin);
  }

  g.rotation.y = 0.28;
  return g;
}

function buildFirstCanadianPlace(m) {
  const g = new THREE.Group();

  // Bright white marble/glass skyscraper (298.1m)
  const body = new THREE.Mesh(new THREE.BoxGeometry(54, 298.1, 44), m.marbleWhite);
  body.position.y = 149.05;
  g.add(body);

  // Recessed dark glass band strips
  const glass = new THREE.Mesh(new THREE.BoxGeometry(54.6, 286, 40), m.windowGlow);
  glass.position.y = 148;
  g.add(glass);

  // Vertical white marble piers
  for (let x = -22; x <= 22; x += 11) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 298.1, 45), m.marbleWhite);
    pier.position.set(x, 149.05, 0);
    g.add(pier);
  }

  // Signature red-and-white broadcast spire (+57m)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 2.2, 56, 10), m.beaconRed);
  mast.position.y = 326;
  g.add(mast);

  g.rotation.y = 0.28;
  return g;
}

function buildFortYork(m) {
  const g = new THREE.Group();

  // Twin historic 1813 timber-and-stone blockhouses
  [-18, 18].forEach((offset) => {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 12), m.sandstone);
    lower.position.set(offset, 2.5, 0);
    g.add(lower);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(14, 4.5, 14), m.timber);
    upper.position.set(offset, 7.2, 0);
    g.add(upper);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(10.5, 4.5, 4), m.copperRoof);
    roof.position.set(offset, 11.7, 0);
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
  });

  // Low timber palisade connecting rampart
  const wall = new THREE.Mesh(new THREE.BoxGeometry(36, 3.2, 2), m.timber);
  wall.position.set(0, 1.6, 8);
  g.add(wall);

  return g;
}

const LANDMARK_DEFS = [
  { name: "CN Tower", year: 1976, lon: -79.38706, lat: 43.64257, build: buildCNTower },
  { name: "Toronto City Hall (New City Hall)", year: 1965, lon: -79.38409, lat: 43.65344, build: buildNewCityHall },
  { name: "Old City Hall", year: 1899, lon: -79.38167, lat: 43.65252, build: buildOldCityHall },
  { name: "Rogers Centre (SkyDome)", year: 1989, lon: -79.38935, lat: 43.64144, build: buildSkyDome },
  { name: "Fairmont Royal York Hotel", year: 1929, lon: -79.38144, lat: 43.64580, build: buildRoyalYork },
  { name: "Gooderham Building (Flatiron)", year: 1892, lon: -79.37433, lat: 43.64836, build: buildGooderhamFlatiron },
  { name: "TD Bank Tower (Toronto-Dominion Centre)", year: 1967, lon: -79.38137, lat: 43.64728, build: buildTDBankTower },
  { name: "First Canadian Place", year: 1975, lon: -79.38166, lat: 43.64875, build: buildFirstCanadianPlace },
  { name: "Fort York National Historic Site", year: 1813, lon: -79.40352, lat: 43.63895, build: buildFortYork },
];

export function createLandmarks3DLayer({ initialYear = 2025, initialLighting = "golden" } = {}) {
  let activeYear = initialYear;
  let lightingMode = initialLighting;
  let visible = true;
  let mapRef = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let sunLight = null;
  let hemiLight = null;
  let materials = null;
  const landmarkGroups = [];

  const originMerc = maplibregl.MercatorCoordinate.fromLngLat([ORIGIN_LNG, ORIGIN_LAT], 0);
  const meterScale = originMerc.meterInMercatorCoordinateUnits();

  // Model transform matrix from local meters (Three.js Y-up) to MapLibre Mercator (Z-up)
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const modelMatrix = new THREE.Matrix4()
    .makeTranslation(originMerc.x, originMerc.y, originMerc.z)
    .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))
    .multiply(rotX);

  function applyLighting() {
    if (!sunLight || !hemiLight || !materials) return;
    if (lightingMode === "golden") {
      sunLight.color.setHex(0xffe4b8);
      sunLight.intensity = 2.1;
      sunLight.position.set(-450, 320, 260);
      hemiLight.color.setHex(0xcbe0f5);
      hemiLight.groundColor.setHex(0x6b5c4d);
      hemiLight.intensity = 0.95;
      materials.windowGlow.emissive.setHex(0xffc978);
      materials.windowGlow.emissiveIntensity = 0.16;
      materials.glassObs.emissive.setHex(0xffd79a);
      materials.glassObs.emissiveIntensity = 0.18;
      materials.beaconRed.emissiveIntensity = 0.5;
      materials.clockFace.emissiveIntensity = 0.3;
    } else if (lightingMode === "noon") {
      sunLight.color.setHex(0xffffff);
      sunLight.intensity = 1.9;
      sunLight.position.set(160, 680, 240);
      hemiLight.color.setHex(0xeaf3fa);
      hemiLight.groundColor.setHex(0x7c7872);
      hemiLight.intensity = 1.05;
      materials.windowGlow.emissive.setHex(0x000000);
      materials.windowGlow.emissiveIntensity = 0;
      materials.glassObs.emissive.setHex(0x000000);
      materials.glassObs.emissiveIntensity = 0;
      materials.beaconRed.emissiveIntensity = 0.25;
      materials.clockFace.emissiveIntensity = 0.08;
    } else {
      // Night Skyline
      sunLight.color.setHex(0x7da4d4);
      sunLight.intensity = 0.65;
      sunLight.position.set(-200, 420, 300);
      hemiLight.color.setHex(0x283e5c);
      hemiLight.groundColor.setHex(0x141c26);
      hemiLight.intensity = 0.72;
      materials.windowGlow.emissive.setHex(0xffd27a);
      materials.windowGlow.emissiveIntensity = 0.92;
      materials.glassObs.emissive.setHex(0x9ce2ff);
      materials.glassObs.emissiveIntensity = 0.95;
      materials.beaconRed.emissiveIntensity = 1.4;
      materials.clockFace.emissiveIntensity = 0.95;
    }
    if (mapRef) mapRef.triggerRepaint();
  }

  function applyVisibility() {
    landmarkGroups.forEach((item) => {
      item.group.visible = visible && activeYear >= item.year;
    });
    if (mapRef) mapRef.triggerRepaint();
  }

  const customLayer = {
    id: "sculpted-landmarks-3d",
    type: "custom",
    renderingMode: "3d",

    onAdd(map, gl) {
      mapRef = map;
      camera = new THREE.Camera();
      scene = new THREE.Scene();
      materials = createLandmarkMaterials();

      hemiLight = new THREE.HemisphereLight(0xcbe0f5, 0x6b5c4d, 0.95);
      scene.add(hemiLight);

      sunLight = new THREE.DirectionalLight(0xffe4b8, 2.1);
      sunLight.position.set(-450, 320, 260);
      scene.add(sunLight);

      const fillLight = new THREE.DirectionalLight(0x8fb4d6, 0.55);
      fillLight.position.set(350, 220, -280);
      scene.add(fillLight);

      LANDMARK_DEFS.forEach((def) => {
        const mc = maplibregl.MercatorCoordinate.fromLngLat([def.lon, def.lat], 0);
        const dxMeters = (mc.x - originMerc.x) / meterScale;
        const dzMeters = (mc.y - originMerc.y) / meterScale; // Mercator +Y is South (+Z in Three.js)
        const group = def.build(materials);
        group.position.set(dxMeters, 0, dzMeters);
        scene.add(group);
        landmarkGroups.push({ name: def.name, year: def.year, group });
      });

      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      });
      renderer.autoClear = false;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;

      applyLighting();
      applyVisibility();
    },

    render(_gl, matrix) {
      if (!renderer || !scene || !camera) return;
      const m = new THREE.Matrix4().fromArray(matrix);
      camera.projectionMatrix = m.multiply(modelMatrix);
      renderer.resetState();
      renderer.render(scene, camera);
    },
  };

  return {
    layer: customLayer,
    setYear(year) {
      activeYear = Number(year);
      applyVisibility();
    },
    setLightingMode(mode) {
      lightingMode = mode;
      applyLighting();
    },
    setVisible(v) {
      visible = Boolean(v);
      applyVisibility();
    },
  };
}
