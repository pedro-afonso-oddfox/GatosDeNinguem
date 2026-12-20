"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useUiText } from "./UiText";
import { photoFocus, photoSizes, SIZES_FULL } from "../photoSizes";

export interface CarouselSlide { src: string; alt: string; caption?: string; /** The point kept in view (see photoFocus). */ focus?: { x: number; y: number } }

interface CarouselProps {
  slides: CarouselSlide[];
  /** Accessible name, e.g. "Fotografias do gatil". */
  label: string;
  /** Move on by itself. Never happens for people who ask their device for reduced motion. */
  autoplay?: boolean;
  intervalSeconds?: number;
  /** Opening photos of a page: taller, and the first photo loads before anything else. */
  hero?: boolean;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** Phones keep opening photos still: nothing moves while people read the welcome below them. */
const wideScreen = () => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 60rem)").matches;

/**
 * Full-width photo carousel. Built on native horizontal scrolling with snap points, so it
 * still works by swiping (or scrolling) without JavaScript; buttons and autoplay are an extra.
 */
export function Carousel({ slides, label, autoplay = false, intervalSeconds = 6, hero = false }: CarouselProps) {
  const track = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const text = useUiText();
  const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false); // pointer over it or keyboard focus inside: never move under someone's hand
  /** Photos that may download: the one on show and, once people reach for the carousel, its neighbours. Saves the
   * data of photos nobody swipes to (phones never move on by themselves). Once loaded, a photo stays. */
  const [wanted, setWanted] = useState<ReadonlySet<number>>(() => new Set([0]));
  const count = slides.length;
  const want = useCallback((...at: number[]) => {
    setWanted((had) => {
      const next = at.map((i) => (i + count) % count).filter((i) => !had.has(i));
      return next.length ? new Set([...had, ...next]) : had;
    });
  }, [count]);

  useEffect(() => { setPlaying(autoplay && count > 1 && !reducedMotion() && (!hero || wideScreen())); }, [autoplay, count, hero]);

  const go = useCallback((to: number) => {
    const el = track.current;
    if (!el || !count) return;
    const i = (to + count) % count;
    want(i);
    el.scrollTo?.({ left: i * el.clientWidth, behavior: reducedMotion() ? "auto" : "smooth" });
    setIndex(i);
  }, [count, want]);

  // Moving on by itself: the next photo is fetched while this one shows.
  useEffect(() => { if (playing) want(index, index + 1); }, [playing, index, want]);

  useEffect(() => {
    if (!playing || held) return;
    const t = window.setInterval(() => { if (!document.hidden) go(index + 1); }, intervalSeconds * 1000);
    return () => window.clearInterval(t);
  }, [playing, held, index, intervalSeconds, go]);

  function onScroll() {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    setIndex(i);
    want(i, i + 1);
  }
  /** Someone touches, points at or tabs into the carousel: get the photos either side ready. */
  const reach = () => want(index - 1, index, index + 1);

  if (!count) return null;
  return (
    <section
      className={hero ? "gn-carousel gn-carousel--hero" : "gn-carousel"}
      aria-roledescription={text.carousel}
      aria-label={label}
      onPointerEnter={() => { setHeld(true); reach(); }}
      onPointerDown={reach}
      onTouchStart={reach}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => { setHeld(true); reach(); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHeld(false); }}
    >
      {/* Focusable so the photos can be scrolled with the arrow keys. */}
      <ul ref={track} className="gn-carousel__track" onScroll={onScroll} tabIndex={0} aria-label={text.photos}>
        {slides.map((s, i) => (
          <li key={`${s.src}-${i}`} className={i === index ? "gn-carousel__slide is-active" : "gn-carousel__slide"} aria-roledescription={text.slide} aria-label={text.slideOf(i + 1, count)} aria-hidden={i !== index ? true : undefined}>
            {wanted.has(i)
              ? <img src={s.src} alt={s.alt} loading={i === 0 ? "eager" : "lazy"} fetchPriority={hero && i === 0 ? "high" : undefined} {...photoSizes(s.src, SIZES_FULL)} {...photoFocus(s.focus)} />
              : <noscript><img src={s.src} alt={s.alt} loading="lazy" {...photoFocus(s.focus)} /></noscript>}
            {s.caption ? <p className="gn-carousel__caption">{s.caption}</p> : null}
          </li>
        ))}
      </ul>
      {count > 1 ? (
        <div className="gn-carousel__controls">
          <button type="button" className="gn-carousel__btn" onClick={() => go(index - 1)} aria-label={text.previousPhoto}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <span className="gn-carousel__count" aria-live={playing ? "off" : "polite"}>{index + 1} / {count}</span>
          <button type="button" className="gn-carousel__btn" onClick={() => go(index + 1)} aria-label={text.nextPhoto}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
          {autoplay ? (
            <button type="button" className="gn-carousel__btn gn-carousel__btn--play" onClick={() => setPlaying(!playing)} aria-label={playing ? text.stopAutoplay : text.startAutoplay}>
              {playing
                ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12" /></svg>
                : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>}
            </button>
          ) : null}
        </div>
      ) : null}
      {/* One dot per photo: shows there are more, and each can be tapped, so nobody has to know about swiping.
          Shown where the arrows are hidden (opening photos on phones). */}
      {count > 1 ? (
        <div className="gn-carousel__dots">
          {slides.map((s, i) => (
            <button key={`${s.src}-${i}`} type="button" className="gn-carousel__dot" onClick={() => go(i)} aria-label={text.photoOf(i + 1, count)} aria-current={i === index ? true : undefined}>
              <span aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
