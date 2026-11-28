import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export type HandPose =
  | 'NONE'
  | 'OPEN_PALM'
  | 'CLOSED_FIST'
  | 'PINCH_INFO'
  | 'POINT_UP'
  | 'POINT_DOWN';

export interface HandGestureState {
  cameraActive: boolean;
  initializing: boolean;
  error: string | null;
  pose: HandPose;
  handX: number; // 0..1 mirrored (0=left, 1=right)
  handY: number; // 0..1 (0=top, 1=bottom)
  vx: number; // smoothed horizontal velocity in normalized units/sec
  vy: number; // smoothed vertical velocity in normalized units/sec (negative=moving up, positive=moving down)
  isSteady: boolean;
  selectionLocked: boolean; // true as soon as fingers start curling toward a fist or fist is held
  mouthOpen: boolean;
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function classifyPose(lm: NormalizedLandmark[]): HandPose {
  const wrist = lm[0];
  const palmCenter = lm[9];
  const handScale = Math.max(0.05, dist2D(wrist, palmCenter));
  const pinchDist = dist2D(lm[4], lm[8]);

  const indexLen = dist2D(lm[8], lm[5]);
  const indexExt =
    indexLen > handScale * 0.5 && dist2D(lm[8], wrist) > dist2D(lm[6], wrist) * 1.06;

  const middleExt = dist2D(lm[12], wrist) > dist2D(lm[10], wrist) * 1.15;
  const ringExt = dist2D(lm[16], wrist) > dist2D(lm[14], wrist) * 1.12;
  const pinkyExt = dist2D(lm[20], wrist) > dist2D(lm[18], wrist) * 1.12;

  // Soft curl check for distinguishing single-finger pointing from open palm
  const middleSoftCurled = dist2D(lm[12], wrist) < dist2D(lm[10], wrist) * 1.08;
  const ringSoftCurled = dist2D(lm[16], wrist) < dist2D(lm[14], wrist) * 1.08;
  const pinkySoftCurled = dist2D(lm[20], wrist) < dist2D(lm[18], wrist) * 1.08;

  // 1. Index pointing up / down (食指指向上/下): index extended while middle/ring/pinky are tucked
  if (
    indexExt &&
    middleSoftCurled &&
    ringSoftCurled &&
    pinkySoftCurled &&
    pinchDist > handScale * 0.34
  ) {
    const dirX = lm[8].x - lm[5].x;
    const dirY = lm[8].y - lm[5].y; // MediaPipe y: 0=top, 1=bottom
    if (dirY < 0 && -dirY > Math.abs(dirX) * 0.8) {
      return 'POINT_UP';
    }
    if (dirY > 0 && dirY > Math.abs(dirX) * 0.8) {
      return 'POINT_DOWN';
    }
  }

  // 2. Thumb + Index pinch (大拇指和食指捏合): tips meet while at least 1 other finger stays open
  const otherExtendedCount = [middleExt, ringExt, pinkyExt].filter(Boolean).length;
  if (pinchDist < handScale * 0.36 && otherExtendedCount >= 1) {
    return 'PINCH_INFO';
  }

  // 3. Strict closed fist (握拳): all 4 fingers firmly folded past PIP toward palm
  const indexTightCurled =
    dist2D(lm[8], wrist) < dist2D(lm[6], wrist) * 0.9 &&
    dist2D(lm[8], palmCenter) < handScale * 0.78;
  const middleTightCurled =
    dist2D(lm[12], wrist) < dist2D(lm[10], wrist) * 0.88 &&
    dist2D(lm[12], palmCenter) < handScale * 0.74;
  const ringTightCurled =
    dist2D(lm[16], wrist) < dist2D(lm[14], wrist) * 0.88 &&
    dist2D(lm[16], palmCenter) < handScale * 0.76;
  const pinkyTightCurled =
    dist2D(lm[20], wrist) < dist2D(lm[18], wrist) * 0.9 &&
    dist2D(lm[20], palmCenter) < handScale * 0.85;

  if (indexTightCurled && middleTightCurled && ringTightCurled && pinkyTightCurled) {
    return 'CLOSED_FIST';
  }

  return 'OPEN_PALM';
}

/**
 * Detects the moment a user stops browsing and begins curling fingers toward a fist
 * (before strict CLOSED_FIST confirmation), allowing immediate selection freeze.
 */
function isHandClosingForFist(lm: NormalizedLandmark[], rawPose: HandPose): boolean {
  if (rawPose === 'CLOSED_FIST') return true;
  if (rawPose === 'PINCH_INFO' || rawPose === 'POINT_UP' || rawPose === 'POINT_DOWN') {
    return false;
  }

  const wrist = lm[0];
  const indexBending = dist2D(lm[8], wrist) < dist2D(lm[6], wrist) * 1.07;
  const middleBending = dist2D(lm[12], wrist) < dist2D(lm[10], wrist) * 1.09;
  const ringBending = dist2D(lm[16], wrist) < dist2D(lm[14], wrist) * 1.09;
  const pinkyBending = dist2D(lm[20], wrist) < dist2D(lm[18], wrist) * 1.09;

  const bendingCount =
    (indexBending ? 1 : 0) +
    (middleBending ? 1 : 0) +
    (ringBending ? 1 : 0) +
    (pinkyBending ? 1 : 0);

  return bendingCount >= 2;
}

export interface UseHandGestureOptions {
  onPoseTransition?: (prev: HandPose, next: HandPose) => void;
  onPinchHold?: () => void;
  enableMouthDetection?: boolean;
  onMouthOpen?: () => void;
}

export function useHandGesture(options: UseHandGestureOptions = {}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const faceInitStartedRef = useRef<boolean>(false);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [state, setState] = useState<HandGestureState>({
    cameraActive: false,
    initializing: false,
    error: null,
    pose: 'NONE',
    handX: 0.5,
    handY: 0.5,
    vx: 0,
    vy: 0,
    isSteady: true,
    selectionLocked: false,
    mouthOpen: false,
  });

  // Live mutable tracking ref for zero-lag 60fps reading inside Three.js / scroll loops
  const liveRef = useRef<HandGestureState>({
    cameraActive: false,
    initializing: false,
    error: null,
    pose: 'NONE',
    handX: 0.5,
    handY: 0.5,
    vx: 0,
    vy: 0,
    isSteady: true,
    selectionLocked: false,
    mouthOpen: false,
  });

  const poseHistoryRef = useRef<HandPose[]>([]);
  const confirmedPoseRef = useRef<HandPose>('NONE');
  const prevHandXRef = useRef<number>(0.5);
  const prevHandYRef = useRef<number>(0.5);
  const prevTimeRef = useRef<number>(performance.now());
  const steadySinceRef = useRef<number>(performance.now());
  const selectionLockUntilRef = useRef<number>(0);
  const pinchTriggeredRef = useRef<boolean>(false);
  const pinchSinceRef = useRef<number>(0);
  const lastUiSyncRef = useRef<number>(0);
  const lastFaceDetectRef = useRef<number>(0);
  const mouthOpenFramesRef = useRef<number>(0);
  const mouthOpenStateRef = useRef<boolean>(false);
  const lastMouthTriggerRef = useRef<number>(0);

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    confirmedPoseRef.current = 'NONE';
    poseHistoryRef.current = [];
    liveRef.current = {
      cameraActive: false,
      initializing: false,
      error: null,
      pose: 'NONE',
      handX: 0.5,
      handY: 0.5,
      vx: 0,
      vy: 0,
      isSteady: true,
      selectionLocked: false,
      mouthOpen: false,
    };
    selectionLockUntilRef.current = 0;
    mouthOpenFramesRef.current = 0;
    mouthOpenStateRef.current = false;
    setState(liveRef.current);
  }, []);

  const drawPreview = useCallback(
    (
      lm: NormalizedLandmark[] | null,
      pose: HandPose,
      mouthInfo?: { faceLm: NormalizedLandmark[] | null; mouthOpen: boolean }
    ) => {
      const canvas = overlayCanvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Draw mirrored camera feed
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      if (video.readyState >= 2) {
        ctx.drawImage(video, 0, 0, w, h);
      }
      ctx.restore();

      // Subtle dark vignette for golden skeleton readability
      ctx.fillStyle = 'rgba(20, 28, 36, 0.24)';
      ctx.fillRect(0, 0, w, h);

      if (mouthInfo?.mouthOpen && mouthInfo.faceLm && mouthInfo.faceLm.length > 291) {
        const lipPts = [61, 13, 291, 14];
        ctx.strokeStyle = '#F5CF74';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        lipPts.forEach((idx, i) => {
          const p = mouthInfo.faceLm![idx];
          const px = (1 - p.x) * w;
          const py = p.y * h;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.stroke();
      }

      if (!lm) return;

    ctx.strokeStyle =
      pose === 'CLOSED_FIST' ||
      pose === 'PINCH_INFO' ||
      pose === 'POINT_UP' ||
      pose === 'POINT_DOWN'
        ? '#F3C969'
        : '#E6D6AE';
    ctx.lineWidth = 1.6;
    for (const [a, b] of HAND_CONNECTIONS) {
      const p1 = lm[a];
      const p2 = lm[b];
      ctx.beginPath();
      ctx.moveTo((1 - p1.x) * w, p1.y * h);
      ctx.lineTo((1 - p2.x) * w, p2.y * h);
      ctx.stroke();
    }

    if (pose === 'PINCH_INFO') {
      ctx.strokeStyle = '#FFE394';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo((1 - lm[4].x) * w, lm[4].y * h);
      ctx.lineTo((1 - lm[8].x) * w, lm[8].y * h);
      ctx.stroke();
    } else if (pose === 'POINT_UP' || pose === 'POINT_DOWN') {
      ctx.strokeStyle = '#FFE394';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo((1 - lm[5].x) * w, lm[5].y * h);
      ctx.lineTo((1 - lm[8].x) * w, lm[8].y * h);
      ctx.stroke();
    }

    for (let i = 0; i < lm.length; i++) {
      const p = lm[i];
      ctx.fillStyle = i === 9 || i === 8 || i === 4 ? '#F5CF74' : '#FAF3E3';
      ctx.beginPath();
      ctx.arc((1 - p.x) * w, p.y * h, i === 9 ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }, []);

  const startCamera = useCallback(async () => {
    if (liveRef.current.cameraActive || liveRef.current.initializing) return;

    liveRef.current = { ...liveRef.current, initializing: true, error: null };
    setState(liveRef.current);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('当前浏览器不支持摄像头访问，请使用鼠标拖拽交互。');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;

      if (!landmarkerRef.current || (!faceLandmarkerRef.current && !faceInitStartedRef.current)) {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');

        // Start FaceLandmarker non-blockingly in background so HandLandmarker is never delayed
        if (!faceLandmarkerRef.current && !faceInitStartedRef.current) {
          faceInitStartedRef.current = true;
          const faceModelUrl =
            'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
          void FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: faceModelUrl, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          })
            .catch(() =>
              FaceLandmarker.createFromOptions(vision, {
                baseOptions: { modelAssetPath: faceModelUrl, delegate: 'CPU' },
                runningMode: 'VIDEO',
                numFaces: 1,
                outputFaceBlendshapes: true,
                minFaceDetectionConfidence: 0.5,
                minFacePresenceConfidence: 0.5,
                minTrackingConfidence: 0.5,
              })
            )
            .then((fl) => {
              faceLandmarkerRef.current = fl;
            })
            .catch(() => {
              // Face model optional; hand gestures continue seamlessly if offline
            });
        }

        if (!landmarkerRef.current) {
          try {
            landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath:
                  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
                delegate: 'GPU',
              },
              runningMode: 'VIDEO',
              numHands: 1,
              minHandDetectionConfidence: 0.55,
              minHandPresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            });
          } catch {
            landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath:
                  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numHands: 1,
              minHandDetectionConfidence: 0.55,
              minHandPresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            });
          }
        }
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      liveRef.current = {
        ...liveRef.current,
        cameraActive: true,
        initializing: false,
        error: null,
      };
      setState(liveRef.current);

      let lastVideoTime = -1;
      let latestFaceLm: NormalizedLandmark[] | null = null;
      const detectLoop = () => {
        if (!streamRef.current) return;
        const vid = videoRef.current;
        const lmEngine = landmarkerRef.current;

        if (vid && lmEngine && vid.readyState >= 2 && vid.currentTime !== lastVideoTime) {
          lastVideoTime = vid.currentTime;
          const now = performance.now();
          const dt = Math.max(0.016, (now - prevTimeRef.current) / 1000);
          prevTimeRef.current = now;

          // Mouth-open detection via FaceLandmarker (only runs when curatorial guide is open)
          if (optionsRef.current.enableMouthDetection && faceLandmarkerRef.current) {
            if (now - lastFaceDetectRef.current >= 75) {
              lastFaceDetectRef.current = now;
              try {
                const faceRes = faceLandmarkerRef.current.detectForVideo(vid, now);
                const faceLm = faceRes.faceLandmarks?.[0] ?? null;
                latestFaceLm = faceLm;

                const jawOpen =
                  faceRes.faceBlendshapes?.[0]?.categories?.find(
                    (c) => c.categoryName === 'jawOpen'
                  )?.score ?? null;

                let mar = 0;
                if (faceLm && faceLm.length > 291) {
                  const mouthW = Math.max(0.02, dist2D(faceLm[61], faceLm[291]));
                  mar = dist2D(faceLm[13], faceLm[14]) / mouthW;
                }

                const rawOpen = (jawOpen !== null && jawOpen > 0.28) || mar > 0.3;
                const rawClosed = (jawOpen === null || jawOpen < 0.16) && mar < 0.18;

                if (rawOpen) {
                  mouthOpenFramesRef.current++;
                  if (mouthOpenFramesRef.current >= 2 && !mouthOpenStateRef.current) {
                    mouthOpenStateRef.current = true;
                    if (now - lastMouthTriggerRef.current > 1600) {
                      lastMouthTriggerRef.current = now;
                      optionsRef.current.onMouthOpen?.();
                    }
                  }
                } else if (rawClosed) {
                  mouthOpenFramesRef.current = 0;
                  mouthOpenStateRef.current = false;
                }
              } catch {
                // Ignore transient video frame decode errors
              }
            }
          } else {
            latestFaceLm = null;
            mouthOpenFramesRef.current = 0;
            mouthOpenStateRef.current = false;
          }

          const result = lmEngine.detectForVideo(vid, now);
          const hand = result.landmarks?.[0] ?? null;

          if (hand) {
            const rawPose = classifyPose(hand);
            const hist = poseHistoryRef.current;
            hist.push(rawPose);
            if (hist.length > 6) hist.shift();

            // Require strict 5/6 frame agreement to enter CLOSED_FIST; faster 2/3 agreement for pointing/open
            const countSame = hist.filter((p) => p === rawPose).length;
            const prevConfirmed = confirmedPoseRef.current;
            const requiredFrames =
              rawPose === 'CLOSED_FIST' ? 5 : rawPose === 'POINT_UP' || rawPose === 'POINT_DOWN' ? 2 : 3;
            if (countSame >= requiredFrames && rawPose !== prevConfirmed) {
              confirmedPoseRef.current = rawPose;
              if (rawPose === 'PINCH_INFO') {
                pinchSinceRef.current = now;
                pinchTriggeredRef.current = false;
              }
              optionsRef.current.onPoseTransition?.(prevConfirmed, rawPose);
            }

            // Trigger pinch hold once held ~240ms
            if (
              confirmedPoseRef.current === 'PINCH_INFO' &&
              !pinchTriggeredRef.current &&
              now - pinchSinceRef.current > 240
            ) {
              pinchTriggeredRef.current = true;
              optionsRef.current.onPinchHold?.();
            }

            // Rigid palm-heel triangle (wrist + index MCP + pinky MCP) resists lateral drift when curling fingers
            const palmX = 1 - (hand[0].x * 0.5 + hand[5].x * 0.25 + hand[17].x * 0.25);
            const palmY = hand[0].y * 0.5 + hand[5].y * 0.25 + hand[17].y * 0.25;
            const smoothX = liveRef.current.handX * 0.5 + palmX * 0.5;
            const smoothY = liveRef.current.handY * 0.5 + palmY * 0.5;
            const rawVx = (smoothX - prevHandXRef.current) / dt;
            const rawVy = (smoothY - prevHandYRef.current) / dt;
            const smoothVx = liveRef.current.vx * 0.6 + rawVx * 0.4;
            const smoothVy = liveRef.current.vy * 0.6 + rawVy * 0.4;
            prevHandXRef.current = smoothX;
            prevHandYRef.current = smoothY;

            if (Math.abs(smoothVx) > 0.14 || Math.abs(smoothVy) > 0.14) {
              steadySinceRef.current = now;
            }
            const isSteady = now - steadySinceRef.current > 360;

            if (isHandClosingForFist(hand, rawPose) || confirmedPoseRef.current === 'CLOSED_FIST') {
              selectionLockUntilRef.current = now + 220;
            }
            const selectionLocked = now < selectionLockUntilRef.current;

            liveRef.current = {
              ...liveRef.current,
              pose: confirmedPoseRef.current,
              handX: smoothX,
              handY: smoothY,
              vx: smoothVx,
              vy: smoothVy,
              isSteady,
              selectionLocked,
              mouthOpen: mouthOpenStateRef.current,
            };

            drawPreview(hand, confirmedPoseRef.current, {
              faceLm: latestFaceLm,
              mouthOpen: mouthOpenStateRef.current,
            });
          } else {
            const prevConfirmed = confirmedPoseRef.current;
            if (prevConfirmed !== 'NONE') {
              confirmedPoseRef.current = 'NONE';
              poseHistoryRef.current = [];
              optionsRef.current.onPoseTransition?.(prevConfirmed, 'NONE');
            }
            selectionLockUntilRef.current = 0;
            liveRef.current = {
              ...liveRef.current,
              pose: 'NONE',
              vx: liveRef.current.vx * 0.8,
              vy: liveRef.current.vy * 0.8,
              isSteady: true,
              selectionLocked: false,
              mouthOpen: mouthOpenStateRef.current,
            };
            drawPreview(null, 'NONE', {
              faceLm: latestFaceLm,
              mouthOpen: mouthOpenStateRef.current,
            });
          }

          if (now - lastUiSyncRef.current > 90) {
            lastUiSyncRef.current = now;
            setState({ ...liveRef.current });
          }
        }

        rafRef.current = requestAnimationFrame(detectLoop);
      };

      rafRef.current = requestAnimationFrame(detectLoop);
    } catch (err) {
      stopCamera();
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? '未授予摄像头权限，您仍可通过鼠标拖拽完成全部观展体验。'
          : '未能开启摄像头手势识别，已为您保留完整鼠标拖拽交互。';
      liveRef.current = {
        ...liveRef.current,
        cameraActive: false,
        initializing: false,
        error: message,
      };
      setState(liveRef.current);
    }
  }, [drawPreview, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
      landmarkerRef.current?.close();
      faceLandmarkerRef.current?.close();
    };
  }, [stopCamera]);

  return {
    state,
    liveRef,
    videoRef,
    overlayCanvasRef,
    startCamera,
    stopCamera,
  };
}
