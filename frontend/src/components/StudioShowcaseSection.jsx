import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  Globe,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Play,
  Sparkles,
  X,
  Youtube,
} from 'lucide-react';
import { toMediaUrl } from '../api/client.js';

/**
 * Resolve a studio video into { type, src, thumbnail, isPortrait }.
 * - YouTube / Shorts / Vimeo -> privacy-friendly embed iframe + thumbnail (where available)
 * - Uploaded or direct MP4/WebM/MOV -> HTML5 video
 * - Other links -> external link
 */
export function resolveVideoSource(video) {
  if (!video) return { type: 'link', src: '', thumbnail: '', isPortrait: false };
  const rawUrl = video.playback_url || video.video_url || '';

  if (video.source_type === 'upload' || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(rawUrl)) {
    const serverPortrait =
      video.width > 0 && video.height > 0 ? video.width < video.height : null;
    return {
      type: 'video',
      src: toMediaUrl(rawUrl),
      thumbnail: toMediaUrl(video.poster_url || ''),
      isPortrait: serverPortrait,
    };
  }

  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      if (id) {
        return {
          type: 'iframe',
          src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          isPortrait: false,
        };
      }
    }
    if (host.includes('youtube.com')) {
      if (parsed.pathname.startsWith('/shorts/')) {
        const id = parsed.pathname.split('/')[2];
        if (id) {
          return {
            type: 'iframe',
            src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
            thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            isPortrait: true,
          };
        }
      }
      if (parsed.pathname.startsWith('/embed/')) {
        const id = parsed.pathname.split('/')[2];
        const sep = rawUrl.includes('?') ? '&' : '?';
        return {
          type: 'iframe',
          src: `${rawUrl}${sep}autoplay=1&rel=0`,
          thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '',
          isPortrait: false,
        };
      }
      const id = parsed.searchParams.get('v');
      if (id) {
        return {
          type: 'iframe',
          src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          isPortrait: false,
        };
      }
    }
    if (host === 'vimeo.com') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id && /^\d+$/.test(id)) {
        return {
          type: 'iframe',
          src: `https://player.vimeo.com/video/${id}?autoplay=1`,
          thumbnail: '',
          isPortrait: false,
        };
      }
    }
  } catch {
    // Fall through to external link
  }
  return { type: 'link', src: rawUrl, thumbnail: '', isPortrait: false };
}

export function buildWhatsappHref(whatsapp, message) {
  const digits = String(whatsapp || '').replace(/\D/g, '');
  if (!digits) return '';
  const text = encodeURIComponent(
    message || 'Hello! I would like to inquire about wedding photography.'
  );
  return `https://wa.me/${digits}?text=${text}`;
}

/**
 * Floating thumbnail card that automatically adapts to the video's true aspect ratio
 * (portrait 9:16 reels, square 1:1, or landscape 16:9 films).
 */
