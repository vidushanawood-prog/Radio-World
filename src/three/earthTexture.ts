import * as THREE from 'three';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-50m.json';

interface GeoPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

interface GeoMultiPolygon {
  type: 'MultiPolygon';
  coordinates: number[][][][];
}

interface GeoFeature {
  type: 'Feature';
  geometry: GeoPolygon | GeoMultiPolygon | null;
}

interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

interface GeoMultiLineString {
  type: 'MultiLineString';
  coordinates: number[][][];
}

function projectLon(lon: number, width: number): number {
  return ((lon + 180) / 360) * width;
}

function projectLat(lat: number, height: number): number {
  return ((90 - lat) / 180) * height;
}

function traceRing(ctx: CanvasRenderingContext2D, ring: number[][], width: number, height: number): void {
  if (ring.length < 2) return;
  let prevLon = ring[0][0];
  ctx.moveTo(projectLon(prevLon, width), projectLat(ring[0][1], height));
  for (let i = 1; i < ring.length; i++) {
    const lon = ring[i][0];
    const lat = ring[i][1];
    const x = projectLon(lon, width);
    const y = projectLat(lat, height);
    // Avoid horizontal antimeridian wrap artifacts
    if (Math.abs(lon - prevLon) > 180) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    prevLon = lon;
  }
}

function traceAllLand(ctx: CanvasRenderingContext2D, landFC: GeoFeatureCollection, width: number, height: number): void {
  ctx.beginPath();
  for (const feat of landFC.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    if (geom.type === 'Polygon') {
      for (const ring of geom.coordinates) {
        traceRing(ctx, ring, width, height);
      }
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) {
        for (const ring of poly) {
          traceRing(ctx, ring, width, height);
        }
      }
    }
  }
}

function drawBiomePatch(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lonCenter: number,
  latCenter: number,
  lonRadius: number,
  latRadius: number,
  color: string
): void {
  const cx = projectLon(lonCenter, width);
  const cy = projectLat(latCenter, height);
  const rx = (lonRadius / 360) * width;
  const ry = (latRadius / 180) * height;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / Math.max(1, rx));
  const grad = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Major topographic mountain chains for subtle realistic 3D satellite relief
const MOUNTAIN_BELTS: Array<[number, number, number, number, number]> = [
  // [lon, lat, lonR, latR, intensity]
  [84, 29, 15, 5, 0.85],   // Himalayas / Tibetan Plateau
  [73, 36, 9, 5, 0.72],    // Karakoram / Pamirs
  [-71, -18, 5, 22, 0.78], // Andes
  [-113, 44, 9, 15, 0.65], // Rocky Mountains
  [10, 46, 8, 3, 0.62],    // European Alps
  [44, 42, 7, 3, 0.55],    // Caucasus
  [37, 2, 6, 11, 0.52],    // East African Rift / Ethiopian Highlands
  [138, 36, 4, 4, 0.55],   // Japanese Alps
  [80.7, 7.2, 2.2, 2.2, 0.55], // Sri Lanka Central Highlands
  [60, 60, 4, 10, 0.45],   // Ural Mountains
  [-102, 22, 6, 7, 0.5],   // Sierra Madre
  [171, -43, 3, 4, 0.58],  // New Zealand Southern Alps
  [-5, 32, 8, 3, 0.5],     // Atlas Mountains
];

