import React, { useEffect, useRef } from "react";
import { annotate } from "rough-notation";
import { useReducedMotion } from "@/hooks/useReducedMotion";

export function RoughAccent({
  children,
  type = "underline",
  color = "#C99A3B",
  strokeWidth = 2,
  className = "",
}) {
  const spanRef = useRef(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (prefersReduced || !spanRef.current) return;
    const annotation = annotate(spanRef.current, {
      type,
      color,
      strokeWidth,
      animationDuration: 420,
      padding: 2,
      multiline: true,
    });
    const timer = setTimeout(() => annotation.show(), 220);
    return () => {
      clearTimeout(timer);
      annotation.remove();
    };
  }, [type, color, strokeWidth, prefersReduced]);

  return (
    <span ref={spanRef} className={className}>
      {children}
    </span>
  );
}
