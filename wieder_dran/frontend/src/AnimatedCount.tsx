import { useEffect, useRef, useState } from "react";

export function AnimatedCount({ value }: { value: number }) {
  const [displayed, setDisplayed] = useState(value);
  const [direction, setDirection] = useState<"up" | "down" | null>(null);
  const current = useRef(value);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const from = current.current;
    let frame = 0;
    const update = (next: number) => {
      current.current = next;
      setDisplayed(next);
    };
    const finish = () => {
      cancelAnimationFrame(frame);
      setDirection(null);
      update(value);
    };
    const onMotionChange = () => {
      if (media.matches) finish();
    };
    if (media.matches || from === value) {
      finish();
      return;
    }
    setDirection(value > from ? "up" : "down");
    const duration = Math.min(2100, 1100 + Math.abs(value - from) * 70);
    let started: number | undefined;
    const tick = (now: number) => {
      started ??= now;
      const progress = Math.min(1, (now - started) / duration);
      update(Math.round(from + (value - from) * progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    media.addEventListener("change", onMotionChange);
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", onMotionChange);
    };
  }, [value]);

  return (
    <strong className="animated-count" aria-label={String(value)}>
      <span
        key={displayed}
        aria-hidden="true"
        className={direction ? `count-step count-${direction}` : undefined}
      >
        {displayed}
      </span>
    </strong>
  );
}
