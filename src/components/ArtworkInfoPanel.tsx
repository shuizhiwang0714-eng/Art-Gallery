import React, { useEffect } from 'react';
import { Square, Volume2 } from 'lucide-react';
import type { ArtworkItem } from '../data/artworks';

interface ArtworkInfoPanelProps {
  artwork: ArtworkItem;
  visible: boolean;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  isNarrating?: boolean;
  onToggleNarration?: () => void;
}

export const ArtworkInfoPanel: React.FC<ArtworkInfoPanelProps> = ({
  artwork,
  visible,
  scrollRef,
  isNarrating = false,
  onToggleNarration,
}) => {
  useEffect(() => {
    if (visible && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [artwork.id, visible, scrollRef]);

  const positionWidthClass =
    artwork.aspectRatio > 1.15
      ? 'right-[calc(50vw+min(42.8vh,33.3vw)+44px)] w-[min(308px,calc(50vw-min(42.8vh,33.3vw)-60px))]'
      : artwork.aspectRatio >= 0.7
        ? 'right-[calc(50vw+min(31vh,24.2vw)+46px)] w-[min(320px,calc(50vw-min(31vh,24.2vw)-62px))]'
        : 'right-[calc(50vw+min(24.8vh,19.4vw)+46px)] w-[min(330px,calc(50vw-min(24.8vh,19.4vw)-62px))]';

  return (
    <aside
      aria-label="作品背景导览"
      aria-hidden={!visible}
      className={`artwork-info-panel absolute top-[47%] -translate-y-1/2 z-20 min-w-[140px] text-[#1B1D20] select-none transition-opacity duration-[1100ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${positionWidthClass} ${
        visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Museum Wall Title & Artist Line (no background card, printed directly onto wall) */}
      <header>
        <h2 className="font-ui text-[17px] md:text-[20px] font-bold tracking-[0.04em] leading-snug text-[#16181B]">
          {artwork.title}
        </h2>
        <p className="mt-1 text-[11.5px] md:text-[12.5px] font-medium leading-snug text-[#22252A]">
          {artwork.artist}（{artwork.artistDates}），{artwork.year}
        </p>
        {onToggleNarration && (
          <button
            type="button"
            onClick={onToggleNarration}
            className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-[#22252A]/80 hover:text-[#101214] transition-colors cursor-pointer"
          >
            {isNarrating ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span>正在播报导览 · 点击停止</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                <span>张嘴或点击播报导览</span>
              </>
            )}
          </button>
        )}
      </header>

      {/* Scrollable Curatorial Wall Text (driven by vertical hand wave or wheel) */}
      <div
        ref={scrollRef}
        className="mt-3.5 max-h-[205px] md:max-h-[245px] overflow-y-auto wall-scroll space-y-3 text-[12px] md:text-[13px] leading-[1.68] text-[#1E2125]"
      >
        <p>
          <span className="font-semibold text-[#141619]">创作背景：</span>
          {artwork.background}
        </p>

        <p>
          <span className="font-semibold text-[#141619]">画作简介：</span>
          {artwork.description}
        </p>

        <p className="pt-1 text-[11.5px] leading-relaxed text-[#25282E]/90">
          {artwork.medium} · {artwork.dimensions} · {artwork.collection}
        </p>
      </div>
    </aside>
  );
};
