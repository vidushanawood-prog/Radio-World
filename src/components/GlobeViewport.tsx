import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSatelliteEarthTextures, latLonToVector3, vector3ToLatLon } from '../three/earthTexture';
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
const DEFAULT_CAMERA_DIST = 2.68;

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

  // Imperative bridge refs into the mounted Three.js engine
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

  // Mount Three.js scene once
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
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl || liteMode ? 1 : Math.min(window.devicePixelRatio, 1.75));
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050a12');

    // Subtle studio environment map for clean ocean specular highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.35;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    // Start centered on South Asia / Indian Ocean / Europe-Asia crossroads (near Sri Lanka)
    latLonToVector3(14, 78, DEFAULT_CAMERA_DIST, camera.position);
    camera.lookAt(0, 0, 0);

    // Balanced orbital 3-point lighting rig (warm sun key + cool space fill + rim)
    const hemiLight = new THREE.HemisphereLight('#b8d8ff', '#162844', 1.15);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff5e4', 1.65);
    sunLight.position.set(4.5, 2.8, 3.8);
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.55);
    rimLight.position.set(-4.0, -1.8, -3.5);
    scene.add(rimLight);

    // Lightweight Starfield
    const starCount = liteMode ? 280 : 620;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 18 + Math.random() * 24;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#cbd5e1',
      size: 0.085,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Satellite Earth Sphere
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    let earthTextures = createSatelliteEarthTextures(liteMode, maxAniso);
    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, liteMode ? 48 : 64, liteMode ? 36 : 48);
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTextures.colorMap,
      roughnessMap: earthTextures.roughnessMap,
      roughness: 1.0,
      metalness: 0.06,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    scene.add(earthMesh);

    // Atmospheric Fresnel Glow Shell (custom lightweight shader, 1 draw call)
    const atmoGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.045, 48, 32);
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
          float fresnel = pow(1.0 - max(0.0, dot(vNormal, vViewDir)), 3.2);
          vec3 col = mix(vec3(0.08, 0.56, 0.85), vec3(0.12, 0.82, 0.56), 0.25);
          gl_FragColor = vec4(col, fresnel * 0.52);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    scene.add(atmoMesh);

    // Active city selection ring flush on globe surface
    const activeRingGeo = new THREE.RingGeometry(0.016, 0.025, 24);
    const activeRingMat = new THREE.MeshBasicMaterial({
      color: '#4ade80',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const activeRing = new THREE.Mesh(activeRingGeo, activeRingMat);
    activeRing.visible = false;
    scene.add(activeRing);

    // InstancedMesh holders for glowing green city nodes (2 draw calls total for all cities!)
    const dotGeo = new THREE.CircleGeometry(0.0085, 10);
    const dotMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
    });

    const haloGeo = new THREE.CircleGeometry(0.019, 10);
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#10b981',
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    let dotsInstanced: THREE.InstancedMesh | null = null;
    let halosInstanced: THREE.InstancedMesh | null = null;
    const cityNormalList: THREE.Vector3[] = [];

    // OrbitControls tuned for smooth mobile touch & desktop drag
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableRotate = !isLockedRef.current;
    controls.enableZoom = true;
    controls.minDistance = 1.28;
    controls.maxDistance = 4.4;
    controls.rotateSpeed = 0.62;
    controls.zoomSpeed = 0.85;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.085;
    controls.target.set(0, 0, 0);

    // Smooth camera flight state
    let flightActive = false;
    let flightStartTime = 0;
    const flightDurationMs = 950;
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
      // Keep Earth brightly lit from the viewer's orbital vantage with gentle side-key depth
      _vecA.copy(camera.position).normalize();
      _vecB.set(-_vecA.z, 0.45, _vecA.x).normalize();
      sunLight.position.copy(_vecA).multiplyScalar(4.2).addScaledVector(_vecB, 1.8);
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
          // Smooth cubic ease-out
          const t = 1 - Math.pow(1 - tRaw, 3);

          // Spherical interpolation on direction vector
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
          const prevLen = camera.position.x + camera.position.y * 2 + camera.position.z * 3;
          controls.update();
          const nextLen = camera.position.x + camera.position.y * 2 + camera.position.z * 3;
          if (!isSoftwareGl && Math.abs(nextLen - prevLen) > 1e-5) {
            needsFollowUpFrame = true;
          }
        }

        // Scale rotate speed gently with zoom level so close-up city picking feels effortless
        const camDist = camera.position.length();
        const zoomFactor = THREE.MathUtils.clamp((camDist - 1.2) / 2.0, 0.22, 0.82);
        controls.rotateSpeed = zoomFactor;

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

      const camDist = camera.position.length();
      const maxSnapDeg = THREE.MathUtils.clamp((camDist - 1.15) * 4.8, 2.5, 11.5);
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
      }, 110);
    }

    function updateActiveHighlight() {
      const list = citiesRef.current;
      const activeId = activeCityIdRef.current;
      if (!dotsInstanced || !halosInstanced) return;

      let activeCityObj: CityNode | null = null;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const isSelected = c.id === activeId;
        if (isSelected) activeCityObj = c;

        const baseScale = THREE.MathUtils.clamp(0.75 + Math.log2(c.stationCount + 1) * 0.24, 0.85, 1.85);
        const scale = isSelected ? baseScale * 1.48 : baseScale;

        const normal = cityNormalList[i];
        if (!normal) continue;

        _quat.setFromUnitVectors(_up, normal);
        _dummy.position.copy(normal).multiplyScalar(GLOBE_RADIUS + 0.0045);
        _dummy.quaternion.copy(_quat);
        _dummy.scale.setScalar(scale);
        _dummy.updateMatrix();
        dotsInstanced.setMatrixAt(i, _dummy.matrix);

        _color.set(isSelected ? '#bbf7d0' : c.stationCount >= 8 ? '#22c55e' : '#10b981');
        dotsInstanced.setColorAt(i, _color);

        _dummy.position.copy(normal).multiplyScalar(GLOBE_RADIUS + 0.003);
        _dummy.scale.setScalar(isSelected ? scale * 1.35 : scale);
        _dummy.updateMatrix();
        halosInstanced.setMatrixAt(i, _dummy.matrix);
      }

      dotsInstanced.instanceMatrix.needsUpdate = true;
      if (dotsInstanced.instanceColor) dotsInstanced.instanceColor.needsUpdate = true;
      halosInstanced.instanceMatrix.needsUpdate = true;

      if (activeCityObj) {
        latLonToVector3(activeCityObj.lat, activeCityObj.lon, GLOBE_RADIUS + 0.006, _vecA);
        _vecB.copy(_vecA).normalize();
        activeRing.position.copy(_vecA);
        activeRing.quaternion.setFromUnitVectors(_up, _vecB);
        activeRing.visible = true;
      } else {
        activeRing.visible = false;
      }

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
      }

      scene.add(halosInstanced);
      scene.add(dotsInstanced);
      updateActiveHighlight();
    }

    function flyTo(lat: number, lon: number, targetDistance?: number) {
      flightStartDir.copy(camera.position).normalize();
      latLonToVector3(lat, lon, 1.0, flightEndDir).normalize();
      flightStartDist = camera.position.length();
      flightEndDist = targetDistance ?? THREE.MathUtils.clamp(flightStartDist, 1.85, 2.45);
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

    // Direct tap/click on a glowing city dot -> fly smoothly & tune!
    let downX = 0;
    let downY = 0;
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

      const hitPoint = earthHits[0].point;
      const { lat, lon } = vector3ToLatLon(hitPoint);
      const { city, distanceDeg } = findNearestCity(lat, lon, citiesRef.current);
      if (city && distanceDeg < 9) {
        lastSnappedId = city.id;
        flyTo(city.lat, city.lon, Math.min(camera.position.length(), 2.2));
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

    // Expose live updaters to React effect hooks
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
        renderer.setPixelRatio(isSoftwareGl || lite ? 1 : Math.min(window.devicePixelRatio, 1.75));
        const nextTex = createSatelliteEarthTextures(lite, maxAniso);
        const oldColor = earthTextures.colorMap;
        const oldRough = earthTextures.roughnessMap;
        earthTextures = nextTex;
        earthMat.map = nextTex.colorMap;
        earthMat.roughnessMap = nextTex.roughnessMap;
        earthMat.needsUpdate = true;
        oldColor.dispose();
        oldRough.dispose();
        requestRender();
      },
    };

    // Initial dots build & first render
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
      activeRingGeo.dispose();
      activeRingMat.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      earthTextures.colorMap.dispose();
      earthTextures.roughnessMap.dispose();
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

  // Sync city dots when cities list changes
  useEffect(() => {
    engineRef.current?.rebuildCityDots();
  }, [cities]);

  // Sync active city highlight ring when selection changes
  useEffect(() => {
    engineRef.current?.updateActiveHighlight();
  }, [activeCity?.id]);

  // Sync lock state
  useEffect(() => {
    engineRef.current?.updateLockState(isLocked);
  }, [isLocked]);

  // Sync lite globe mode texture resolution dynamically without remounting WebGL
  const prevLiteRef = useRef(liteMode);
  useEffect(() => {
    if (prevLiteRef.current !== liteMode) {
      prevLiteRef.current = liteMode;
      engineRef.current?.updateEarthTexture(liteMode);
    }
  }, [liteMode]);

  // Trigger clean repaint when returning to Explore tab
  useEffect(() => {
    if (isVisible) {
      engineRef.current?.requestRender();
    }
  }, [isVisible]);

  return (
    <div className="relative w-full h-full bg-[#050a12] overflow-hidden select-none">
      {/* Isolated WebGL canvas mount */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Graceful fallback if WebGL is unavailable */}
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
