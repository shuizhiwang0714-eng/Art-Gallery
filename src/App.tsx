import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArtworkInfoPanel } from './components/ArtworkInfoPanel';
import { GestureDock } from './components/GestureDock';
import { ThumbnailStrip } from './components/ThumbnailStrip';
import { GallerySoundscape } from './audio/GallerySoundscape';
import { CuratorialNarrator } from './audio/CuratorialNarrator';
import { ARTWORKS } from './data/artworks';
import { type HandPose, useHandGesture } from './hooks/useHandGesture';
import { type GalleryPhase, GalleryScene } from './three/GalleryScene';
import { type PreparedArtwork, prepareArtwork } from './utils/artworkRenderer';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<GalleryScene | null>(null);
  const soundscapeRef = useRef<GallerySoundscape | null>(null);
  const narratorRef = useRef<CuratorialNarrator | null>(null);
  const centeredThumbRef = useRef<HTMLDivElement | null>(null);
  const handCursorRef = useRef<HTMLDivElement | null>(null);
  const infoScrollRef = useRef<HTMLDivElement | null>(null);

  const preparedMapRef = useRef<Map<string, PreparedArtwork>>(new Map());
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<GalleryPhase>('IDLE_BROWSER');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [exhibitedIndex, setExhibitedIndex] = useState<number>(0);
  const [scrollIndex, setScrollIndex] = useState<number>(0);
  const [infoVisible, setInfoVisible] = useState<boolean>(false);
  const [isNarrating, setIsNarrating] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [webglFallback, setWebglFallback] = useState<boolean>(false);

  // Continuous scroll physics refs
  const targetScrollRef = useRef<number>(0);
  const currentScrollRef = useRef<number>(0);
  const isManualDraggingRef = useRef<boolean>(false);
  const selectedIndexRef = useRef<number>(0);
  const pendingExhibitIndexRef = useRef<number>(0);
  const exhibitedIndexRef = useRef<number>(0);
  const phaseRef = useRef<GalleryPhase>('IDLE_BROWSER');
  const infoVisibleRef = useRef<boolean>(false);
  const infoScrollVelocityRef = useRef<number>(0);
  const lastPinchToggleRef = useRef<number>(0);

  infoVisibleRef.current = infoVisible;
  exhibitedIndexRef.current = exhibitedIndex;

  // Mount atmospheric museum soundscape & curatorial narrator
  useEffect(() => {
    const soundscape = new GallerySoundscape();
    soundscapeRef.current = soundscape;

    const narrator = new CuratorialNarrator({
      onSpeakingChange: (speaking) => {
        setIsNarrating(speaking);
        soundscapeRef.current?.setNarrationDucking(speaking);
      },
    });
    narratorRef.current = narrator;

    const unlock = () => {
      if (soundscape.getEnabled()) {
        void soundscape.ensureStarted().then((started) => {
          if (started) {
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
          }
        });
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      narrator.dispose();
      narratorRef.current = null;
      soundscape.dispose();
      soundscapeRef.current = null;
    };
  }, []);

  // Dynamically fade museum echoes and meditative classical music based on GalleryPhase
  useEffect(() => {
    soundscapeRef.current?.setPhase(phase, infoVisible);
  }, [phase, infoVisible]);

  // Stop active voice narration if the guide closes, phase leaves EXHIBITING, or artwork changes
  useEffect(() => {
    if (!infoVisible || phase !== 'EXHIBITING') {
      narratorRef.current?.stop();
      return;
    }
    return () => {
      narratorRef.current?.stop();
    };
  }, [infoVisible, phase, exhibitedIndex]);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundscapeRef.current?.setEnabled(next);
      return next;
    });
  }, []);

  const syncSelectedToScene = useCallback((idx: number) => {
    const art = ARTWORKS[idx];
    const prep = preparedMapRef.current.get(art.id);
    if (prep && sceneRef.current) {
      sceneRef.current.syncSelectedArtwork(prep);
    }
  }, []);

  const handlePoseTransition = useCallback((prev: HandPose, next: HandPose) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const currentPhase = scene.getPhase();

    if (next === 'CLOSED_FIST') {
      const hx = handLiveRef.current.handX * window.innerWidth;
      const hy = handLiveRef.current.handY * window.innerHeight;
      if (currentPhase === 'IDLE_BROWSER' || currentPhase === 'EXHIBITING') {
        const idx = selectedIndexRef.current;
        const art = ARTWORKS[idx];
        const prep = preparedMapRef.current.get(art.id);
        if (prep) {
          pendingExhibitIndexRef.current = idx;
          setInfoVisible(false);
          scene.beginDissolveFromThumb(prep, hx, hy);
        }
      }
    } else if (prev === 'CLOSED_FIST') {
      if (currentPhase === 'DISSOLVING_TO_STAGE') {
        scene.releaseToStage();
      }
    }
  }, []);

  const handlePinchHold = useCallback(() => {
    if (phaseRef.current !== 'EXHIBITING') return;
    const now = performance.now();
    if (!infoVisibleRef.current) {
      lastPinchToggleRef.current = now;
      setInfoVisible(true);
    } else if (now - lastPinchToggleRef.current > 1100) {
      lastPinchToggleRef.current = now;
      setInfoVisible(false);
    }
  }, []);

  const handleMouthOpen = useCallback(() => {
    if (phaseRef.current !== 'EXHIBITING' || !infoVisibleRef.current) return;
    const narrator = narratorRef.current;
    if (!narrator || narrator.isSpeaking()) return;
    const art = ARTWORKS[exhibitedIndexRef.current] ?? ARTWORKS[0];
    narrator.speakArtwork(art);
  }, []);

  const handleToggleNarration = useCallback(() => {
    const narrator = narratorRef.current;
    if (!narrator) return;
    if (narrator.isSpeaking()) {
      narrator.stop();
    } else if (phaseRef.current === 'EXHIBITING' && infoVisibleRef.current) {
      const art = ARTWORKS[exhibitedIndexRef.current] ?? ARTWORKS[0];
      narrator.speakArtwork(art);
    }
  }, []);

  const {
    state: gestureState,
    liveRef: handLiveRef,
    videoRef,
    overlayCanvasRef,
    startCamera,
    stopCamera,
  } = useHandGesture({
    onPoseTransition: handlePoseTransition,
    onPinchHold: handlePinchHold,
    enableMouthDetection: infoVisible && phase === 'EXHIBITING',
    onMouthOpen: handleMouthOpen,
  });

  // Mount Three.js gallery scene once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const scene = new GalleryScene(container, {
      onPhaseChange: (nextPhase) => {
        phaseRef.current = nextPhase;
        setPhase(nextPhase);
        if (nextPhase === 'EXHIBITING') {
          setExhibitedIndex(pendingExhibitIndexRef.current);
        } else {
          setInfoVisible(false);
        }
      },
      onWebGLContextLost: () => setWebglFallback(true),
      getThumbDomRect: () => centeredThumbRef.current?.getBoundingClientRect() ?? null,
    });
    sceneRef.current = scene;

    // Preload all curated artworks & mount the first painting immediately on load
    let firstLoaded = false;
    ARTWORKS.forEach((art, idx) => {
      prepareArtwork(art, 4, idx).then((prep) => {
        preparedMapRef.current.set(art.id, prep);
        setThumbnails((prev) => ({ ...prev, [art.id]: prep.thumbnailUrl }));

        if (idx === 0 && !firstLoaded) {
          firstLoaded = true;
          if (sceneRef.current && sceneRef.current.getPhase() === 'IDLE_BROWSER') {
            pendingExhibitIndexRef.current = 0;
            setExhibitedIndex(0);
            sceneRef.current.showArtworkImmediately(prep);
          }
        }
      });
    });

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Continuous 60fps loop for thumbnail strip spring physics & hand-swipe browsing
  useEffect(() => {
    let raf = 0;
    let lastT = performance.now();

    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;

      const hand = handLiveRef.current;
      const curPhase = phaseRef.current;

      if (hand.cameraActive && hand.pose !== 'NONE') {
        // Subtle museum perspective parallax from hand position
        sceneRef.current?.setPointerOrHandParallax(
          (hand.handX - 0.5) * 1.4,
          (0.5 - hand.handY) * 1.2
        );

        // While fist is closed, condensed particle orb follows the user's hand in real time
        if (hand.pose === 'CLOSED_FIST' && curPhase === 'DISSOLVING_TO_STAGE') {
          sceneRef.current?.setClusterScreenPosition(
            hand.handX * window.innerWidth,
            hand.handY * window.innerHeight
          );
        }

        // Index finger pointing up/down smoothly scrolls curatorial wall text
        if (
          curPhase === 'EXHIBITING' &&
          infoVisibleRef.current &&
          (hand.pose === 'POINT_UP' || hand.pose === 'POINT_DOWN')
        ) {
          const targetVel = hand.pose === 'POINT_UP' ? -180 : 180;
          infoScrollVelocityRef.current = THREE.MathUtils.damp(
            infoScrollVelocityRef.current,
            targetVel,
            12,
            dt
          );
        }

        // Ergonomic palm-position mapping with left/right edge gravity field + sticky hysteresis zone
        const cursorEl = handCursorRef.current;
        const canSelectCard = curPhase === 'IDLE_BROWSER' || curPhase === 'EXHIBITING';
        if (canSelectCard && !isManualDraggingRef.current) {
          const uLinear = THREE.MathUtils.clamp((hand.handX - 0.18) / 0.64, 0, 1);

          // Virtual edge gravity field: smoothly pulls outer left/right hand positions into the edge artworks
          const edgeGravityZone = 0.25;
          const edgeGravityStrength = 0.62;
          let uWarped = uLinear;
          if (uLinear < edgeGravityZone) {
            const t = (edgeGravityZone - uLinear) / edgeGravityZone;
            uWarped = uLinear * (1 - edgeGravityStrength * t * t);
          } else if (uLinear > 1 - edgeGravityZone) {
            const t = (uLinear - (1 - edgeGravityZone)) / edgeGravityZone;
            uWarped = uLinear + (1 - uLinear) * (edgeGravityStrength * t * t);
          }

          const rawCardPos = THREE.MathUtils.clamp(
            uWarped * (ARTWORKS.length - 1),
            0,
            ARTWORKS.length - 1
          );

          if (hand.pose === 'OPEN_PALM' && !hand.selectionLocked) {
            const currentIdx = selectedIndexRef.current;
            // Hysteresis Zone: keep current card locked until hand decisively leaves its sticky zone
            const isEdgeCard = currentIdx === 0 || currentIdx === ARTWORKS.length - 1;
            const baseHysteresis = Math.abs(hand.vx) < 0.09 ? 0.74 : 0.65;
            const hysteresisRadius = isEdgeCard ? baseHysteresis + 0.08 : baseHysteresis;

            if (Math.abs(rawCardPos - currentIdx) > hysteresisRadius) {
              const nextIdx = THREE.MathUtils.clamp(
                Math.round(rawCardPos),
                0,
                ARTWORKS.length - 1
              );
              if (nextIdx !== currentIdx) {
                selectedIndexRef.current = nextIdx;
                setSelectedIndex(nextIdx);
                syncSelectedToScene(nextIdx);
              }
            }
          }
          // Keep scroll target anchored on the selected card so pausing to make a fist never drifts
          targetScrollRef.current = selectedIndexRef.current;

          if (cursorEl) {
            if (hand.selectionLocked || hand.pose === 'CLOSED_FIST') {
              const lockedRatio = 0.06 + 0.88 * (selectedIndexRef.current / (ARTWORKS.length - 1));
              cursorEl.style.left = `${(lockedRatio * 100).toFixed(2)}%`;
              cursorEl.style.width = '46px';
              cursorEl.style.opacity = '1';
            } else if (hand.pose === 'OPEN_PALM') {
              const cursorRatio = 0.06 + 0.88 * uWarped;
              cursorEl.style.left = `${(cursorRatio * 100).toFixed(2)}%`;
              cursorEl.style.width = '28px';
              cursorEl.style.opacity = '0.9';
            } else {
              cursorEl.style.opacity = '0';
            }
          }
        } else if (cursorEl) {
          cursorEl.style.opacity = '0';
        }
      } else {
        if (handCursorRef.current) {
          handCursorRef.current.style.opacity = '0';
        }
        if (
          !isManualDraggingRef.current &&
          (curPhase === 'IDLE_BROWSER' || curPhase === 'EXHIBITING')
        ) {
          targetScrollRef.current = Math.round(targetScrollRef.current);
        }
      }

      // Apply smooth guide scroll velocity (and damp down quickly when pointing stops)
      if (Math.abs(infoScrollVelocityRef.current) > 0.5 && infoScrollRef.current) {
        infoScrollRef.current.scrollTop += infoScrollVelocityRef.current * dt;
        if (hand.pose !== 'POINT_UP' && hand.pose !== 'POINT_DOWN') {
          infoScrollVelocityRef.current *= Math.exp(-10 * dt);
        }
      } else {
        infoScrollVelocityRef.current = 0;
      }

      // Exponential damping for silky scroll motion
      const nextScroll = THREE.MathUtils.damp(
        currentScrollRef.current,
        targetScrollRef.current,
        10.5,
        dt
      );
      if (Math.abs(nextScroll - currentScrollRef.current) > 0.0004) {
        currentScrollRef.current = nextScroll;
        setScrollIndex(nextScroll);

        const nearest = THREE.MathUtils.clamp(Math.round(nextScroll), 0, ARTWORKS.length - 1);
        if (nearest !== selectedIndexRef.current) {
          selectedIndexRef.current = nearest;
          setSelectedIndex(nearest);
          syncSelectedToScene(nearest);
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [handLiveRef, syncSelectedToScene]);

  // Mouse handlers for top thumbnail strip
  const handleThumbDragDelta = useCallback((deltaIndex: number) => {
    isManualDraggingRef.current = true;
    targetScrollRef.current = THREE.MathUtils.clamp(
      targetScrollRef.current + deltaIndex,
      0,
      ARTWORKS.length - 1
    );
  }, []);

  const handleThumbDragEnd = useCallback(() => {
    isManualDraggingRef.current = false;
    targetScrollRef.current = Math.round(targetScrollRef.current);
  }, []);

  const handleSelectIndex = useCallback((idx: number) => {
    isManualDraggingRef.current = false;
    targetScrollRef.current = idx;
  }, []);

  const handleGrabCenteredThumb = useCallback((clientX: number, clientY: number) => {
    const idx = selectedIndexRef.current;
    const art = ARTWORKS[idx];
    const prep = preparedMapRef.current.get(art.id);
    if (
      prep &&
      sceneRef.current &&
      (phaseRef.current === 'IDLE_BROWSER' || phaseRef.current === 'EXHIBITING')
    ) {
      pendingExhibitIndexRef.current = idx;
      setInfoVisible(false);
      sceneRef.current.beginDissolveFromThumb(prep, clientX, clientY);
    }
  }, []);

  const handleGrabCenteredMove = useCallback((clientX: number, clientY: number) => {
    if (phaseRef.current === 'DISSOLVING_TO_STAGE') {
      sceneRef.current?.setClusterScreenPosition(clientX, clientY);
    }
  }, []);

  const handleReleaseCenteredThumb = useCallback(() => {
    if (phaseRef.current === 'DISSOLVING_TO_STAGE') {
      sceneRef.current?.releaseToStage();
    }
  }, []);

  const handleQuickLaunchCentered = useCallback(() => {
    const idx = selectedIndexRef.current;
    const art = ARTWORKS[idx];
    const prep = preparedMapRef.current.get(art.id);
    if (
      prep &&
      sceneRef.current &&
      (phaseRef.current === 'IDLE_BROWSER' || phaseRef.current === 'EXHIBITING')
    ) {
      pendingExhibitIndexRef.current = idx;
      setInfoVisible(false);
      sceneRef.current.launchDirectToStage(prep);
    }
  }, []);

  // Gentle mouse parallax over the 3D gallery stage
  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (!handLiveRef.current.cameraActive) {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -((e.clientY / window.innerHeight) * 2 - 1);
      scene.setPointerOrHandParallax(nx, ny);
    }
  };

  const exhibitedArtwork = ARTWORKS[exhibitedIndex] ?? ARTWORKS[0];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#536C82] flex flex-col">
      {/* Full-Viewport 3D Gallery Canvas Layer */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 z-0 w-full h-full"
        aria-hidden="true"
      />

      {webglFallback && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-[#536C82] text-[#F7F2E6] p-8 text-center">
          <p className="font-museum text-lg">
            当前环境暂不支持 WebGL 3D 渲染，请启用硬件加速后刷新页面。
          </p>
        </div>
      )}

      {/* Top 1/4: Artwork Selector Strip */}
      <ThumbnailStrip
        artworks={ARTWORKS}
        thumbnails={thumbnails}
        scrollIndex={scrollIndex}
        selectedIndex={selectedIndex}
        phase={phase}
        onDragDelta={handleThumbDragDelta}
        onDragEnd={handleThumbDragEnd}
        onSelectIndex={handleSelectIndex}
        onGrabCentered={handleGrabCenteredThumb}
        onGrabMove={handleGrabCenteredMove}
        onReleaseCentered={handleReleaseCenteredThumb}
        onQuickLaunchCentered={handleQuickLaunchCentered}
        centeredThumbRef={centeredThumbRef}
        handCursorRef={handCursorRef}
        handSelectionLocked={
          gestureState.cameraActive &&
          gestureState.pose !== 'NONE' &&
          gestureState.selectionLocked
        }
      />

      {/* Bottom 3/4: Exhibition Interactive Zone */}
      <main
        onPointerMove={handleStagePointerMove}
        className="relative z-10 flex-1 w-full touch-none cursor-default"
      >
        {/* Left-Side Curatorial Wall Typography (printed directly onto wall, left of painting) */}
        <ArtworkInfoPanel
          artwork={exhibitedArtwork}
          visible={infoVisible && phase === 'EXHIBITING'}
          scrollRef={infoScrollRef}
          isNarrating={isNarrating}
          onToggleNarration={handleToggleNarration}
        />
      </main>

      {/* Bottom Control Dock & Hand Skeleton Preview */}
      <GestureDock
        gestureState={gestureState}
        phase={phase}
        infoVisible={infoVisible}
        isNarrating={isNarrating}
        soundEnabled={soundEnabled}
        videoRef={videoRef}
        overlayCanvasRef={overlayCanvasRef}
        onToggleCamera={gestureState.cameraActive ? stopCamera : startCamera}
        onToggleInfo={() => {
          if (phase === 'EXHIBITING') {
            setInfoVisible((v) => !v);
          }
        }}
        onToggleSound={handleToggleSound}
        onExhibitSelected={handleQuickLaunchCentered}
      />
    </div>
  );
}