export interface EarthTextureBundle {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * Generates crisp high-resolution procedural satellite + topographic Earth maps
 * using 50m Natural Earth TopoJSON coastlines. Zero external URLs, zero 404s.
 */
export function createSatelliteEarthTextures(
  liteMode: boolean,
  maxAnisotropy: number,
  maxTextureSize = 4096
): EarthTextureBundle {
  const canUse4K = !liteMode && maxTextureSize >= 4096;
  const width = canUse4K ? 4096 : 2048;
  const height = canUse4K ? 2048 : 1024;
  const scaleFactor = width / 2048;

  const topology = countriesAtlas as unknown as Topology<{
    countries: GeometryCollection;
    land: GeometryCollection;
  }>;
  const landGeo = feature(topology, topology.objects.land) as unknown as GeoFeatureCollection;
  const bordersGeo = mesh(topology, topology.objects.countries, (a, b) => a !== b) as unknown as GeoMultiLineString;

  // --- 1. High-Contrast Satellite Albedo Canvas ---
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d');

  if (ctx) {
    // Deep orbital space-navy bathymetric ocean for high contrast against landmasses & green city nodes
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0.0, '#0a1c30');
    oceanGrad.addColorStop(0.14, '#051224');
    oceanGrad.addColorStop(0.5, '#071b33');
    oceanGrad.addColorStop(0.86, '#051224');
    oceanGrad.addColorStop(1.0, '#0a1c30');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle deep-sea ocean ridges & basin depth variations
    drawBiomePatch(ctx, width, height, -32, 22, 48, 28, 'rgba(13, 52, 92, 0.30)');
    drawBiomePatch(ctx, width, height, -145, 5, 65, 34, 'rgba(10, 44, 80, 0.25)');
    drawBiomePatch(ctx, width, height, 78, -14, 42, 28, 'rgba(14, 58, 98, 0.28)');
    drawBiomePatch(ctx, width, height, 155, -24, 40, 24, 'rgba(13, 52, 88, 0.24)');

    // Crisp subtle geographic graticule (every 15° at low opacity for orbital navigation)
    ctx.strokeStyle = 'rgba(148, 197, 235, 0.055)';
    ctx.lineWidth = Math.max(0.75, 0.85 * scaleFactor);
    for (let lon = -165; lon <= 180; lon += 15) {
      const x = projectLon(lon, width);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const y = projectLat(lat, height);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Coastal continental shelf bathymetry glow around islands & shorelines
    ctx.save();
    traceAllLand(ctx, landGeo, width, height);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(18, 108, 142, 0.28)';
    ctx.lineWidth = 10 * scaleFactor;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(28, 148, 174, 0.24)';
    ctx.lineWidth = 4.2 * scaleFactor;
    ctx.stroke();
    ctx.restore();

    // Clipped high-detail satellite land biomes & topographic relief
    ctx.save();
    traceAllLand(ctx, landGeo, width, height);
    ctx.clip();

    const landGrad = ctx.createLinearGradient(0, 0, 0, height);
    landGrad.addColorStop(0.0, '#c6d6e3');   // High Arctic ice
    landGrad.addColorStop(0.09, '#7a94a4');  // Tundra
    landGrad.addColorStop(0.18, '#234532');  // Boreal pine
    landGrad.addColorStop(0.31, '#2f5737');  // Northern temperate woodland
    landGrad.addColorStop(0.43, '#215232');  // Subtropical green
    landGrad.addColorStop(0.50, '#184a2d');  // Equatorial tropical rainforest
    landGrad.addColorStop(0.60, '#285235');  // Southern tropics
    landGrad.addColorStop(0.74, '#39553a');  // Southern temperate
    landGrad.addColorStop(0.87, '#94aab9');  // Antarctic margin
    landGrad.addColorStop(1.0, '#d0dee8');   // Antarctic ice sheet
    ctx.fillStyle = landGrad;
    ctx.fillRect(0, 0, width, height);

    // Arid deserts, steppes, and polar ice sheets
    drawBiomePatch(ctx, width, height, 13, 23, 28, 12, 'rgba(156, 132, 86, 0.78)');   // Sahara
    drawBiomePatch(ctx, width, height, 46, 23, 14, 10, 'rgba(154, 128, 84, 0.76)');   // Arabian Desert
    drawBiomePatch(ctx, width, height, 66, 41, 18, 11, 'rgba(136, 120, 84, 0.62)');   // Central Asia
    drawBiomePatch(ctx, width, height, 100, 42, 16, 8, 'rgba(134, 119, 86, 0.58)');   // Gobi
    drawBiomePatch(ctx, width, height, 133, -24, 19, 10, 'rgba(160, 114, 72, 0.74)'); // Outback
    drawBiomePatch(ctx, width, height, -110, 34, 14, 11, 'rgba(138, 118, 84, 0.60)'); // Sonora / Mojave
    drawBiomePatch(ctx, width, height, -69, -22, 8, 14, 'rgba(132, 116, 86, 0.54)');  // Atacama / Altiplano
    drawBiomePatch(ctx, width, height, 19, -25, 10, 9, 'rgba(142, 124, 86, 0.54)');   // Kalahari
    drawBiomePatch(ctx, width, height, -42, 72, 21, 11, 'rgba(212, 224, 234, 0.84)'); // Greenland Ice Sheet

    // Lush rainforest & monsoon vegetation zones (Amazon, Congo, Sri Lanka, India coast, SE Asia)
    drawBiomePatch(ctx, width, height, -61, -4, 17, 10, 'rgba(16, 86, 48, 0.62)');
    drawBiomePatch(ctx, width, height, 21, 0, 12, 9, 'rgba(16, 86, 48, 0.58)');
    drawBiomePatch(ctx, width, height, 80.5, 7.5, 8, 7, 'rgba(20, 102, 58, 0.62)');
    drawBiomePatch(ctx, width, height, 112, 0, 22, 11, 'rgba(18, 94, 54, 0.56)');

    // Topographic mountain highlights & alpine ridges painted onto satellite albedo
    for (const [mLon, mLat, mLonR, mLatR, intensity] of MOUNTAIN_BELTS) {
      drawBiomePatch(ctx, width, height, mLon, mLat, mLonR, mLatR, `rgba(118, 116, 104, ${intensity * 0.55})`);
      drawBiomePatch(ctx, width, height, mLon, mLat, mLonR * 0.45, mLatR * 0.45, `rgba(212, 222, 228, ${intensity * 0.42})`);
    }

    // Fine deterministic satellite terrain micro-texture (hills, valleys, vegetation canopy grain)
    const grainCount = canUse4K ? 9500 : 4200;
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < grainCount; i++) {
      const gx = rand() * width;
      const gy = rand() * height;
      const gr = (1.2 + rand() * 5.2) * scaleFactor;
      const bright = rand() > 0.48;
      ctx.fillStyle = bright ? 'rgba(220, 240, 225, 0.048)' : 'rgba(6, 18, 14, 0.068)';
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp country borders inside landmasses
    ctx.beginPath();
    for (const line of bordersGeo.coordinates) {
      traceRing(ctx, line, width, height);
    }
    ctx.strokeStyle = 'rgba(196, 236, 222, 0.20)';
    ctx.lineWidth = Math.max(0.75, 0.9 * scaleFactor);
    ctx.stroke();

    ctx.restore();

    // Razor-sharp coastline definition for close-up zoom clarity
    ctx.save();
    traceAllLand(ctx, landGeo, width, height);
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.30)';
    ctx.lineWidth = Math.max(0.9, 1.05 * scaleFactor);
    ctx.stroke();
    ctx.restore();
  }

