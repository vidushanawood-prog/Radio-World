import * as THREE from 'three';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-110m.json';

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

function drawDesertBelt(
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
  const grad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface EarthTextureBundle {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates geographically accurate procedural satellite Earth color + roughness textures
 * using bundled world-atlas TopoJSON data. Zero external image dependencies, zero 404s.
 */
export function createSatelliteEarthTextures(liteMode: boolean, maxAnisotropy: number): EarthTextureBundle {
  const width = liteMode ? 1024 : 2048;
  const height = liteMode ? 512 : 1024;

  const topology = countriesAtlas as unknown as Topology<{
    countries: GeometryCollection;
    land: GeometryCollection;
  }>;
  const landGeo = feature(topology, topology.objects.land) as unknown as GeoFeatureCollection;
  const bordersGeo = mesh(topology, topology.objects.countries, (a, b) => a !== b) as unknown as GeoMultiLineString;

  // --- 1. Color Albedo Canvas ---
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d');

  if (ctx) {
    // Deep orbital bathymetry ocean gradient
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0.0, '#10283f');
    oceanGrad.addColorStop(0.14, '#09203a');
    oceanGrad.addColorStop(0.5, '#0b2948');
    oceanGrad.addColorStop(0.86, '#09203a');
    oceanGrad.addColorStop(1.0, '#10283f');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle ocean trench / current shading
    drawDesertBelt(ctx, width, height, -35, 18, 55, 28, 'rgba(14, 62, 102, 0.28)');
    drawDesertBelt(ctx, width, height, 160, -10, 70, 35, 'rgba(13, 56, 94, 0.26)');
    drawDesertBelt(ctx, width, height, 75, -18, 42, 26, 'rgba(16, 68, 108, 0.25)');

    // Faint latitude/longitude graticule
    ctx.strokeStyle = 'rgba(148, 197, 235, 0.065)';
    ctx.lineWidth = liteMode ? 0.75 : 1;
    for (let lon = -150; lon <= 180; lon += 30) {
      const x = projectLon(lon, width);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = projectLat(lat, height);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Coastal continental shelf glow (under landmasses)
    ctx.save();
    traceAllLand(ctx, landGeo, width, height);
    ctx.strokeStyle = 'rgba(20, 120, 145, 0.34)';
    ctx.lineWidth = liteMode ? 4.5 : 8;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(34, 158, 175, 0.25)';
    ctx.lineWidth = liteMode ? 2 : 3.5;
    ctx.stroke();
    ctx.restore();

    // Clipped natural satellite biome shading on landmasses
    ctx.save();
    traceAllLand(ctx, landGeo, width, height);
    ctx.clip();

    const landGrad = ctx.createLinearGradient(0, 0, 0, height);
    landGrad.addColorStop(0.0, '#c8d6e0');   // Arctic ice
    landGrad.addColorStop(0.09, '#859ca8');  // Sub-arctic tundra
    landGrad.addColorStop(0.18, '#284a36');  // Boreal forest
    landGrad.addColorStop(0.32, '#345c3b');  // Northern temperate
    landGrad.addColorStop(0.44, '#245736');  // Subtropical / tropical transition
    landGrad.addColorStop(0.50, '#1e5232');  // Equatorial rainforest
    landGrad.addColorStop(0.60, '#2d5839');  // Southern tropics
    landGrad.addColorStop(0.74, '#3e593e');  // Southern temperate
    landGrad.addColorStop(0.87, '#99aebc');  // Antarctic margin
    landGrad.addColorStop(1.0, '#d2dfe8');   // Antarctic ice sheet
    ctx.fillStyle = landGrad;
    ctx.fillRect(0, 0, width, height);

    // Realistic regional arid/desert & highland satellite color accents
    drawDesertBelt(ctx, width, height, 13, 23, 28, 12, 'rgba(154, 134, 92, 0.72)');   // Sahara
    drawDesertBelt(ctx, width, height, 46, 23, 14, 10, 'rgba(150, 128, 88, 0.7)');    // Arabian Peninsula
    drawDesertBelt(ctx, width, height, 68, 41, 18, 11, 'rgba(136, 123, 89, 0.56)');   // Central Asia / Gobi
    drawDesertBelt(ctx, width, height, 100, 42, 16, 8, 'rgba(132, 121, 90, 0.52)');   // Gobi / Tibetan Plateau
    drawDesertBelt(ctx, width, height, 133, -24, 19, 10, 'rgba(156, 116, 78, 0.68)'); // Australian Outback
    drawDesertBelt(ctx, width, height, -110, 34, 14, 11, 'rgba(134, 118, 86, 0.54)'); // US Southwest / Sonora
    drawDesertBelt(ctx, width, height, -69, -22, 8, 14, 'rgba(128, 114, 88, 0.48)');  // Andes / Atacama
    drawDesertBelt(ctx, width, height, 19, -25, 10, 9, 'rgba(138, 124, 88, 0.48)');   // Kalahari / Namib
    drawDesertBelt(ctx, width, height, -42, 72, 20, 11, 'rgba(205, 219, 230, 0.78)'); // Greenland Ice Sheet

    // Equatorial lush rainforest boosts (Amazon, Congo, Sri Lanka & SE Asia)
    drawDesertBelt(ctx, width, height, -61, -4, 16, 10, 'rgba(22, 89, 52, 0.55)');
    drawDesertBelt(ctx, width, height, 21, 0, 12, 9, 'rgba(22, 89, 52, 0.52)');
    drawDesertBelt(ctx, width, height, 80, 7, 10, 8, 'rgba(25, 105, 62, 0.55)');
    drawDesertBelt(ctx, width, height, 112, 0, 20, 11, 'rgba(24, 96, 56, 0.5)');

    // Subtle organic terrain micro-grain for satellite texture realism
    const grainCount = liteMode ? 1800 : 4200;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < grainCount; i++) {
      const gx = rand() * width;
      const gy = rand() * height;
      const gr = (liteMode ? 1.5 : 2.8) + rand() * (liteMode ? 5 : 9);
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(215, 235, 220, 0.045)' : 'rgba(8, 22, 18, 0.06)';
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle country border lines inside landmasses
    ctx.beginPath();
    for (const line of bordersGeo.coordinates) {
      traceRing(ctx, line, width, height);
    }
    ctx.strokeStyle = 'rgba(180, 224, 210, 0.16)';
    ctx.lineWidth = liteMode ? 0.65 : 1.0;
    ctx.stroke();

    ctx.restore();

    // Crisp coastline edge highlight
    ctx.save();
    traceAllLand(ctx, landGeo, width, height);
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.22)';
    ctx.lineWidth = liteMode ? 0.8 : 1.15;
    ctx.stroke();
    ctx.restore();
  }

  // --- 2. Roughness Map (Smooth glossy oceans, matte terrain) ---
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = liteMode ? 512 : 1024;
  roughCanvas.height = liteMode ? 256 : 512;
  const rCtx = roughCanvas.getContext('2d');
  if (rCtx) {
    // Ocean roughness (~0.48 -> rgb 122)
    rCtx.fillStyle = 'rgb(122, 122, 122)';
    rCtx.fillRect(0, 0, roughCanvas.width, roughCanvas.height);

    // Land roughness (~0.90 -> rgb 230)
    traceAllLand(rCtx, landGeo, roughCanvas.width, roughCanvas.height);
    rCtx.fillStyle = 'rgb(230, 230, 230)';
    rCtx.fill();
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);
  colorMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = Math.min(4, maxAnisotropy);
  roughnessMap.needsUpdate = true;

  return { colorMap, roughnessMap };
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
