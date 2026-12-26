"use client";

import { useEffect, useState } from "react";

export default function SplashOverlay({ onDone }: { onDone: () => void }) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const t1 = window.setTimeout(() => setFading(true), 850);
    const t2 = window.setTimeout(() => onDone(), 1200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onDone]);

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[var(--mf-bg)] transition-opacity duration-300 ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="relative flex flex-col items-center">
        <div
          className="absolute -inset-12 rounded-full blur-3xl opacity-55"
          style={{
            background:
              "radial-gradient(circle, rgba(74,222,128,0.32), rgba(34,211,238,0.20) 55%, transparent 75%)",
          }}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icons/icon-512.png"
          alt="Infinity Stream"
          className="relative h-28 w-28 rounded-3xl shadow-2xl transition-transform duration-700 scale-100"
        />
      </div>
    </div>
  );
}
