import React, { useState } from 'react';
import {
  BookOpen,
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { HandGestureState, HandPose } from '../hooks/useHandGesture';
import type { GalleryPhase } from '../three/GalleryScene';

interface GestureDockProps {
  gestureState: HandGestureState;
  phase: GalleryPhase;
  infoVisible: boolean;
  isNarrating?: boolean;
  soundEnabled: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onToggleCamera: () => void;
  onToggleInfo: () => void;
  onToggleSound: () => void;
  onExhibitSelected: () => void;
}

const POSE_LABELS: Record<HandPose, string> = {
  NONE: '未检测到手掌',
  OPEN_PALM: '张开手掌 · 左右浏览',
  CLOSED_FIST: '握拳抓取 · 凝集粒子',
  PINCH_INFO: '拇指食指捏合 · 作品导览',
  POINT_UP: '食指指上 · 导览向上滑动',
  POINT_DOWN: '食指指下 · 导览向下滑动',
};

export const GestureDock: React.FC<GestureDockProps> = ({
  gestureState,
  phase,
  infoVisible,
  isNarrating = false,
  soundEnabled,
  videoRef,
  overlayCanvasRef,
  onToggleCamera,
  onToggleInfo,
  onToggleSound,
  onExhibitSelected,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <>
      {/* Hidden source video element for MediaPipe detection */}
      <video ref={videoRef} playsInline muted className="hidden" />

      {/* Mirrored Hand Skeleton Preview (Bottom-Right when camera active) */}
      {gestureState.cameraActive && (
        <div className="fixed bottom-4 right-4 z-30 w-[164px] rounded-[3px] overflow-hidden border border-[#DFC684]/45 bg-[#202C37]/92 shadow-[0_12px_32px_rgba(10,16,24,0.45)]">
          <canvas
            ref={overlayCanvasRef}
            width={164}
            height={116}
            className="block w-full h-[116px]"
          />
          <div className="px-2.5 py-1.5 text-[11px] text-[#EFE7D6] border-t border-white/10 truncate">
            {POSE_LABELS[gestureState.pose]}
          </div>
          {phase === 'EXHIBITING' && infoVisible && (
            <div className="px-2.5 pb-1.5 text-[10px] text-[#E6CA8B] truncate">
              {isNarrating
                ? '正在语音播报作品导览'
                : gestureState.mouthOpen
                ? '已识别张嘴 · 开始播报'
                : '张嘴即可语音播报导览'}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Unified Bottom-Center Control Dock */}
      <div
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="px-3 py-1 rounded-t-[3px] border border-b-0 border-[#D8C088]/35 bg-[#243340]/92 text-[11px] text-[#EDE5D4] hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          {collapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>展开控制栏</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>收起控制栏</span>
            </>
          )}
        </button>

        <div className="flex flex-wrap md:flex-nowrap items-center justify-center gap-2 px-3.5 py-2 rounded-[3px] border border-[#D8C088]/35 bg-[#22303D]/94 text-[#F3EDE0] shadow-[0_14px_36px_rgba(10,16,24,0.42)] max-w-[94vw]">
          <button
            type="button"
            onClick={onToggleCamera}
            disabled={gestureState.initializing}
            className={`px-3.5 py-2 rounded-[2px] text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              gestureState.cameraActive
                ? 'bg-[#C7A14E] text-[#1A1610] hover:bg-[#D5B263]'
                : 'bg-[#314456] text-[#F5EFE3] hover:bg-[#3C5368]'
            }`}
          >
            {gestureState.cameraActive ? (
              <CameraOff className="w-3.5 h-3.5" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
            <span>
              {gestureState.initializing
                ? '正在启用摄像头...'
                : gestureState.cameraActive
                ? '关闭手势摄像头'
                : '开启摄像头手势'}
            </span>
          </button>

          {(phase === 'IDLE_BROWSER' || phase === 'EXHIBITING') && (
            <button
              type="button"
              onClick={onExhibitSelected}
              className="px-3.5 py-2 rounded-[2px] text-xs font-medium bg-[#314456] hover:bg-[#3C5368] text-[#F5EFE3] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#E5C675]" />
              <span>粒子成画</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleInfo}
            disabled={phase !== 'EXHIBITING'}
            className={`px-3.5 py-2 rounded-[2px] text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              phase !== 'EXHIBITING'
                ? 'bg-[#2A3947] text-[#8E9BA6] cursor-not-allowed'
                : infoVisible
                ? 'bg-[#EAE0CC] text-[#1E1A15]'
                : 'bg-[#314456] text-[#F5EFE3] hover:bg-[#3C5368]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{infoVisible ? '隐藏简介' : '作品导览'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? '静音展厅声景' : '开启展厅声景'}
            className={`px-3 py-2 rounded-[2px] text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              soundEnabled
                ? 'bg-[#314456] text-[#F5EFE3] hover:bg-[#3C5368]'
                : 'bg-[#2A3947] text-[#9BA7B2] hover:text-[#EAE3D2]'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[#E5C675]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>{soundEnabled ? '声景' : '静音'}</span>
          </button>

          {gestureState.error && (
            <span className="text-[11px] text-[#E6C58B] px-1 truncate max-w-[260px]">
              {gestureState.error}
            </span>
          )}
        </div>
      </div>
    </>
  );
};
