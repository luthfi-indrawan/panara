import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import WAVES from "vanta/dist/vanta.waves.min";
import { useReducedMotion } from "@/hooks/useReducedMotion";

export function VantaWavesBackground({ className = "", children }) {
  const elRef = useRef(null);
  const vantaRef = useRef(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (prefersReduced || !elRef.current) return;

    let effect = null;
    try {
      effect = WAVES({
        THREE,
        el: elRef.current,
        mouseControls: true,
        touchControls: true,
        gyroControls: false,
        minHeight: 200.0,
        minWidth: 200.0,
        scale: 1.0,
        scaleMobile: 1.0,
        color: 0x16335e,
        backgroundColor: 0x0b1628,
        shininess: 22.0,
        waveHeight: 14.0,
        waveSpeed: 0.45,
        zoom: 0.85,
      });
      vantaRef.current = effect;
    } catch {
      // Graceful fallback to Deep Navy solid background if WebGL unavailable
    }

    return () => {
      if (vantaRef.current) {
        try {
          vantaRef.current.destroy();
        } catch {
          // Safe cleanup under React StrictMode
        }
        vantaRef.current = null;
      }
    };
  }, [prefersReduced]);

  return (
    <div
      ref={elRef}
      className={`relative bg-surface-navy-deep overflow-hidden ${className}`}
    >
      <div className="relative z-10">{children}</div>
    </div>
  );
}
