"use client";

import { useEffect } from "react";

const DUREE_ANIMATION = 700;

export default function DataRefreshMotion() {
  useEffect(() => {
    let timer: number | null = null;

    const relancerAnimation = () => {
      document.documentElement.classList.remove("fipa-data-refreshing");
      void document.documentElement.offsetWidth;
      document.documentElement.classList.add("fipa-data-refreshing");
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        document.documentElement.classList.remove("fipa-data-refreshing");
        timer = null;
      }, DUREE_ANIMATION);
    };

    window.addEventListener("fipa:data-refresh", relancerAnimation);
    window.addEventListener("fipa:navigation", relancerAnimation);
    return () => {
      window.removeEventListener("fipa:data-refresh", relancerAnimation);
      window.removeEventListener("fipa:navigation", relancerAnimation);
      if (timer !== null) window.clearTimeout(timer);
      document.documentElement.classList.remove("fipa-data-refreshing");
    };
  }, []);

  return null;
}