  // --- 2. Roughness Map (Crisp ocean glint vs matte terrain) ---
  const auxW = canUse4K ? 2048 : 1024;
  const auxH = canUse4K ? 1024 : 512;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = auxW;
  roughCanvas.height = auxH;
  const rCtx = roughCanvas.getContext('2d');
  if (rCtx) {
    rCtx.fillStyle = 'rgb(112, 112, 112)'; // Smooth deep ocean
    rCtx.fillRect(0, 0, auxW, auxH);
    traceAllLand(rCtx, landGeo, auxW, auxH);
    rCtx.fillStyle = 'rgb(232, 232, 232)'; // Matte continental terrain
    rCtx.fill();
  }

  // --- 3. Topographic Bump Map (Elevation relief for mountains & coastlines) ---
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = auxW;
  bumpCanvas.height = auxH;
  const bCtx = bumpCanvas.getContext('2d');
  if (bCtx) {
    bCtx.fillStyle = 'rgb(18, 18, 18)'; // Sea level base
    bCtx.fillRect(0, 0, auxW, auxH);

    bCtx.save();
    traceAllLand(bCtx, landGeo, auxW, auxH);
    bCtx.fillStyle = 'rgb(84, 84, 84)'; // Continental shelf elevation
    bCtx.fill();
    bCtx.clip();

    for (const [mLon, mLat, mLonR, mLatR, intensity] of MOUNTAIN_BELTS) {
      drawBiomePatch(bCtx, auxW, auxH, mLon, mLat, mLonR, mLatR, `rgba(245, 245, 245, ${intensity})`);
    }
    bCtx.restore();
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = Math.min(16, maxAnisotropy);
  colorMap.minFilter = THREE.LinearMipmapLinearFilter;
  colorMap.magFilter = THREE.LinearFilter;
  colorMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);
  bumpMap.needsUpdate = true;

  return { colorMap, roughnessMap, bumpMap };
}

/**
 * Generates a crisp radial emerald glow texture for instanced city halos
 * (smooth glowing green beacons instead of harsh flat circles, zero post-processing overhead).
 */
export function createCityGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(74, 222, 128, 0.95)');
    grad.addColorStop(0.32, 'rgba(34, 197, 94, 0.55)');
    grad.addColorStop(0.68, 'rgba(16, 185, 129, 0.16)');
    grad.addColorStop(1.0, 'rgba(16, 185, 129, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts geographic (lat, lon) in degrees to 3D Cartesian coordinates matching Three.js SphereGeometry UV mapping.
 */
export function latLonToVector3(lat: number, lon: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  out.set(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
  return out;
}

/**
 * Converts a 3D world position / direction vector back to geographic (lat, lon) in degrees.
 */
export function vector3ToLatLon(v: THREE.Vector3): { lat: number; lon: number } {
  const r = v.length() || 1;
  const lat = Math.asin(THREE.MathUtils.clamp(v.y / r, -1, 1)) * (180 / Math.PI);
  let thetaDeg = Math.atan2(v.z, -v.x) * (180 / Math.PI);
  if (thetaDeg < 0) thetaDeg += 360;
  const lon = thetaDeg - 180;
  return { lat, lon };
}
