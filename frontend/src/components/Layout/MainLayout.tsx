import { ReactNode, useState, useEffect, useRef, type CSSProperties } from "react";
import { useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import Header from "./Header";
import { useAppContext } from "../../contexts/AppContext";
import { usePhotosContext } from "../../contexts/PhotosContext";
import { useIdleDetection } from "../../hooks/useIdleDetection";
import { useMinuteClock } from "../../hooks/useMinuteClock";
import { useWeeklyWeather, useIsNight, getWeatherIcon } from "../../hooks/useWeeklyWeather";

function SleepModeTime() {
  const { settings } = useAppContext();
  const time = useMinuteClock();
  const scale = settings.screensaverTimeDisplayScale ?? 50;
  const sizeClass =
    scale <= 20 ? "text-2xl" :
    scale <= 40 ? "text-3xl" :
    scale <= 60 ? "text-4xl" :
    scale <= 80 ? "text-5xl" : "text-7xl";

  return (
    <div
      className={`absolute top-4 right-4 px-4 py-3 rounded-xl bg-black/50 text-white font-medium tabular-nums pointer-events-none ${sizeClass}`}
      aria-live="polite"
    >
      {time}
    </div>
  );
}

function SleepModeWeather() {
  const { settings } = useAppContext();
  const isNight = useIsNight();
  const week = useWeeklyWeather();
  const scale = settings.screensaverWeatherDisplayScale ?? 50;
  const transformScale =
    scale <= 50
      ? 0.7 + (scale / 50) * 0.3
      : 1 + ((scale - 50) / 50) * 1;

  if (week.length === 0) return null;

  return (
    <div
      className="absolute bottom-4 left-1/2 px-4 py-3 rounded-2xl bg-black/50 text-white pointer-events-none"
      style={{
        transform: `translateX(-50%) scale(${transformScale})`,
        transformOrigin: "bottom center",
      }}
      aria-label="Weekly weather forecast"
    >
      <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
        {week.map((day) => (
          <div
            key={day.dayLabel}
            className="flex flex-col items-center gap-0.5 min-w-[3rem]"
          >
            <span className="text-xs font-medium opacity-90">{day.dayLabel}</span>
            <span className="text-lg" aria-hidden>
              {getWeatherIcon(day.condition, isNight && day.dayLabel === "Today")}
            </span>
            <span className="text-sm font-medium">
              {[day.tempMin, day.tempMax].filter((t) => t !== null).map((t) => `${t}°`).join(" / ")}
            </span>
            <span className="text-xs opacity-80">
              {day.precipitation !== null ? `${day.precipitation}%` : ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ScreenSaverOverlay() {
  const { settings, screensaverTriggered, setScreensaverTriggered } = useAppContext();
  const { photos } = usePhotosContext();
  const { isIdle, reset } = useIdleDetection(
    settings.screensaverIdleMinutes,
    settings.screensaverEnabled,
    photos.length > 0
  );
  const intervalMs =
    (settings.screensaverSlideshowIntervalUnit ?? "seconds") === "minutes"
      ? (settings.screensaverSlideshowIntervalMinutes ?? 1) * 60 * 1000
      : (settings.screensaverSlideshowIntervalSeconds ?? 5) * 1000;
  const durationMs = settings.screensaverTransitionDurationMs ?? 800;
  const transitionType = settings.screensaverTransitionType ?? "fade";

  // Two image layers. Only the hidden layer ever gets a new photo, so nothing on screen is swapped.
  const [deck, setDeck] = useState({ slots: [0, 1], front: 0, moving: false });
  const transitionEndRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isIdle && !screensaverTriggered) return;
    setDeck({ slots: [0, 1], front: 0, moving: false });
    if (photos.length <= 1) return;
    const id = setInterval(() => {
      setDeck((d) => ({ ...d, front: 1 - d.front, moving: true }));
      // When the transition is done, load the following photo into the hidden layer.
      transitionEndRef.current = setTimeout(() => {
        setDeck((d) => {
          const slots = [...d.slots];
          slots[1 - d.front] = slots[d.front] + 1;
          return { slots, front: d.front, moving: false };
        });
      }, transitionType === "none" ? 0 : durationMs);
    }, intervalMs);
    return () => {
      clearInterval(id);
      if (transitionEndRef.current) clearTimeout(transitionEndRef.current);
    };
  }, [isIdle, screensaverTriggered, photos.length, intervalMs, durationMs, transitionType]);

  const show = photos.length > 0 && ((isIdle && settings.screensaverEnabled) || screensaverTriggered);
  const photoAt = (slot: number) => photos[deck.slots[slot] % photos.length];
  const currentPhoto = photoAt(deck.front);

  const layerStyle = (slot: number): CSSProperties => {
    const isFront = deck.front === slot;
    // A hidden layer that is not moving is repositioned instantly.
    const duration = isFront || deck.moving ? `${durationMs}ms` : "0ms";
    const base = { "--ss-duration": duration } as CSSProperties;
    if (transitionType === "slide") {
      // Incoming photo enters from the right, outgoing leaves to the left.
      const x = isFront ? "0" : deck.moving ? "-100%" : "100%";
      return { ...base, transitionProperty: "transform", transform: `translateX(${x})` };
    }
    return { ...base, transitionProperty: "opacity", opacity: isFront ? 1 : 0 };
  };

  const dismiss = () => {
    if (transitionEndRef.current) clearTimeout(transitionEndRef.current);
    transitionEndRef.current = null;
    reset();
    setScreensaverTriggered(false);
  };

  if (!show) return null;

  const singleImage = transitionType === "none" || photos.length === 1;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black flex items-center justify-center"
      onClick={dismiss}
      onKeyDown={(e) => { if (e.key === "Escape") dismiss(); }}
      role="button"
      tabIndex={0}
      aria-label="Screen saver active, click to exit"
    >
      {singleImage ? (
        <img
          src={currentPhoto?.url}
          alt={currentPhoto?.caption || "Slideshow"}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          draggable={false}
          decoding="async"
        />
      ) : (
        [0, 1].map((slot) => (
          <img
            key={slot}
            src={photoAt(slot)?.url}
            alt={deck.front === slot ? photoAt(slot)?.caption || "Slideshow" : ""}
            aria-hidden={deck.front !== slot}
            className="screensaver-layer absolute inset-0 w-full h-full object-cover pointer-events-none"
            style={layerStyle(slot)}
            draggable={false}
            decoding="async"
          />
        ))
      )}
      <SleepModeTime />
      <SleepModeWeather />
    </div>
  );
}

interface MainLayoutProps {
  children: ReactNode;
}

export default function MainLayout({ children }: MainLayoutProps) {
  const { pathname } = useLocation();
  const { settings, isLocked, setIsLocked } = useAppContext();
  const { isIdle } = useIdleDetection(
    settings.autoRelockMinutes,
    !!(settings.lockEnabled && !isLocked && settings.autoRelockEnabled)
  );

  useEffect(() => {
    if (isIdle) setIsLocked(true);
  }, [isIdle, setIsLocked]);

  const isCalendar = pathname.includes("calendar");
  return (
    <div
      className={`flex bg-skydark-bg font-sans text-skydark-text max-w-full ${
        isCalendar ? "h-[100dvh] overflow-hidden" : "min-h-[100dvh]"
      }`}
    >
      <Sidebar />
      <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
        <Header />
        <main
          className={`flex-1 p-3 sm:p-6 min-h-0 ${
            isCalendar ? "overflow-hidden pb-[calc(4.0625rem+var(--sk-safe-bottom))] md:pb-6" : "pb-[calc(6rem+var(--sk-safe-bottom))] md:pb-6 overflow-auto"
          }`}
        >
          {children}
        </main>
      </div>
      <Sidebar mobile />
      <ScreenSaverOverlay />
    </div>
  );
}
