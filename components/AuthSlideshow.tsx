"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const slides = [
  "/auth-slides/IMG1.png",
  "/auth-slides/IMG2.png",
  "/auth-slides/IMG3.png",
  "/auth-slides/IMG4.png",
  "/auth-slides/IMG5.png",
];

export default function AuthSlideshow() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % slides.length);
    }, 7000);

    return () => window.clearInterval(interval);
  }, []);

  return (
    <div className="relative min-h-[250px] overflow-hidden bg-[#1c6943] lg:min-h-full">
      {slides.map((src, index) => (
        <Image
          key={src}
          src={src}
          alt=""
          fill
          priority={index === 0}
          unoptimized
          sizes="(max-width: 1023px) 100vw, 45vw"
          className={`object-cover transition-opacity duration-[1400ms] ease-in-out ${
            activeIndex === index ? "opacity-100" : "opacity-0"
          }`}
        />
      ))}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-[#104c30]/30 via-transparent to-[#264387]/10" />
    </div>
  );
}
