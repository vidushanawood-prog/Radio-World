import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createCityGlowTexture,
  createSatelliteEarthTextures,
  latLonToVector3,
  vector3ToLatLon,
} from '../three/earthTexture';
import { findNearestCity } from '../services/radioApi';
import type { CityNode } from '../types/radio';

export interface GlobeHandle {
  flyTo: (lat: number, lon: number, distance?: number) => void;
}

interface GlobeViewportProps {
  cities: CityNode[];
  activeCity: CityNode | null;
  isLocked: boolean;
  liteMode: boolean;
  isVisible: boolean;
  onCitySnap: (city: CityNode, source: 'drag' | 'tap') => void;
}

const GLOBE_RADIUS = 1.0;
const MIN_CAMERA_DIST = 1.045; // Close-up low-orbit zoom right down to cities, islands & coastlines
const MAX_CAMERA_DIST = 4.25;
const DEFAULT_CAMERA_DIST = 2.55;

// Reusable module-scoped math helpers (zero GC inside render loop)
const _dummy = new THREE.Object3D();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _up = new THREE.Vector3(0, 0, 1);
const _quat = new THREE.Quaternion();
const _color = new THREE.Color();
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const GlobeViewport = forwardRef<GlobeHandle, GlobeViewportProps>(function GlobeViewport(
  { cities, activeCity, isLocked, liteMode, isVisible, onCitySnap },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  // Refs synced with latest React props so WebGL never tears down on UI updates
  const citiesRef = useRef<CityNode[]>(cities);
  const activeCityIdRef = useRef<string | null>(activeCity?.id ?? null);
  const isLockedRef = useRef(isLocked);
  const isVisibleRef = useRef(isVisible);
  const onCitySnapRef = useRef(onCitySnap);

  citiesRef.current = cities;
  activeCityIdRef.current = activeCity?.id ?? null;
  isLockedRef.current = isLocked;
  isVisibleRef.current = isVisible;
  onCitySnapRef.current = onCitySnap;

  const engineRef = useRef<{
    requestRender: () => void;
    flyTo: (lat: number, lon: number, distance?: number) => void;
    rebuildCityDots: () => void;
    updateActiveHighlight: () => void;
    updateLockState: (locked: boolean) => void;
    updateEarthTexture: (lite: boolean) => void;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      flyTo: (lat: number, lon: number, distance?: number) => {
        engineRef.current?.flyTo(lat, lon, distance);
      },
    }),
    []
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    // Sharp retina rendering capped cleanly at 2x (1x on software WebGL)
    const getPixelRatio = (lite: boolean) =>
      isSoftwareGl ? 1 : lite ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(getPixelRatio(liteMode));
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040810');

    // Subtle studio environment map for clean ocean specular highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.32;
    pmremGenerator.dispose();

    // Tight near plane (0.004) enables smooth close-up zoom right down to islands & coastlines without clipping
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.004, 50);
    latLonToVector3(10, 79, DEFAULT_CAMERA_DIST, camera.position);
    camera.lookAt(0, 0, 0);

    // Refined orbital 3-point lighting rig (crisp daylight clarity + deep ocean contrast)
    const hemiLight = new THREE.HemisphereLight('#c8e2ff', '#10223d', 1.18);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff7eb', 1.78);
    sunLight.position.set(4.2, 2.6, 3.6);
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.65);
    rimLight.position.set(-4.0, -1.6, -3.4);
    scene.add(rimLight);

    // Crisp Starfield
    const starCount = liteMode ? 320 : 750;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 16 + Math.random() * 20;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#dce6f2',
      size: 0.075,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // High-Detail Satellite Earth Sphere (smooth curvature even at close-up zoom!)
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const maxTexSize = renderer.capabilities.maxTextureSize || 4096;
    let earthTextures = createSatelliteEarthTextures(liteMode, maxAniso, maxTexSize);
    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, liteMode ? 64 : 96, liteMode ? 48 : 64);
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTextures.colorMap,
      roughnessMap: earthTextures.roughnessMap,
      bumpMap: earthTextures.bumpMap,
      bumpScale: 0.0085,
      roughness: 1.0,
      metalness: 0.05,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    scene.add(earthMesh);

    // Refined Atmospheric Fresnel Rim Shader (sharp orbital horizon glow, zero post-processing lag)
    const atmoGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.036, 64, 48);
    const atmoMat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndotv = max(0.0, dot(vNormal, vViewDir));
          float fresnel = pow(1.0 - ndotv, 3.6);
          vec3 outerBlue = vec3(0.11, 0.58, 0.96);
          vec3 innerEmerald = vec3(0.09, 0.78, 0.56);
          vec3 col = mix(outerBlue, innerEmerald, 0.22);
          gl_FragColor = vec4(col, fresnel * 0.58);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    scene.add(atmoMesh);

    // Active city selection ring flush on globe surface (scales cleanly with zoom altitude!)
    const activeRingGeo = new THREE.RingGeometry(0.012, 0.0185, 28);
    const activeRingMat = new THREE.MeshBasicMaterial({
      color: '#4ade80',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const activeRing = new THREE.Mesh(activeRingGeo, activeRingMat);
    activeRing.visible = false;
    scene.add(activeRing);

    // Instanced glowing green city dots (#10b981 / #22c55e) with smooth radial glow sprite halos
    const glowTex = createCityGlowTexture();
    const dotGeo = new THREE.CircleGeometry(0.0068, 12);
    const dotMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
    });

    const haloGeo = new THREE.PlaneGeometry(0.032, 0.032);
    const haloMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    let dotsInstanced: THREE.InstancedMesh | null = null;
    let halosInstanced: THREE.InstancedMesh | null = null;
    const cityNormalList: THREE.Vector3[] = [];
    const cityBaseScaleList: number[] = [];
    let lastZoomScaleBucket = -1;

    // OrbitControls configured for smooth close-up zoom, pinch-to-zoom, wheel zoom & inertial damping
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableRotate = !isLockedRef.current;
    controls.enableZoom = !isLockedRef.current;
    controls.minDistance = MIN_CAMERA_DIST;
    controls.maxDistance = MAX_CAMERA_DIST;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 1.05;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };
    controls.target.set(0, 0, 0);

    // Smooth camera flight state
    let flightActive = false;
    let flightStartTime = 0;
    const flightDurationMs = 820;
    const flightStartDir = new THREE.Vector3();
    const flightEndDir = new THREE.Vector3();
    let flightStartDist = DEFAULT_CAMERA_DIST;
    let flightEndDist = DEFAULT_CAMERA_DIST;

    // On-demand render scheduler with Software-WebGL fence pacing
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let isPointerDown = false;
    let snapDebounceTimer: number | null = null;
    let lastSnappedId: string | null = null;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateSunRelativeToCamera() {
      _vecA.copy(camera.position).normalize();
      _vecB.set(-_vecA.z, 0.42, _vecA.x).normalize();
      sunLight.position.copy(_vecA).multiplyScalar(4.2).addScaledVector(_vecB, 1.65);
      rimLight.position.copy(_vecA).multiplyScalar(-3.2).addScaledVector(_vecB, -1.8);
    }

    function getAltitudeDotScale(camDist: number): number {
      const alt = Math.max(0.03, camDist - GLOBE_RADIUS);
      // Scales dots down gracefully on close-up zoom so adjacent cities separate crisply!
      return THREE.MathUtils.clamp(Math.pow(alt / 1.55, 0.72), 0.12, 1.12);
    }

    function applyDotMatrices(camDist: number) {
      const list = citiesRef.current;
      const activeId = activeCityIdRef.current;
      if (!dotsInstanced || !halosInstanced || list.length === 0) return;

      const altScale = getAltitudeDotScale(camDist);
      const surfaceOffset = Math.max(0.0007, 0.0028 * altScale);
      let activeCityObj: CityNode | null = null;

      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const normal = cityNormalList[i];
        if (!normal) continue;

        const isSelected = c.id === activeId;
        if (isSelected) activeCityObj = c;

        const baseScale = cityBaseScaleList[i] || 1;
        const scale = baseScale * altScale * (isSelected ? 1.42 : 1.0);

        _quat.setFromUnitVectors(_up, normal);
        _dummy.position.copy(normal).multiplyScalar(GLOBE_RADIUS + surfaceOffset);
        _dummy.quaternion.copy(_quat);
        _dummy.scale.setScalar(scale);
        _dummy.updateMatrix();
        dotsInstanced.setMatrixAt(i, _dummy.matrix);

        _color.set(isSelected ? '#bbf7d0' : c.stationCount >= 10 ? '#22c55e' : '#10b981');
        dotsInstanced.setColorAt(i, _color);

        _dummy.position.copy(normal).multiplyScalar(GLOBE_RADIUS + surfaceOffset * 0.65);
        _dummy.scale.setScalar(isSelected ? scale * 1.45 : scale);
        _dummy.updateMatrix();
        halosInstanced.setMatrixAt(i, _dummy.matrix);
      }

      dotsInstanced.instanceMatrix.needsUpdate = true;
      if (dotsInstanced.instanceColor) dotsInstanced.instanceColor.needsUpdate = true;
      halosInstanced.instanceMatrix.needsUpdate = true;

      if (activeCityObj) {
        latLonToVector3(activeCityObj.lat, activeCityObj.lon, GLOBE_RADIUS + surfaceOffset * 1.35, _vecA);
        _vecB.copy(_vecA).normalize();
        activeRing.position.copy(_vecA);
        activeRing.quaternion.setFromUnitVectors(_up, _vecB);
        activeRing.scale.setScalar(Math.max(0.16, altScale * 1.08));
        activeRing.visible = true;
      } else {
        activeRing.visible = false;
      }
    }

    function requestRender() {
      if (disposed || !isVisibleRef.current) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        let needsFollowUpFrame = false;

        if (flightActive) {
          const elapsed = performance.now() - flightStartTime;
          const tRaw = Math.min(1, elapsed / flightDurationMs);
          const t = 1 - Math.pow(1 - tRaw, 3);

          _vecA.copy(flightStartDir).lerp(flightEndDir, t).normalize();
          const dist = THREE.MathUtils.lerp(flightStartDist, flightEndDist, t);
          camera.position.copy(_vecA).multiplyScalar(dist);
          camera.lookAt(0, 0, 0);
          controls.update();

          if (tRaw >= 1) {
            flightActive = false;
          } else {
            needsFollowUpFrame = true;
          }
        } else {
          const prevHash = camera.position.x + camera.position.y * 2 + camera.position.z * 3;
          controls.update();
          const nextHash = camera.position.x + camera.position.y * 2 + camera.position.z * 3;
          if (!isSoftwareGl && Math.abs(nextHash - prevHash) > 1e-6) {
            needsFollowUpFrame = true;
          }
        }

        // Smooth altitude-adaptive rotation & zoom sensitivity (silky exact panning at close-up zoom!)
        const camDist = camera.position.length();
        const alt = Math.max(0.03, camDist - GLOBE_RADIUS);
        controls.rotateSpeed = THREE.MathUtils.clamp(alt * 0.44, 0.042, 0.72);
        controls.zoomSpeed = THREE.MathUtils.clamp(0.55 + alt * 0.35, 0.55, 1.25);

        // Quantized altitude bucket check so we only refresh instanced matrices when zoom changes noticeably
        const zoomBucket = Math.round(Math.log(alt + 0.02) * 18);
        if (zoomBucket !== lastZoomScaleBucket) {
          lastZoomScaleBucket = zoomBucket;
          applyDotMatrices(camDist);
        }

        updateSunRelativeToCamera();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || needsFollowUpFrame)) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    function detectCenterReticleCity() {
      const list = citiesRef.current;
      if (list.length === 0) return;

      const { lat, lon } = vector3ToLatLon(camera.position);
      const { city, distanceDeg } = findNearestCity(lat, lon, list);
      if (!city) return;

      const alt = Math.max(0.03, camera.position.length() - GLOBE_RADIUS);
      // Tighten snap radius proportionally when zoomed right down to islands/cities
      const maxSnapDeg = THREE.MathUtils.clamp(alt * 5.2, 0.42, 8.5);
      if (distanceDeg <= maxSnapDeg && city.id !== lastSnappedId) {
        lastSnappedId = city.id;
        onCitySnapRef.current(city, 'drag');
      }
    }

    function scheduleSnapCheck() {
      if (snapDebounceTimer !== null) {
        window.clearTimeout(snapDebounceTimer);
      }
      snapDebounceTimer = window.setTimeout(() => {
        snapDebounceTimer = null;
        if (!flightActive && !isPointerDown) {
          detectCenterReticleCity();
        }
      }, 105);
    }

    function updateActiveHighlight() {
      applyDotMatrices(camera.position.length());
      requestRender();
    }

    function rebuildCityDots() {
      if (dotsInstanced) {
        scene.remove(dotsInstanced);
        dotsInstanced.dispose();
        dotsInstanced = null;
      }
      if (halosInstanced) {
        scene.remove(halosInstanced);
        halosInstanced.dispose();
        halosInstanced = null;
      }
      cityNormalList.length = 0;
      cityBaseScaleList.length = 0;

      const list = citiesRef.current;
      if (list.length === 0) {
        activeRing.visible = false;
        requestRender();
        return;
      }

      dotsInstanced = new THREE.InstancedMesh(dotGeo, dotMat, list.length);
      halosInstanced = new THREE.InstancedMesh(haloGeo, haloMat, list.length);
      dotsInstanced.frustumCulled = false;
      halosInstanced.frustumCulled = false;

      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const normal = latLonToVector3(c.lat, c.lon, 1.0, new THREE.Vector3()).normalize();
        cityNormalList.push(normal);
        const baseScale = THREE.MathUtils.clamp(0.72 + Math.log2(c.stationCount + 1) * 0.22, 0.8, 1.85);
        cityBaseScaleList.push(baseScale);
      }

      scene.add(halosInstanced);
      scene.add(dotsInstanced);
      lastZoomScaleBucket = -1;
      applyDotMatrices(camera.position.length());
      requestRender();
    }

    function flyTo(lat: number, lon: number, targetDistance?: number) {
      flightStartDir.copy(camera.position).normalize();
      latLonToVector3(lat, lon, 1.0, flightEndDir).normalize();
      flightStartDist = camera.position.length();
      flightEndDist = THREE.MathUtils.clamp(
        targetDistance ?? THREE.MathUtils.clamp(flightStartDist, 1.38, 2.25),
        MIN_CAMERA_DIST,
        MAX_CAMERA_DIST
      );
      flightStartTime = performance.now();
      flightActive = true;
      requestRender();
    }

    // OrbitControls events
    const onControlStart = () => {
      flightActive = false;
      isPointerDown = true;
      requestRender();
    };

    const onControlChange = () => {
      requestRender();
      if (!flightActive) {
        scheduleSnapCheck();
      }
    };

    const onControlEnd = () => {
      isPointerDown = false;
      if (!flightActive) {
        detectCenterReticleCity();
      }
    };

    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);
    controls.addEventListener('end', onControlEnd);

    // Tap & Double-Tap / Double-Click Zoom-On-City interaction
    let downX = 0;
    let downY = 0;
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved > 8 || isLockedRef.current) return;

      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);

      const earthHits = _raycaster.intersectObject(earthMesh, false);
      if (earthHits.length === 0) return;

      const now = performance.now();
      const isDoubleTap =
        now - lastTapTime < 340 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 36;
      lastTapTime = now;
      lastTapX = e.clientX;
      lastTapY = e.clientY;

      const hitPoint = earthHits[0].point;
      const { lat, lon } = vector3ToLatLon(hitPoint);
      const currentDist = camera.position.length();
      const alt = Math.max(0.03, currentDist - GLOBE_RADIUS);
      const pickRadiusDeg = THREE.MathUtils.clamp(alt * 5.8, 0.75, 9.0);
      const { city, distanceDeg } = findNearestCity(lat, lon, citiesRef.current);

      if (isDoubleTap) {
        // Double-tap / double-click zooms smoothly right down onto the city or coastline!
        const nextDist = Math.max(MIN_CAMERA_DIST + 0.02, GLOBE_RADIUS + alt * 0.44);
        if (city && distanceDeg <= pickRadiusDeg) {
          lastSnappedId = city.id;
          flyTo(city.lat, city.lon, nextDist);
          onCitySnapRef.current(city, 'tap');
        } else {
          flyTo(lat, lon, nextDist);
        }
        return;
      }

      if (city && distanceDeg <= pickRadiusDeg) {
        lastSnappedId = city.id;
        // Gently bring closer if currently far out, or preserve close-up zoom
        const targetDist = currentDist > 2.15 ? 1.85 : currentDist;
        flyTo(city.lat, city.lon, targetDist);
        onCitySnapRef.current(city, 'tap');
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, entry.contentRect.width);
        const h = Math.max(1, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    engineRef.current = {
      requestRender,
      flyTo,
      rebuildCityDots,
      updateActiveHighlight,
      updateLockState: (locked: boolean) => {
        controls.enableRotate = !locked;
        controls.enableZoom = !locked;
      },
      updateEarthTexture: (lite: boolean) => {
        renderer.setPixelRatio(getPixelRatio(lite));
        const nextTex = createSatelliteEarthTextures(lite, maxAniso, maxTexSize);
        const oldColor = earthTextures.colorMap;
        const oldRough = earthTextures.roughnessMap;
        const oldBump = earthTextures.bumpMap;
        earthTextures = nextTex;
        earthMat.map = nextTex.colorMap;
        earthMat.roughnessMap = nextTex.roughnessMap;
        earthMat.bumpMap = nextTex.bumpMap;
        earthMat.needsUpdate = true;
        oldColor.dispose();
        oldRough.dispose();
        oldBump.dispose();
        requestRender();
      },
    };

    rebuildCityDots();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (snapDebounceTimer !== null) clearTimeout(snapDebounceTimer);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.removeEventListener('end', onControlEnd);
      controls.dispose();

      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      if (dotsInstanced) dotsInstanced.dispose();
      if (halosInstanced) halosInstanced.dispose();
      dotGeo.dispose();
      dotMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      glowTex.dispose();
      activeRingGeo.dispose();
      activeRingMat.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      earthTextures.colorMap.dispose();
      earthTextures.roughnessMap.dispose();
      earthTextures.bumpMap.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      envRT.dispose();
      renderer.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.rebuildCityDots();
  }, [cities]);

  useEffect(() => {
    engineRef.current?.updateActiveHighlight();
  }, [activeCity?.id]);

  useEffect(() => {
    engineRef.current?.updateLockState(isLocked);
  }, [isLocked]);

  const prevLiteRef = useRef(liteMode);
  useEffect(() => {
    if (prevLiteRef.current !== liteMode) {
      prevLiteRef.current = liteMode;
      engineRef.current?.updateEarthTexture(liteMode);
    }
  }, [liteMode]);

  useEffect(() => {
    if (isVisible) {
      engineRef.current?.requestRender();
    }
  }, [isVisible]);

  return (
    <div className="relative w-full h-full bg-[#040810] overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060b14] px-6 text-center">
          <div className="w-20 h-20 rounded-full border border-emerald-500/30 bg-emerald-950/30 flex items-center justify-center mb-4">
            <span className="text-2xl text-emerald-400">⊙</span>
          </div>
          <h2 className="text-base font-semibold text-white">3D Globe Unavailable</h2>
          <p className="text-sm text-slate-400 mt-1 max-w-xs">
            WebGL could not start on this device. You can still browse, search, and play all global radio stations from the tabs below.
          </p>
        </div>
      )}
    </div>
  );
});
