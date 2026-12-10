"use client";

import { useEffect, useRef } from "react";

// 마우스와 반대 방향으로 움직이는 최대 거리(px). 이미지를 이보다 크게(-inset-6 = 24px) 펼쳐 가장자리가 비지 않게 한다.
const MAX_SHIFT = 16;

// 로그인·회원가입 화면 배경(도시 사진 + 마우스 parallax).
// mousemove마다 state를 바꾸면 매번 다시 렌더링되므로, rAF 안에서 DOM의 transform만 바꾼다.
export function AuthBackground() {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    // 터치 기기(마우스 없음)와 '동작 줄이기' 설정에서는 움직이지 않는다.
    const canMove = window.matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)");
    if (!layer || !canMove.matches) return;

    let frame = 0;
    const onMove = (e: MouseEvent) => {
      const x = e.clientX / window.innerWidth - 0.5;
      const y = e.clientY / window.innerHeight - 0.5;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        layer.style.transform = `translate3d(${(-x * 2 * MAX_SHIFT).toFixed(1)}px, ${(-y * 2 * MAX_SHIFT).toFixed(1)}px, 0)`;
      });
    };

    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        ref={layerRef}
        className="absolute -inset-6 bg-[url(/images/auth/login-city-light.webp)] bg-cover bg-bottom transition-transform duration-300 ease-out will-change-transform dark:bg-[url(/images/auth/login-city-dark.webp)]"
      />
    </div>
  );
}
