import * as THREE from 'three';
import { createGalleryMaterials } from './galleryMaterials';
import { createOrnateFrame, type OrnateFrameHandle } from './ornateFrame';
import { createPaintingParticleSystem, type WorldRect } from './particleSystem';
import type { PreparedArtwork } from '../utils/artworkRenderer';

export type GalleryPhase =
  | 'IDLE_BROWSER'
  | 'DISSOLVING_TO_STAGE'
  | 'FLYING_TO_STAGE'
  | 'EXHIBITING';

export interface GallerySceneCallbacks {
  onPhaseChange: (phase: GalleryPhase) => void;
  onWebGLContextLost?: () => void;
  getThumbDomRect: () => DOMRect | null;
}

// Reusable scratch math objects (zero GC in render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _clusterTarget = new THREE.Vector3(0, 0.4, 1.05);
const _clusterCurrent = new THREE.Vector3(0, 0.4, 1.05);
const _bloomPos = new THREE.Vector3(0, 0.4, 1.05);

export class GalleryScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private frame: OrnateFrameHandle;
  private particles: ReturnType<typeof createPaintingParticleSystem>;
  private materials: ReturnType<typeof createGalleryMaterials>;
  private envMap: THREE.Texture;
  private isSoftwareGl: boolean;

  private phase: GalleryPhase = 'IDLE_BROWSER';
  private exhibitedArtwork: PreparedArtwork | null = null;
  private pendingArtwork: PreparedArtwork | null = null;
  private hadPreviousCanvas = false;
  private swappedToPendingCanvas = false;
  private callbacks: GallerySceneCallbacks;

  private dissolve = 0;
  private flight = 0;
  private canvasReveal = 0;
  private particleOpacity = 0;
  private autoReleaseAfterCondense = false;
  private elapsed = 0;
  private lastTime = performance.now();
  private frameId = 0;
  private disposed = false;

  // Gentle parallax look target from hand/pointer
  private lookTargetX = 0;
  private lookTargetY = 0;
  private currentCamX = 0;
  private currentCamY = 0.42;
  private baseCamY = 0.42;
  private baseCamZ = 4.75;

  // Cached rects for active transition
  private thumbWorldRect: WorldRect = {
    center: new THREE.Vector3(0, 1.5, 0.7),
    width: 0.42,
    height: 0.32,
  };
  private stageWorldRect: WorldRect = {
    center: new THREE.Vector3(0, -0.04, 0.112),
    width: 2.0,
    height: 1.5,
  };

  private spotLight!: THREE.SpotLight;
  private goldRakingLight!: THREE.DirectionalLight;
  private wallMesh!: THREE.Mesh;

  constructor(container: HTMLElement, callbacks: GallerySceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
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
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#536C82');
    this.scene.fog = new THREE.FogExp2('#536C82', 0.032);

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 45);
    this.updateCameraFraming(width, height);

    // Bespoke museum gallery environment map (warm skylight, spotlight bounce, cerulean walls, oak floor)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = this.createMuseumEnvironmentMap(pmrem);
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 1.05;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.materials = createGalleryMaterials(maxAniso);

    this.buildGalleryRoom();
    this.buildLighting();

    this.frame = createOrnateFrame(this.materials);
    this.frame.group.position.set(0, -0.04, 0.02);
    this.scene.add(this.frame.group);

    this.particles = createPaintingParticleSystem(dpr);
    this.scene.add(this.particles.points);
    this.scene.add(this.particles.bloomMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    window.addEventListener('resize', this.handleResize);

    this.tick();
  }

  private buildGalleryRoom() {
    // Desaturated cerulean matte plaster main wall
    const wallGeo = new THREE.PlaneGeometry(24, 14);
    this.wallMesh = new THREE.Mesh(wallGeo, this.materials.wallMaterial);
    this.wallMesh.position.set(0, 1.2, 0);
    this.wallMesh.receiveShadow = true;
    this.scene.add(this.wallMesh);

    // Classical limestone dado rail & lower wainscoting paneling
    const railGeo = new THREE.BoxGeometry(24, 0.09, 0.07);
    const railMesh = new THREE.Mesh(railGeo, this.materials.dadoTrimMaterial);
    railMesh.position.set(0, -1.32, 0.035);
    railMesh.receiveShadow = true;
    this.scene.add(railMesh);

    const wainscotGeo = new THREE.PlaneGeometry(24, 2.2);
    const wainscotMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4B6378'),
      roughness: 0.88,
      metalness: 0.02,
    });
    const wainscotMesh = new THREE.Mesh(wainscotGeo, wainscotMat);
    wainscotMesh.position.set(0, -2.42, 0.015);
    wainscotMesh.receiveShadow = true;
    this.scene.add(wainscotMesh);

    // Warm oak parquet gallery floor
    const floorGeo = new THREE.PlaneGeometry(24, 14);
    const floorMesh = new THREE.Mesh(floorGeo, this.materials.floorMaterial);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -3.2, 5.5);
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);
  }

  private buildLighting() {
    // Cool museum skylight fill
    const hemi = new THREE.HemisphereLight(0xd9e6f2, 0x3b4855, 0.65);
    this.scene.add(hemi);

    // Soft ambient gallery wall wash
    const ambient = new THREE.AmbientLight(0xdbe5ee, 0.28);
    this.scene.add(ambient);

    // Primary warm museum overhead gallery spotlight casting soft shadows onto cerulean wall
    this.spotLight = new THREE.SpotLight(0xfff0d4, 24.0, 16, Math.PI / 4.2, 0.78, 1.65);
    this.spotLight.position.set(1.35, 2.85, 3.35);
    this.spotLight.target.position.set(0, -0.04, 0);
    this.spotLight.castShadow = !this.isSoftwareGl;
    this.spotLight.shadow.mapSize.set(1024, 1024);
    this.spotLight.shadow.bias = -0.0004;
    this.spotLight.shadow.normalBias = 0.02;
    this.scene.add(this.spotLight);
    this.scene.add(this.spotLight.target);

    // Dedicated gentle picture-lamp pool right above the painting
    const pictureLight = new THREE.SpotLight(0xffe6ba, 6.2, 5.5, Math.PI / 2.6, 0.85, 1.8);
    pictureLight.position.set(0, 1.35, 0.62);
    pictureLight.target.position.set(0, -0.05, 0.04);
    this.scene.add(pictureLight);
    this.scene.add(pictureLight.target);

    // Subtle cool side rim to lift carved gold frame bevels
    const rimLight = new THREE.DirectionalLight(0xc8dcf0, 0.55);
    rimLight.position.set(-3.2, 1.4, 2.5);
    this.scene.add(rimLight);

    // Warm-gold raking gallery track accent light to graze the Baroque relief & bevels
    this.goldRakingLight = new THREE.DirectionalLight(0xffe1ac, 0.58);
    this.goldRakingLight.position.set(2.8, 2.3, 2.4);
    this.scene.add(this.goldRakingLight);
  }

  /**
   * Builds a prefiltered museum gallery reflection map so burnished gold leaf reflects
   * warm ceiling skylights, track spotlight cards, oak flooring, and cerulean plaster.
   */
  private createMuseumEnvironmentMap(pmrem: THREE.PMREMGenerator): THREE.Texture {
    const envScene = new THREE.Scene();
    const disposables: Array<{ dispose: () => void }> = [];

    const addPanel = (
      w: number,
      h: number,
      colorHex: string,
      multiplier: number,
      pos: [number, number, number],
      lookAtPos?: [number, number, number]
    ) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const col = new THREE.Color(colorHex).multiplyScalar(multiplier);
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      if (lookAtPos) {
        mesh.lookAt(lookAtPos[0], lookAtPos[1], lookAtPos[2]);
      }
      envScene.add(mesh);
      disposables.push(geo, mat);
      return mesh;
    };

    // Cerulean museum room shell
    const shellGeo = new THREE.BoxGeometry(18, 12, 18);
    const shellMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#587187'),
      side: THREE.BackSide,
      toneMapped: false,
    });
    envScene.add(new THREE.Mesh(shellGeo, shellMat));
    disposables.push(shellGeo, shellMat);

    // Warm oak gallery floor + central light bounce strip
    const floor = addPanel(18, 18, '#463423', 1.0, [0, -4.2, 0]);
    floor.rotation.x = -Math.PI / 2;
    const floorBounce = addPanel(6.5, 5.0, '#785B3E', 1.15, [0, -4.16, 1.5]);
    floorBounce.rotation.x = -Math.PI / 2;

    // Warm museum diffused ceiling skylight
    const skylight = addPanel(7.6, 3.8, '#FFF0D4', 2.4, [0, 5.6, 2.0]);
    skylight.rotation.x = Math.PI / 2;

    // Upper-right gallery track spotlight softbox card
    addPanel(2.3, 2.3, '#FFE2A6', 4.4, [3.2, 4.3, 4.2], [0, 0, 0]);

    // Subtle cool left-side gallery clerestory window strip
    addPanel(1.9, 5.2, '#C8DCF0', 1.55, [-5.8, 1.4, 2.6], [0, 0, 0]);

    // Soft warm front gallery bounce behind viewer so front-facing gold bevels stay luminous
    addPanel(8.5, 3.6, '#8E7C68', 1.15, [0, 1.2, 7.4], [0, 0, 0]);

    const envTexture = pmrem.fromScene(envScene, 0.026).texture;
    for (const item of disposables) {
      item.dispose();
    }
    return envTexture;
  }

  private updateCameraFraming(width: number, height: number) {
    const aspect = Math.max(0.5, width / Math.max(1, height));
    this.camera.aspect = aspect;
    // Pull back slightly on narrower screens so frame + left info area stay balanced
    this.baseCamZ = aspect < 1.25 ? 4.75 / Math.max(0.68, aspect / 1.25) : 4.75;
    this.baseCamY = 0.42;
    this.camera.position.set(this.currentCamX, this.baseCamY, this.baseCamZ);
    this.camera.lookAt(0, this.baseCamY, 0);
    this.camera.updateProjectionMatrix();
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.updateCameraFraming(w, h);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost?.();
  };

  private setPhase(next: GalleryPhase) {
    if (this.phase !== next) {
      this.phase = next;
      this.callbacks.onPhaseChange(next);
    }
  }

  public getPhase(): GalleryPhase {
    return this.phase;
  }

  /**
   * Computes stage canvas world dimensions for a given painting aspect ratio.
   */
  private computeStageRect(aspectRatio: number): WorldRect {
    const maxW = 2.02;
    const maxH = 1.56;
    let w = maxW;
    let h = w / aspectRatio;
    if (h > maxH) {
      h = maxH;
      w = h * aspectRatio;
    }
    return {
      center: new THREE.Vector3(0, -0.04, 0.112),
      width: w,
      height: h,
    };
  }

  /**
   * Projects a DOMRect in the top 1/4 thumbnail strip onto a 3D plane in front of the wall.
   */
  private projectDomRectToWorld(rect: DOMRect | null, aspectRatio: number): WorldRect {
    const viewW = this.container.clientWidth || window.innerWidth;
    const viewH = this.container.clientHeight || window.innerHeight;
    const planeZ = 0.85;

    if (!rect || rect.width < 10 || rect.height < 10) {
      return {
        center: new THREE.Vector3(0, 1.38, planeZ),
        width: 0.48,
        height: 0.48 / aspectRatio,
      };
    }

    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;

    const projectAt = (px: number, py: number, out: THREE.Vector3) => {
      const ndcX = (px / viewW) * 2 - 1;
      const ndcY = -((py / viewH) * 2 - 1);
      _vec3A.set(ndcX, ndcY, 0.5).unproject(this.camera);
      _vec3B.copy(_vec3A).sub(this.camera.position).normalize();
      const t = (planeZ - this.camera.position.z) / _vec3B.z;
      out.copy(this.camera.position).addScaledVector(_vec3B, t);
    };

    const center = new THREE.Vector3();
    projectAt(cx, cy, center);

    const topLeft = new THREE.Vector3();
    const bottomRight = new THREE.Vector3();
    projectAt(rect.left, rect.top, topLeft);
    projectAt(rect.right, rect.bottom, bottomRight);

    return {
      center,
      width: Math.abs(bottomRight.x - topLeft.x),
      height: Math.abs(topLeft.y - bottomRight.y),
    };
  }

  /**
   * Updates the active artwork preview frame proportions cleanly when no painting is exhibited yet.
   */
  public syncSelectedArtwork(artwork: PreparedArtwork) {
    if (this.phase === 'IDLE_BROWSER') {
      this.pendingArtwork = artwork;
      const stageRect = this.computeStageRect(artwork.aspectRatio);
      this.stageWorldRect = stageRect;
      this.frame.setDimensions(stageRect.width, stageRect.height);
      this.frame.setPaintingTexture(artwork.texture);
      this.frame.setCanvasReveal(0);
    }
  }

  /**
   * Immediately mounts and displays an artwork inside the 3D frame (default initial exhibition).
   */
  public showArtworkImmediately(artwork: PreparedArtwork) {
    this.exhibitedArtwork = artwork;
    this.pendingArtwork = null;
    this.hadPreviousCanvas = false;
    this.swappedToPendingCanvas = true;
    this.stageWorldRect = this.computeStageRect(artwork.aspectRatio);
    this.frame.setDimensions(this.stageWorldRect.width, this.stageWorldRect.height);
    this.frame.setPaintingTexture(artwork.texture);
    this.dissolve = 0;
    this.flight = 0;
    this.canvasReveal = 1;
    this.particleOpacity = 0;
    this.frame.setCanvasReveal(1);
    this.setPhase('EXHIBITING');
  }

  /**
   * Begins dissolving the selected thumbnail into tiny pixel-colored particles that condense into a luminous cluster.
   * Can be triggered from IDLE_BROWSER or EXHIBITING (the new painting overwrites the previous one on completion).
   */
  public beginDissolveFromThumb(artwork: PreparedArtwork, clientX?: number, clientY?: number) {
    this.pendingArtwork = artwork;
    this.stageWorldRect = this.computeStageRect(artwork.aspectRatio);

    this.hadPreviousCanvas = this.exhibitedArtwork !== null && this.canvasReveal > 0.05;
    if (!this.hadPreviousCanvas) {
      this.frame.setDimensions(this.stageWorldRect.width, this.stageWorldRect.height);
      this.frame.setPaintingTexture(artwork.texture);
      this.frame.setCanvasReveal(0);
      this.swappedToPendingCanvas = true;
      this.canvasReveal = 0;
    } else {
      // Keep the previously exhibited painting visible until the incoming particle cluster unfolds onto the frame
      this.swappedToPendingCanvas = false;
    }

    this.thumbWorldRect = this.projectDomRectToWorld(
      this.callbacks.getThumbDomRect(),
      artwork.aspectRatio
    );

    this.dissolve = 0.05;
    this.flight = 0;
    this.particleOpacity = 1;
    this.autoReleaseAfterCondense = false;

    _clusterCurrent.copy(this.thumbWorldRect.center);
    _clusterCurrent.z = 0.95;

    if (clientX !== undefined && clientY !== undefined) {
      this.setClusterScreenPosition(clientX, clientY);
    } else {
      _clusterTarget.set(
        this.thumbWorldRect.center.x,
        THREE.MathUtils.lerp(this.thumbWorldRect.center.y, this.stageWorldRect.center.y, 0.32),
        1.05
      );
    }

    this.particles.configureTransition(artwork, this.thumbWorldRect, this.stageWorldRect, 1);
    this.setPhase('DISSOLVING_TO_STAGE');
  }

  /**
   * Releases the condensed particle cluster so particles expand outward and align into the 3D painting.
   */
  public releaseToStage() {
    this.autoReleaseAfterCondense = false;
    if (this.phase === 'DISSOLVING_TO_STAGE') {
      this.setPhase('FLYING_TO_STAGE');
    }
  }

  /**
   * Quick-launch: condenses thumbnail particles into a dense luminous orb, then unfolds into the 3D frame.
   */
  public launchDirectToStage(artwork: PreparedArtwork) {
    this.beginDissolveFromThumb(artwork);
    _clusterTarget.set(0, 0.36, 1.08);
    this.autoReleaseAfterCondense = true;
  }

  /**
   * Updates gentle parallax gaze from hand/pointer.
   */
  public setPointerOrHandParallax(normX: number, normY: number) {
    this.lookTargetX = THREE.MathUtils.clamp(normX, -1, 1) * 0.28;
    this.lookTargetY = THREE.MathUtils.clamp(normY, -1, 1) * 0.14;
  }

  /**
   * Maps screen-space hand or pointer coordinates onto the foreground particle cluster plane (z = 1.05).
   */
  public setClusterScreenPosition(clientX: number, clientY: number) {
    const viewW = this.container.clientWidth || window.innerWidth;
    const viewH = this.container.clientHeight || window.innerHeight;
    const planeZ = 1.05;

    const ndcX = (clientX / Math.max(1, viewW)) * 2 - 1;
    const ndcY = -((clientY / Math.max(1, viewH)) * 2 - 1);
    _vec3A.set(ndcX, ndcY, 0.5).unproject(this.camera);
    _vec3B.copy(_vec3A).sub(this.camera.position).normalize();
    const t = (planeZ - this.camera.position.z) / _vec3B.z;
    _vec3A.copy(this.camera.position).addScaledVector(_vec3B, t);

    _clusterTarget.set(
      THREE.MathUtils.clamp(_vec3A.x, -2.1, 2.1),
      THREE.MathUtils.clamp(_vec3A.y, -1.05, 1.45),
      planeZ
    );
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // Smooth camera parallax + subtle museum breathing
    const targetCamX = this.lookTargetX;
    const targetCamY = this.baseCamY + this.lookTargetY * 0.5;
    this.currentCamX = THREE.MathUtils.damp(this.currentCamX, targetCamX, 4.5, dt);
    this.currentCamY = THREE.MathUtils.damp(this.currentCamY, targetCamY, 4.5, dt);
    this.camera.position.set(this.currentCamX, this.currentCamY, this.baseCamZ);
    this.camera.lookAt(0, this.baseCamY - 0.04, 0);

    // Smooth hand-tracked particle cluster spring
    _clusterCurrent.x = THREE.MathUtils.damp(_clusterCurrent.x, _clusterTarget.x, 12, dt);
    _clusterCurrent.y = THREE.MathUtils.damp(_clusterCurrent.y, _clusterTarget.y, 12, dt);
    _clusterCurrent.z = THREE.MathUtils.damp(_clusterCurrent.z, _clusterTarget.z, 12, dt);

    // Advance transition state machine
    if (this.phase === 'DISSOLVING_TO_STAGE') {
      const rate = this.autoReleaseAfterCondense ? 1.85 : 1.4;
      this.dissolve = Math.min(1, this.dissolve + dt * rate);
      this.flight = 0;
      this.particleOpacity = 1;
      if (!this.hadPreviousCanvas) {
        this.canvasReveal = 0;
      }

      if (this.autoReleaseAfterCondense && this.dissolve >= 1) {
        this.autoReleaseAfterCondense = false;
        this.setPhase('FLYING_TO_STAGE');
      }
    } else if (this.phase === 'FLYING_TO_STAGE') {
      this.dissolve = Math.min(1, this.dissolve + dt * 2.4);
      this.flight = Math.min(1, this.flight + dt * 0.62);

      // If overwriting a previously displayed painting, smoothly fade it out before revealing the new one
      if (this.hadPreviousCanvas && !this.swappedToPendingCanvas) {
        const fadeOutT = THREE.MathUtils.clamp((this.flight - 0.12) / 0.46, 0, 1);
        this.canvasReveal = 1 - fadeOutT * fadeOutT * (3 - 2 * fadeOutT);
        if (this.flight >= 0.58 && this.pendingArtwork) {
          this.frame.setDimensions(this.stageWorldRect.width, this.stageWorldRect.height);
          this.frame.setPaintingTexture(this.pendingArtwork.texture);
          this.exhibitedArtwork = this.pendingArtwork;
          this.swappedToPendingCanvas = true;
          this.canvasReveal = 0;
        }
      }

      // Cross-fade solid high-res canvas seamlessly over the final 28% of unfolding
      if (this.flight > 0.72) {
        const revealT = (this.flight - 0.72) / 0.28;
        this.canvasReveal = revealT * revealT * (3 - 2 * revealT);
        this.particleOpacity = 1 - this.canvasReveal;
      } else {
        this.particleOpacity = 1;
        if (!this.hadPreviousCanvas) {
          this.canvasReveal = 0;
        }
      }

      if (this.flight >= 1) {
        if (!this.swappedToPendingCanvas && this.pendingArtwork) {
          this.frame.setDimensions(this.stageWorldRect.width, this.stageWorldRect.height);
          this.frame.setPaintingTexture(this.pendingArtwork.texture);
          this.exhibitedArtwork = this.pendingArtwork;
        }
        this.pendingArtwork = null;
        this.hadPreviousCanvas = false;
        this.swappedToPendingCanvas = true;
        this.canvasReveal = 1;
        this.particleOpacity = 0;
        this.setPhase('EXHIBITING');
      }
    } else if (this.phase === 'EXHIBITING') {
      this.canvasReveal = 1;
      this.particleOpacity = 0;
    } else {
      this.canvasReveal = 0;
      this.particleOpacity = 0;
    }

    let bloomPulse = 0;
    let bloomProgress = 0;
    if (this.phase === 'FLYING_TO_STAGE') {
      // Transient ceremonial bloom pulse: fast smooth rise as orb opens, velvety exponential fade
      const pulseWindow = 0.44;
      if (this.flight < pulseWindow) {
        bloomProgress = THREE.MathUtils.clamp(this.flight / pulseWindow, 0, 1);
        const attack = THREE.MathUtils.smoothstep(bloomProgress, 0, 0.16);
        const decay = Math.pow(1 - bloomProgress, 2.1);
        bloomPulse = attack * decay * 1.15;
      }
      _bloomPos.lerpVectors(_clusterCurrent, this.stageWorldRect.center, bloomProgress * 0.42);
    } else {
      _bloomPos.copy(_clusterCurrent);
    }

    // Subtly kiss the gilded frame edges with warm light during the ceremonial burst
    this.goldRakingLight.intensity = 0.58 + bloomPulse * 0.42;

    this.particles.bloomMesh.quaternion.copy(this.camera.quaternion);
    this.frame.setCanvasReveal(this.canvasReveal);
    this.particles.setUniforms({
      dissolve: this.dissolve,
      flight: this.flight,
      time: this.elapsed,
      opacity: this.particleOpacity,
      clusterCenter: _clusterCurrent,
      bloomPulse,
      bloomProgress,
      bloomCenter: _bloomPos,
    });

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.frame.dispose();
    this.particles.dispose();
    this.materials.dispose();
    this.envMap.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