function FloatingVideoCard({ video, frameMode = 'landscape', measuredRatio, onMeasure, onOpen }) {
  const resolved = resolveVideoSource(video);
  const previewVideoRef = useRef(null);
  const ratio =
    measuredRatio ||
    (resolved.isPortrait === true ? 9 / 16 : 16 / 9);

  const handleLoadedMetadata = (e) => {
    const el = e.currentTarget;
    if (el.videoWidth > 0 && el.videoHeight > 0 && onMeasure) {
      onMeasure(video.id, el.videoWidth / el.videoHeight);
    }
  };

  const handleMouseEnter = () => {
    if (resolved.type === 'video' && previewVideoRef.current) {
      previewVideoRef.current.play().catch(() => {});
    }
  };

  const handleMouseLeave = () => {
    if (resolved.type === 'video' && previewVideoRef.current) {
      previewVideoRef.current.pause();
      try {
        previewVideoRef.current.currentTime = 0.5;
      } catch {
        // ignore seek error before ready
      }
    }
  };

  const isPortraitFrame = frameMode === 'portrait';
  const cardWidthClass = isPortraitFrame ? 'w-full max-w-[265px]' : 'w-full';
  const aspectClass = isPortraitFrame ? 'aspect-[9/16]' : 'aspect-video';

  const content = (
    <div className={`relative w-full ${aspectClass} overflow-hidden bg-[#191612]`}>
      {resolved.type === 'video' ? (
        <video
          ref={previewVideoRef}
          src={`${resolved.src}#t=0.5`}
          muted
          loop
          playsInline
          preload="metadata"
          onLoadedMetadata={handleLoadedMetadata}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : resolved.thumbnail ? (
        <img
          src={resolved.thumbnail}
          alt={video.title}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#2B241C] to-[#17130F] text-[#E5C98B]">
          <Film className="w-10 h-10 opacity-70" />
        </div>
      )}

      {/* Subtle gradient scrim for crisp title & play contrast */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#120F0B]/85 via-[#120F0B]/15 to-[#120F0B]/20 pointer-events-none" />

      {/* Category pill */}
      {video.category && (
        <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-[#1F1B16]/70 backdrop-blur-md border border-white/15 text-[#F2D9A6] text-[10px] font-semibold uppercase tracking-[0.16em]">
          {video.category}
        </span>
      )}

      {/* Floating champagne-gold play button */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#C5A059]/92 text-white flex items-center justify-center shadow-[0_14px_32px_-6px_rgba(0,0,0,0.65)] ring-4 ring-white/25 transition-all duration-300 group-hover:scale-110 group-hover:bg-[#D4B06A]">
          <Play className="w-6 h-6 ml-0.5 fill-white" />
        </span>
      </div>

      {/* Floating title overlay at bottom */}
      <div className="absolute inset-x-0 bottom-0 p-4 text-left text-white pointer-events-none">
        <h3 className="font-serif text-xl sm:text-2xl font-semibold leading-tight drop-shadow">
          {video.title}
        </h3>
        {video.description && (
          <p className="text-[11px] text-[#E8DFD1] mt-1 line-clamp-2 leading-relaxed">
            {video.description}
          </p>
        )}
      </div>
    </div>
  );

  if (resolved.type === 'link') {
    return (
      <a
        href={resolved.src}
        target="_blank"
        rel="noopener noreferrer"
        className={`group block ${cardWidthClass} rounded-3xl overflow-hidden bg-[#191612] border border-[#E7DFD1] shadow-[0_24px_48px_-20px_rgba(31,27,22,0.42)] hover:shadow-[0_32px_60px_-18px_rgba(166,128,59,0.45)] hover:-translate-y-1.5 hover:border-[#C5A059] transition-all duration-300`}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(ratio)}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      aria-label={`Play ${video.title}`}
      className={`group block text-left ${cardWidthClass} rounded-3xl overflow-hidden bg-[#191612] border border-[#E7DFD1] shadow-[0_24px_48px_-20px_rgba(31,27,22,0.42)] hover:shadow-[0_32px_60px_-18px_rgba(166,128,59,0.45)] hover:-translate-y-1.5 hover:border-[#C5A059] transition-all duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059]`}
    >
      {content}
    </button>
  );
}

/**
 * Unified full-width 3D curved showcase stage sitting directly on the page background (no dark band).
 * Keeps ALL videos together in one place — portrait videos in vertical 9:16, landscape videos in
 * horizontal 16:9 — dynamically spaced edge-to-edge so mixed ratios never overlap.
 */
function ShowcaseArcStage({ items, studioName, isPlayerOpen, onMeasure, onOpen }) {
  const [activePos, setActivePos] = useState(() => Math.floor(items.length / 2));
  const [hoveredPos, setHoveredPos] = useState(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const touchStartX = useRef(null);
  const videoRefs = useRef({});

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (activePos >= items.length) {
      setActivePos(Math.max(0, items.length - 1));
    }
  }, [items.length, activePos]);

  // Auto-preview only the centered (or hovered) video muted; pause ALL when modal player is open
  // so the playing video gets 100% of network bandwidth with zero buffering.
  useEffect(() => {
    const playTarget = hoveredPos !== null ? hoveredPos : activePos;
    items.forEach(({ video }, idx) => {
      const el = videoRefs.current[video.id];
      if (!el) return;
      if (!isPlayerOpen && idx === playTarget) {
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    });
  }, [activePos, hoveredPos, isPlayerOpen, items]);

  const count = items.length;
  const stepPrev = () => setActivePos((p) => (p - 1 + count) % count);
  const stepNext = () => setActivePos((p) => (p + 1) % count);

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e) => {
    if (touchStartX.current === null || count < 2) return;
    const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) > 40) {
      if (dx < 0) stepNext();
      else stepPrev();
    }
  };

  // True portrait (9:16) vs landscape (16:9) card dimensions
  const getCardSize = (isPortrait) => {
    if (isMobile) {
      return isPortrait ? { w: 192, h: 342 } : { w: 304, h: 171 };
    }
    return isPortrait ? { w: 236, h: 420 } : { w: 496, h: 279 };
  };

  const gap = isMobile ? 16 : 26;

  // Signed circular offset so cards wrap seamlessly across the full viewport
  const getSignedOffset = (idx) => {
    if (count === 1) return 0;
    if (count === 2) return idx === activePos ? 0 : idx > activePos ? 1 : -1;
    let diff = idx - activePos;
    const half = count / 2;
    if (diff > half) diff -= count;
    if (diff < -half) diff += count;
    return diff;
  };

  const byOffset = new Map();
  items.forEach((item, idx) => {
    const off = getSignedOffset(idx);
    byOffset.set(off, { item, idx, size: getCardSize(item.isPortrait) });
  });

  // Cumulative X positions so wide 16:9 cards and tall 9:16 cards sit flush with even gaps
  const xByOffset = new Map([[0, 0]]);
  const maxRight = Math.max(0, ...Array.from(byOffset.keys()).filter((k) => k > 0));
  const minLeft = Math.min(0, ...Array.from(byOffset.keys()).filter((k) => k < 0));

  for (let k = 1; k <= maxRight; k++) {
    const prev = byOffset.get(k - 1);
    const curr = byOffset.get(k);
    if (prev && curr) {
      const prevX = xByOffset.get(k - 1) || 0;
      xByOffset.set(k, prevX + prev.size.w / 2 + gap + curr.size.w / 2);
    }
  }
  for (let k = -1; k >= minLeft; k--) {
    const prev = byOffset.get(k + 1);
    const curr = byOffset.get(k);
    if (prev && curr) {
      const prevX = xByOffset.get(k + 1) || 0;
      xByOffset.set(k, prevX - prev.size.w / 2 - gap - curr.size.w / 2);
    }
  }

  const stageHeight = isMobile ? 380 : 470;

  return (
    <section id="studio-videos" className="relative w-full overflow-x-clip py-4 sm:py-8">
      {/* Section Heading */}
      <div className="text-center space-y-1.5 px-4 mb-8 sm:mb-10">
        <p className="text-[11px] uppercase tracking-[0.26em] text-[#B89352] font-semibold inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" />
          Our Work &amp; Highlights
        </p>
        <h2 className="font-serif text-4xl sm:text-5xl font-semibold text-[#1F1B16]">
          Films &amp; Featured Moments
        </h2>
        <p className="text-xs sm:text-sm text-[#6F6559] max-w-lg mx-auto">
          Selected moments crafted by {studioName}. Tap any side card to center, or click the
          spotlight video to play with sound.
        </p>
      </div>

      {/* Full-width 3D curved showcase with mixed vertical (9:16) and horizontal (16:9) ratios */}
      <div
        className="relative z-10 w-full flex items-center justify-center select-none"
        style={{ height: `${stageHeight}px`, perspective: '1500px' }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {items.map(({ video, originalIndex, ratio, isPortrait }, idx) => {
          const resolved = resolveVideoSource(video);
          const offset = getSignedOffset(idx);
          const absOffset = Math.abs(offset);
          const isCenter = offset === 0;
          const visible = absOffset <= 3;
          const size = getCardSize(isPortrait);

          const translateX = xByOffset.get(offset) ?? offset * 320;
          const translateZ = -absOffset * 65;
          const rotateY = -Math.sign(offset) * Math.min(18, absOffset * 11);
          const scale = isCenter ? 1.04 : Math.max(0.82, 0.94 - (absOffset - 1) * 0.06);
          const opacity = !visible ? 0 : isCenter ? 1 : Math.max(0.55, 0.88 - (absOffset - 1) * 0.16);

          return (
            <button
              key={video.id}
              type="button"
              aria-label={isCenter ? `Play ${video.title}` : `Focus ${video.title}`}
              onMouseEnter={() => setHoveredPos(idx)}
              onMouseLeave={() => setHoveredPos(null)}
              onClick={() => {
                if (isCenter) {
                  onOpen(originalIndex, ratio);
                } else {
                  setActivePos(idx);
                }
              }}
              style={{
                width: `${size.w}px`,
                height: `${size.h}px`,
                transform: `translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                opacity,
                zIndex: 30 - absOffset * 5,
                pointerEvents: visible ? 'auto' : 'none',
                transition:
                  'transform 560ms cubic-bezier(0.22,1,0.36,1), opacity 400ms ease, box-shadow 400ms ease',
              }}
              className={`group absolute rounded-[1.5rem] overflow-hidden bg-[#191612] cursor-pointer focus:outline-none ${
                isCenter
                  ? 'border-2 border-[#C5A059] shadow-[0_28px_64px_-18px_rgba(31,27,22,0.42)]'
                  : 'border border-[#DDD3C2] shadow-[0_20px_44px_-18px_rgba(31,27,22,0.28)] hover:border-[#C5A059]/70'
              }`}
            >
              {resolved.type === 'video' ? (
                <video
                  ref={(el) => {
                    videoRefs.current[video.id] = el;
                  }}
                  src={resolved.thumbnail ? resolved.src : `${resolved.src}#t=0.5`}
                  poster={resolved.thumbnail || undefined}
                  muted
                  loop
                  playsInline
                  preload={isCenter && !isPlayerOpen ? 'metadata' : 'none'}
                  onLoadedMetadata={(e) => {
                    const el = e.currentTarget;
                    if (el.videoWidth > 0 && el.videoHeight > 0 && onMeasure) {
                      onMeasure(video.id, el.videoWidth / el.videoHeight);
                    }
                  }}
                  className="w-full h-full object-cover"
                />
              ) : resolved.thumbnail ? (
                <img
                  src={resolved.thumbnail}
                  alt={video.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#2B241C] to-[#17130F] text-[#E5C98B]">
                  <Film className="w-10 h-10 opacity-70" />
                </div>
              )}

              {/* Gradient scrim for clean legibility */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/20 pointer-events-none" />

              {/* Clean category pill */}
              {video.category && (
                <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-[#1F1B16]/75 backdrop-blur-md border border-white/15 text-[#F2D9A6] text-[9px] font-semibold uppercase tracking-[0.16em] pointer-events-none">
                  {video.category}
                </span>
              )}

              {/* Play button */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <span
                  className={`rounded-full flex items-center justify-center transition-all duration-300 ${
                    isCenter
                      ? 'w-14 h-14 bg-[#C5A059]/92 text-white ring-4 ring-white/30 shadow-[0_12px_30px_rgba(0,0,0,0.5)] group-hover:scale-110'
                      : 'w-11 h-11 bg-black/50 text-white border border-white/25 opacity-85 group-hover:opacity-100'
                  }`}
                >
                  <Play className={`${isCenter ? 'w-6 h-6' : 'w-4 h-4'} ml-0.5 fill-white`} />
                </span>
              </div>

              {/* Bottom title & subtle studio credit */}
              <div className="absolute inset-x-0 bottom-0 p-4 text-left text-white pointer-events-none">
                <h3
                  className={`font-serif font-semibold leading-tight drop-shadow ${
                    isPortrait ? 'text-xl sm:text-2xl' : 'text-lg sm:text-2xl'
                  }`}
                >
                  {video.title}
                </h3>
                {video.description && isCenter && (
                  <p className="text-[11px] text-[#EAE1D3] mt-1 line-clamp-2 leading-relaxed">
                    {video.description}
                  </p>
                )}
              </div>
            </button>
          );
        })}

        {/* Left / Right navigation buttons */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={stepPrev}
              aria-label="Previous video"
              className="flex absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-40 w-11 h-11 rounded-full bg-white/90 hover:bg-[#1F1B16] border border-[#DDD3C2] hover:border-[#1F1B16] text-[#1F1B16] hover:text-white shadow-md backdrop-blur-md items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={stepNext}
              aria-label="Next video"
              className="flex absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-40 w-11 h-11 rounded-full bg-white/90 hover:bg-[#1F1B16] border border-[#DDD3C2] hover:border-[#1F1B16] text-[#1F1B16] hover:text-white shadow-md backdrop-blur-md items-center justify-center transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Dot indicators */}
      {count > 1 && (
        <div className="flex items-center justify-center gap-2 mt-4">
          {items.map(({ video }, idx) => (
            <button
              key={video.id}
              type="button"
              onClick={() => setActivePos(idx)}
              aria-label={`Show video ${idx + 1}`}
              className={`h-2 rounded-full transition-all duration-300 ${
                idx === activePos
                  ? 'w-7 bg-[#B89352]'
                  : 'w-2 bg-[#D6CCB9] hover:bg-[#B89352]/60'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Full-screen floating video player modal that honors the video's true aspect ratio.
 */
function VideoPlayerDialog({ videos, activeIndex, activeRatio, onClose, onChangeIndex }) {
  const dialogRef = useRef(null);
  const isOpen = activeIndex !== null && Boolean(videos[activeIndex]);
  const current = isOpen ? videos[activeIndex] : null;
  const resolved = current ? resolveVideoSource(current) : null;
  const [measuredRatio, setMeasuredRatio] = useState(null);
  const [isBuffering, setIsBuffering] = useState(false);

  useEffect(() => {
    setMeasuredRatio(activeRatio || null);
    setIsBuffering(false);
  }, [activeIndex, activeRatio]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose?.();
    dialog.addEventListener('close', handleClose);

    let cleanupFallback = () => {};
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      let pressedOutside = false;
      const onDown = (e) => {
        pressedOutside = outside(e);
      };
      const onUp = (e) => {
        if (pressedOutside && outside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback();
    };
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'ArrowRight' && activeIndex < videos.length - 1) {
        onChangeIndex?.(activeIndex + 1);
      } else if (e.key === 'ArrowLeft' && activeIndex > 0) {
        onChangeIndex?.(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, activeIndex, videos.length, onChangeIndex]);

  const effectiveRatio =
    measuredRatio ||
    (resolved?.isPortrait === true ? 9 / 16 : 16 / 9);
  const isPortrait = effectiveRatio < 0.95;

  return (
    <dialog ref={dialogRef} closedby="any" aria-label="Studio video player">
      {current && resolved && (
        <div
          className={`relative bg-[#14110E] rounded-3xl overflow-hidden shadow-2xl border border-white/15 flex flex-col max-h-[92dvh] ${
            isPortrait ? 'w-[min(92dvw,460px)]' : 'w-[min(94dvw,980px)]'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 bg-[#1C1814]/95 border-b border-white/10 text-white">
            <div className="min-w-0">
              {current.category && (
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#E5C98B] font-semibold">
                  {current.category}
                </p>
              )}
              <h2 className="font-serif text-xl sm:text-2xl font-semibold truncate leading-tight">
                {current.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close video player"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* True-ratio player area */}
          <div className="relative bg-black flex items-center justify-center min-h-0 flex-1">
            {resolved.type === 'iframe' ? (
              <div
                className="w-full max-h-[78dvh]"
                style={{ aspectRatio: String(effectiveRatio) }}
              >
                <iframe
                  key={resolved.src}
                  src={resolved.src}
                  title={current.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            ) : resolved.type === 'video' ? (
              <>
                <video
                  key={resolved.src}
                  src={resolved.src}
                  poster={resolved.thumbnail || undefined}
                  controls
                  autoPlay
                  playsInline
                  preload="auto"
                  onLoadStart={() => setIsBuffering(true)}
                  onWaiting={() => setIsBuffering(true)}
                  onCanPlay={() => setIsBuffering(false)}
                  onPlaying={() => setIsBuffering(false)}
                  onError={() => setIsBuffering(false)}
                  onLoadedMetadata={(e) => {
                    const el = e.currentTarget;
                    if (el.videoWidth > 0 && el.videoHeight > 0) {
                      setMeasuredRatio(el.videoWidth / el.videoHeight);
                    }
                  }}
                  className="max-h-[78dvh] max-w-full w-auto h-auto object-contain"
                />
                {isBuffering && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                    <div className="w-12 h-12 rounded-full border-4 border-white/25 border-t-[#E5C98B] animate-spin" />
                  </div>
                )}
              </>
            ) : (
              <a
                href={resolved.src}
                target="_blank"
                rel="noopener noreferrer"
                className="p-10 text-center text-[#F2E5C9] inline-flex items-center gap-2"
              >
                Open Video <ExternalLink className="w-4 h-4" />
              </a>
            )}

            {activeIndex > 0 && (
              <button
                type="button"
                onClick={() => onChangeIndex?.(activeIndex - 1)}
                aria-label="Previous video"
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/15 transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {activeIndex < videos.length - 1 && (
              <button
                type="button"
                onClick={() => onChangeIndex?.(activeIndex + 1)}
                aria-label="Next video"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/15 transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {current.description && (
            <div className="px-5 py-3 bg-[#1C1814]/95 border-t border-white/10 text-xs text-[#D8CFC2]">
              {current.description}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

export default function StudioShowcaseSection({ showcase, eventInfo }) {
  const [activeVideoIndex, setActiveVideoIndex] = useState(null);
  const [activeVideoRatio, setActiveVideoRatio] = useState(null);
  const [videoRatios, setVideoRatios] = useState({});

  const videos = showcase?.videos || [];

  const handleMeasureVideo = (videoId, ratio) => {
    setVideoRatios((prev) => {
      if (prev[videoId] && Math.abs(prev[videoId] - ratio) < 0.01) return prev;
      return { ...prev, [videoId]: ratio };
    });
  };

  if (!showcase) return null;
  const studioName = showcase.studio_name || eventInfo?.studio_name || 'Our Studio';
  const profile = showcase.profile || {};
  const packages = showcase.packages || [];

  const indexedVideos = videos.map((video, originalIndex) => {
    const resolved = resolveVideoSource(video);
    const serverRatio =
      video.width > 0 && video.height > 0 ? video.width / video.height : null;
    const ratio =
      serverRatio ??
      videoRatios[video.id] ??
      (resolved.isPortrait === true ? 9 / 16 : 16 / 9);
    return {
      video,
      originalIndex,
      ratio,
      isPortrait: ratio < 0.95,
    };
  });

  const landscapeVideos = indexedVideos.filter((v) => !v.isPortrait);
  const portraitVideos = indexedVideos.filter((v) => v.isPortrait);

  const hasContact = Boolean(
    profile.phone ||
      profile.whatsapp ||
      profile.email ||
      profile.instagram_url ||
      profile.youtube_url ||
      profile.website_url ||
      profile.address ||
      profile.tagline
  );

  if (!videos.length && !packages.length && !hasContact) {
    return null;
  }

  const getInquireHref = (pkgName) => {
    const msg = `Hi ${studioName}! I saw your work at ${eventInfo?.bride_name || ''} & ${eventInfo?.groom_name || ''}'s wedding and would love details about the "${pkgName}" package.`;
    if (profile.whatsapp) return { href: buildWhatsappHref(profile.whatsapp, msg), external: true };
    if (profile.phone) return { href: `tel:${profile.phone}`, external: false };
    if (profile.email) {
      return {
        href: `mailto:${profile.email}?subject=${encodeURIComponent(`Inquiry: ${pkgName}`)}&body=${encodeURIComponent(msg)}`,
        external: false,
      };
    }
    return { href: '#studio-contact', external: false };
  };

  const showFloatingDock = Boolean(packages.length > 0 || profile.whatsapp || profile.phone || profile.email);
  const bookHref = packages.length > 0 ? '#studio-packages' : '#studio-contact';
  const whatsappDockHref = profile.whatsapp
    ? buildWhatsappHref(
        profile.whatsapp,
        `Hi ${studioName}! I saw your showcase at ${eventInfo?.bride_name || ''} & ${eventInfo?.groom_name || ''}'s wedding and would love to inquire about booking.`
      )
    : '';

  return (
    <div className="w-full pb-24 space-y-16 animate-fade-up">
      {/* Decorative divider */}
      <div className="max-w-5xl mx-auto px-4 flex items-center justify-center gap-4">
        <span className="h-px bg-[#DFD5C3] flex-1 max-w-[140px]" />
        <span className="text-[11px] uppercase tracking-[0.26em] text-[#B89352] font-semibold">
          {studioName}
        </span>
        <span className="h-px bg-[#DFD5C3] flex-1 max-w-[140px]" />
      </div>

      {/* UNIFIED FULL-SCREEN 3D CURVED SHOWCASE (mixed vertical & horizontal ratios) */}
      {indexedVideos.length > 0 && (
        <ShowcaseArcStage
          items={indexedVideos}
          studioName={studioName}
          isPlayerOpen={activeVideoIndex !== null}
          onMeasure={handleMeasureVideo}
          onOpen={(originalIndex, r) => {
            setActiveVideoRatio(r);
            setActiveVideoIndex(originalIndex);
          }}
        />
      )}

      {/* PACKAGES */}
      {packages.length > 0 && (
        <section id="studio-packages" className="max-w-5xl mx-auto px-4 space-y-6">
          <div className="text-center space-y-1.5">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89352] font-semibold inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Collections &amp; Pricing
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1F1B16]">
              Wedding Photography Packages
            </h2>
            <p className="text-xs sm:text-sm text-[#6F6559] max-w-lg mx-auto">
              Planning a celebration soon? Explore our tailored wedding coverage collections.
            </p>
          </div>

          <div
            className={`grid gap-6 ${
              packages.length === 1
                ? 'grid-cols-1 max-w-md mx-auto'
                : packages.length === 2
                  ? 'grid-cols-1 md:grid-cols-2 max-w-3xl mx-auto'
                  : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {packages.map((pkg) => {
              const inquire = getInquireHref(pkg.name);
              return (
                <article
                  key={pkg.id}
                  className={`rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-6 transition-all ${
                    pkg.is_featured
                      ? 'bg-[#1F1B16] text-white border-2 border-[#C5A059] shadow-[0_24px_48px_-20px_rgba(31,27,22,0.35)]'
                      : 'card-luxury text-[#1F1B16]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-serif text-2xl sm:text-3xl font-semibold leading-tight">
                          {pkg.name}
                        </h3>
                        {pkg.subtitle && (
                          <p
                            className={`text-xs mt-1 ${
                              pkg.is_featured ? 'text-[#D8CFC2]' : 'text-[#6F6559]'
                            }`}
                          >
                            {pkg.subtitle}
                          </p>
                        )}
                      </div>
                      {pkg.is_featured && (
                        <span className="px-2.5 py-1 rounded-full bg-[#C5A059] text-white text-[10px] font-semibold uppercase tracking-wide shrink-0">
                          Popular
                        </span>
                      )}
                    </div>

                    <p
                      className={`font-serif text-4xl font-semibold ${
                        pkg.is_featured ? 'text-[#E5C98B]' : 'text-[#A6803B]'
                      }`}
                    >
                      {pkg.price_label}
                    </p>

                    {pkg.features?.length > 0 && (
                      <ul className="space-y-2.5 pt-2">
                        {pkg.features.map((feat, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm">
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                                pkg.is_featured
                                  ? 'bg-[#C5A059]/25 text-[#E5C98B]'
                                  : 'bg-[#EFE5D1] text-[#A6803B]'
                              }`}
                            >
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                            <span className={pkg.is_featured ? 'text-[#EFE8DC]' : 'text-[#4F473E]'}>
                              {feat}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <a
                    href={inquire.href}
                    target={inquire.external ? '_blank' : undefined}
                    rel={inquire.external ? 'noopener noreferrer' : undefined}
                    className={`w-full py-3 px-5 text-xs font-semibold inline-flex items-center justify-center gap-2 rounded-full transition-transform hover:-translate-y-0.5 ${
                      pkg.is_featured ? 'btn-gold' : 'btn-ivory'
                    }`}
                  >
                    <MessageCircle className="w-4 h-4" />
                    Inquire About This Package
                  </a>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* CONTACT STUDIO */}
      {hasContact && (
        <section id="studio-contact" className="max-w-5xl mx-auto px-4">
          <div className="card-luxury p-7 sm:p-10 text-center space-y-6">
          <div className="space-y-2 max-w-xl mx-auto">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89352] font-semibold">
              Book Your Celebration
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1F1B16]">
              Contact {studioName}
            </h2>
            {profile.tagline && (
              <p className="text-sm text-[#5F564B] leading-relaxed">{profile.tagline}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {profile.whatsapp && (
              <a
                href={buildWhatsappHref(
                  profile.whatsapp,
                  `Hi ${studioName}! I discovered your work through the wedding gallery and would love to discuss booking.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-gold px-6 py-3 text-xs sm:text-sm inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                Chat on WhatsApp
              </a>
            )}
            {profile.phone && (
              <a
                href={`tel:${profile.phone}`}
                className="btn-ivory px-6 py-3 text-xs sm:text-sm inline-flex items-center gap-2"
              >
                <Phone className="w-4 h-4 text-[#A6803B]" />
                {profile.phone}
              </a>
            )}
            {profile.email && (
              <a
                href={`mailto:${profile.email}`}
                className="btn-ivory px-6 py-3 text-xs sm:text-sm inline-flex items-center gap-2"
              >
                <Mail className="w-4 h-4 text-[#A6803B]" />
                {profile.email}
              </a>
            )}
          </div>

          {(profile.instagram_url || profile.youtube_url || profile.website_url) && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {profile.instagram_url && (
                <a
                  href={profile.instagram_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F4EFE6] hover:bg-[#EFE5D1] text-xs font-medium text-[#1F1B16] transition-colors"
                >
                  <Instagram className="w-3.5 h-3.5 text-[#A6803B]" />
                  Instagram
                </a>
              )}
              {profile.youtube_url && (
                <a
                  href={profile.youtube_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F4EFE6] hover:bg-[#EFE5D1] text-xs font-medium text-[#1F1B16] transition-colors"
                >
                  <Youtube className="w-3.5 h-3.5 text-[#A6803B]" />
                  YouTube
                </a>
              )}
              {profile.website_url && (
                <a
                  href={profile.website_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F4EFE6] hover:bg-[#EFE5D1] text-xs font-medium text-[#1F1B16] transition-colors"
                >
                  <Globe className="w-3.5 h-3.5 text-[#A6803B]" />
                  Website
                </a>
              )}
            </div>
          )}

          {profile.address && (
            <p className="text-xs text-[#6F6559] inline-flex items-center justify-center gap-1.5 pt-1">
              <MapPin className="w-3.5 h-3.5 text-[#B89352] shrink-0" />
              {profile.address}
            </p>
          )}
          </div>
        </section>
      )}

      {/* Floating Luxury Action Dock (bottom-right) */}
      {showFloatingDock && (
        <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-2.5">
          {(packages.length > 0 || hasContact) && (
            <a
              href={bookHref}
              className="group inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-[#191512]/90 backdrop-blur-md border border-[#C5A059]/60 text-[#FBF9F4] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.45)] hover:bg-[#191512] hover:border-[#E5C98B] transition-all text-xs font-semibold"
            >
              <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#D4B06A] to-[#A6803B] text-white flex items-center justify-center shrink-0">
                <CalendarCheck className="w-4 h-4" />
              </span>
              Book Now
            </a>
          )}
          {whatsappDockHref && (
            <a
              href={whatsappDockHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-[#191512]/90 backdrop-blur-md border border-emerald-500/45 text-[#FBF9F4] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.45)] hover:bg-[#191512] hover:border-emerald-400 transition-all text-xs font-semibold"
            >
              <span className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4" />
              </span>
              Chat on WhatsApp
            </a>
          )}
        </div>
      )}

      {/* Full-screen true-ratio floating video player */}
      <VideoPlayerDialog
        videos={videos}
        activeIndex={activeVideoIndex}
        activeRatio={activeVideoRatio}
        onClose={() => {
          setActiveVideoIndex(null);
          setActiveVideoRatio(null);
        }}
        onChangeIndex={(i) => {
          setActiveVideoRatio(null);
          setActiveVideoIndex(i);
        }}
      />
    </div>
  );
}
