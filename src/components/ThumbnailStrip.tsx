import React, { useEffect, useRef } from 'react';
import type { ArtworkItem } from '../data/artworks';
import type { GalleryPhase } from '../three/GalleryScene';

interface ThumbnailStripProps {
  artworks: ArtworkItem[];
  thumbnails: Record<string, string>;
  scrollIndex: number; // continuous index 0 .. artworks.length - 1
  selectedIndex: number;
  phase: GalleryPhase;
  onDragDelta: (deltaIndex: number) => void;
  onDragEnd: () => void;
  onSelectIndex: (index: number) => void;
  onGrabCentered: (clientX: number, clientY: number) => void;
  onGrabMove?: (clientX: number, clientY: number) => void;
  onReleaseCentered: () => void;
  onQuickLaunchCentered: () => void;
  centeredThumbRef: React.RefObject<HTMLDivElement | null>;
  handCursorRef?: React.RefObject<HTMLDivElement | null>;
  handSelectionLocked?: boolean;
}

export const ThumbnailStrip: React.FC<ThumbnailStripProps> = ({
  artworks,
  thumbnails,
  scrollIndex,
  selectedIndex,
  phase,
  onDragDelta,
  onDragEnd,
  onSelectIndex,
  onGrabCentered,
  onGrabMove,
  onReleaseCentered,
  onQuickLaunchCentered,
  centeredThumbRef,
  handCursorRef,
  handSelectionLocked = false,
}) => {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    mode: 'idle' | 'horizontal-scroll' | 'vertical-grab';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startTime: number;
    clickedIndex: number | null;
    moved: boolean;
  }>({
    active: false,
    mode: 'idle',
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startTime: 0,
    clickedIndex: null,
    moved: false,
  });

  const canBrowse = phase === 'IDLE_BROWSER' || phase === 'EXHIBITING';
  const isSelectedHidden =
    phase === 'DISSOLVING_TO_STAGE' || phase === 'FLYING_TO_STAGE';

  const cardSpacingPx = 196;

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>, cardIdx?: number) => {
    if (!canBrowse && phase !== 'DISSOLVING_TO_STAGE') return;
    e.currentTarget.setPointerCapture?.(e.pointerId);

    dragStateRef.current = {
      active: true,
      mode: 'idle',
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startTime: performance.now(),
      clickedIndex: cardIdx ?? null,
      moved: false,
    };

    // If pressing directly on centered card while browsable, begin dissolving thumbnail after brief hold
    if (cardIdx === selectedIndex && canBrowse) {
      window.setTimeout(() => {
        const ds = dragStateRef.current;
        if (ds.active && ds.mode === 'idle' && ds.clickedIndex === selectedIndex) {
          ds.mode = 'vertical-grab';
          onGrabCentered(ds.lastX, ds.lastY);
        }
      }, 170);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const ds = dragStateRef.current;
    if (!ds.active) return;

    const dxTotal = e.clientX - ds.startX;
    const dyTotal = e.clientY - ds.startY;
    const dist = Math.hypot(dxTotal, dyTotal);

    if (dist > 6) {
      ds.moved = true;
    }

    if (ds.mode === 'idle' && dist > 8) {
      // Downward drag from centered thumbnail grabs & dissolves it into particles
      if (
        ds.clickedIndex === selectedIndex &&
        canBrowse &&
        dyTotal > 12 &&
        Math.abs(dyTotal) > Math.abs(dxTotal)
      ) {
        ds.mode = 'vertical-grab';
        onGrabCentered(e.clientX, e.clientY);
      } else {
        ds.mode = 'horizontal-scroll';
      }
    }

    if (ds.mode === 'vertical-grab') {
      ds.lastX = e.clientX;
      ds.lastY = e.clientY;
      onGrabMove?.(e.clientX, e.clientY);
      return;
    }

    if (ds.mode === 'horizontal-scroll') {
      const dx = e.clientX - ds.lastX;
      ds.lastX = e.clientX;
      ds.lastY = e.clientY;
      onDragDelta(-dx / cardSpacingPx);
    } else {
      ds.lastX = e.clientX;
      ds.lastY = e.clientY;
    }
  };

  const finishPointer = () => {
    const ds = dragStateRef.current;
    if (!ds.active) return;
    ds.active = false;

    if (ds.mode === 'vertical-grab') {
      onReleaseCentered();
      return;
    }

    if (ds.mode === 'horizontal-scroll') {
      onDragEnd();
      return;
    }

    // Quick click / tap
    if (!ds.moved && ds.clickedIndex !== null) {
      if (ds.clickedIndex === selectedIndex && canBrowse) {
        onQuickLaunchCentered();
      } else {
        onSelectIndex(ds.clickedIndex);
      }
    } else {
      onDragEnd();
    }
  };

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!canBrowse) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) > 1) {
        e.preventDefault();
        onDragDelta(delta / 260);
        onDragEnd();
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [canBrowse, onDragDelta, onDragEnd]);

  return (
    <header
      ref={stripRef}
      onPointerDown={(e) => handlePointerDown(e)}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
      aria-label="画作选画区"
      className="relative z-20 w-full flex flex-col px-6 pt-2.5 pb-2 bg-gradient-to-b from-[#1B252E]/68 via-[#324353]/28 to-transparent cursor-grab active:cursor-grabbing touch-none"
    >
      {/* Quiet museum top bar line */}
      <div className="flex items-center justify-between text-[#EAE3D2] mb-2">
        <div className="flex items-baseline gap-3">
          <h1 className="font-museum text-base md:text-lg tracking-wide font-semibold text-[#F4EFE2] whitespace-nowrap">
            Atelier Lumière
          </h1>
          <span className="hidden sm:inline text-[11px] text-[#CFC6B4]/75 whitespace-nowrap">
            古典艺术数字展厅
          </span>
        </div>

        <div className="text-[11px] text-[#DCD3C1]/80 tracking-wide whitespace-nowrap">
          <span className="tabular-nums">
            {String(selectedIndex + 1).padStart(2, '0')} / {String(artworks.length).padStart(2, '0')}
          </span>
          <span className="mx-2 opacity-40" aria-hidden="true">
            ·
          </span>
          <span className="hidden md:inline text-[#D9C79D]">
            {canBrowse
              ? '手掌平移或拖动选画 · 握拳或按住缩略图粒子成画 · 拇指食指捏合查看导览'
              : '粒子流转中'}
          </span>
        </div>
      </div>

      {/* Horizontal Thumbnail Navigation Row (6 uniform 3:4 dark-bordered cards near top edge) */}
      <div className="relative w-full overflow-x-clip py-1 flex items-center justify-center">
        <div
          style={{
            transform: `translate3d(${(2.5 - scrollIndex) * 20}px, 0, 0)`,
          }}
          className="relative flex items-center justify-center gap-5 sm:gap-7 md:gap-10 lg:gap-14 transition-transform duration-150 ease-out"
        >
          {/* Subtle 60fps hand-tracking hairline cursor above the 6 cards */}
          <div
            ref={handCursorRef}
            aria-hidden="true"
            className="pointer-events-none absolute -top-1.5 left-0 h-[2px] w-7 -translate-x-1/2 rounded-full bg-[#F2D388] shadow-[0_0_8px_rgba(242,211,136,0.75)] opacity-0 transition-[opacity,width] duration-150"
          />
          {artworks.map((art, idx) => {
            const isSelected = idx === selectedIndex;
            const thumbUrl = art.imageUrl;
            const hideInnerImage = isSelected && isSelectedHidden;

            return (
              <div
                key={art.id}
                ref={isSelected ? centeredThumbRef : undefined}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  handlePointerDown(e, idx);
                }}
                style={{ width: '84px', height: '112px' }}
                className={`group relative shrink-0 overflow-hidden bg-[#141210] cursor-pointer transition-all duration-300 ${
                  isSelected
                    ? handSelectionLocked
                      ? 'border border-[#F5D98E] shadow-[0_0_24px_rgba(245,217,142,0.46)] brightness-105'
                      : 'border border-[#E6CA8B] shadow-[0_0_18px_rgba(230,202,139,0.28)] brightness-100'
                    : 'border border-[#2B2722]/90 brightness-[0.58] hover:brightness-[0.8] hover:border-[#6A5D44]'
                }`}
              >
                {/* Full-bleed 3:4 artwork thumbnail cropped to fit without dark bars */}
                <img
                  src={thumbUrl}
                  alt={art.title}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover transition-opacity duration-300 ${
                    hideInnerImage ? 'opacity-25' : 'opacity-100'
                  }`}
                />

                {/* Overlaid muted grey-gold title blended naturally at bottom edge */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 pt-5 pb-1 px-1.5 bg-gradient-to-t from-[#0D0C0A]/85 via-[#0D0C0A]/45 to-transparent">
                  <span
                    className={`block text-[10px] leading-tight tracking-wide truncate text-center transition-colors duration-300 ${
                      isSelected ? 'text-[#DFCAA0]' : 'text-[#A69C84]/85'
                    }`}
                  >
                    {art.title}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </header>
  );
};
