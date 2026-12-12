import { useEffect, useState, type CSSProperties } from "react";

const colors = [
  "#67be96",
  "#eab65b",
  "#9b8bd4",
  "#e58e9b",
  "#70b9e8",
  "#f2ce75",
];
const random = (min: number, max: number) => min + Math.random() * (max - min);

export function CompletionCelebration() {
  const [visible, setVisible] = useState(true);
  // Generate a fresh shower for each celebration, stable across renders.
  const [particles] = useState(() =>
    Array.from(
      { length: 100 },
      () =>
        ({
          "--x": `${random(1, 99)}vw`,
          "--drift": `${random(-180, 180)}px`,
          "--sway": `${random(-90, 90)}px`,
          "--delay": `${random(0, 800)}ms`,
          "--duration": `${random(2400, 3300)}ms`,
          "--width": `${random(5, 10)}px`,
          "--height": `${random(7, 17)}px`,
          "--radius": Math.random() < 0.25 ? "50%" : "2px",
          "--color": colors[Math.floor(Math.random() * colors.length)],
          "--start-turn": `${random(-180, 180)}deg`,
          "--turn": `${random(500, 1200) * (Math.random() < 0.5 ? -1 : 1)}deg`,
        }) as CSSProperties,
    ),
  );
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 4200);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <div className="completion-celebration" aria-hidden="true">
      {particles.map((style, index) => (
        <i key={index} style={style} />
      ))}
    </div>
  );
}
