import { useEffect, useRef, useState } from 'react';
import './Aquarium404Page.css';

interface Digit {
  ch: string;
  s: number;
  home: { x: number; y: number };
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  dragging?: boolean;
}

interface Fish {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  h: number;
}

interface Bubble {
  x: number;
  y: number;
  r: number;
  v: number;
}

export default function Aquarium404Page() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tankRef = useRef<HTMLDivElement | null>(null);
  const [winter, setWinter] = useState(false);
  const winterRef = useRef(false);
  const shakeFnRef = useRef<((p?: number) => void) | null>(null);
  const resetDigitsRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    winterRef.current = winter;
  }, [winter]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    let W = 0;
    let H = 0;
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    let freeze = 0;
    let t = 0;
    let rafId = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const digs: Digit[] = [];
    function layout() {
      const s = Math.min(W / 3.6, H * 0.34);
      const y = H * 0.62 - s / 2;
      const gap = s * 1.05;
      const x0 = W / 2 - gap;
      const keep = digs.length === 3;
      ['4', '0', '4'].forEach((ch, i) => {
        const home = { x: x0 + i * gap, y: y + s / 2 };
        if (keep) {
          const d = digs[i];
          d.home = home;
          d.s = s;
        } else {
          digs[i] = {
            ch,
            s,
            home,
            x: home.x,
            y: home.y,
            vx: 0,
            vy: 0,
            a: [-0.12, 0.05, 0.1][i],
            va: 0,
          };
        }
      });
    }

    function size() {
      if (!cv || !ctx) return;
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = W * DPR;
      cv.height = H * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      layout();
    }

    const fish: Fish[] = [];
    function mkFish(n: number) {
      fish.length = 0;
      for (let i = 0; i < n; i++) {
        fish.push({
          x: Math.random() * W,
          y: H * 0.3 + Math.random() * H * 0.4,
          vx: (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.7),
          vy: 0,
          r: 7 + Math.random() * 5,
          h: 200 + Math.random() * 30,
        });
      }
    }

    const bubbles: Bubble[] = [];
    function mkBubbles() {
      bubbles.length = 0;
      for (let i = 0; i < 30; i++) {
        bubbles.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: 1 + Math.random() * 3,
          v: 0.2 + Math.random() * 0.6,
        });
      }
    }

    const crab = { x: 60, dir: 1 };

    function shake(p = 1) {
      if (freeze > 0.6) return;
      digs.forEach((d) => {
        d.vx += (Math.random() - 0.5) * 14 * p;
        d.vy -= (6 + Math.random() * 8) * p;
        d.va += (Math.random() - 0.5) * 0.25 * p;
      });
      fish.forEach((f) => {
        f.vx += (Math.random() - 0.5) * 6 * p;
        f.vy += (Math.random() - 0.5) * 6 * p;
      });
    }

    shakeFnRef.current = shake;
    resetDigitsRef.current = () => {
      digs.forEach((d) => {
        d.vx = d.vy = d.va = 0;
        d.x = d.home.x;
        d.y = d.home.y;
        d.a = 0;
      });
    };

    // Phone shake
    let lx = 0;
    let ly = 0;
    let lz = 0;
    let lt = 0;
    let motionListening = false;

    function onMotion(e: DeviceMotionEvent) {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const now = Date.now();
      if (now - lt < 100) return;
      const d =
        Math.abs((a.x ?? 0) - lx) +
        Math.abs((a.y ?? 0) - ly) +
        Math.abs((a.z ?? 0) - lz);
      lx = a.x ?? 0;
      ly = a.y ?? 0;
      lz = a.z ?? 0;
      lt = now;
      if (d > 28) shake(Math.min(d / 30, 2));
    }

    function enableMotion() {
      const DME = window.DeviceMotionEvent as typeof DeviceMotionEvent & {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DME !== 'undefined' && typeof DME.requestPermission === 'function') {
        DME.requestPermission()
          .then((r) => {
            if (r === 'granted' && !motionListening) {
              window.addEventListener('devicemotion', onMotion);
              motionListening = true;
            }
          })
          .catch(() => {});
      } else if (!motionListening) {
        window.addEventListener('devicemotion', onMotion);
        motionListening = true;
      }
    }

    function onFirstPointerDown() {
      enableMotion();
      window.removeEventListener('pointerdown', onFirstPointerDown);
    }
    window.addEventListener('pointerdown', onFirstPointerDown, { once: true });

    // Window drag shake (desktop)
    let wx = window.screenX;
    let wy = window.screenY;
    const intervalId = window.setInterval(() => {
      const d = Math.abs(window.screenX - wx) + Math.abs(window.screenY - wy);
      wx = window.screenX;
      wy = window.screenY;
      if (d > 25) shake(Math.min(d / 60, 2));
    }, 80);

    // Pointer drag on digits
    let drag: Digit | null = null;
    function onCanvasPointerDown(e: PointerEvent) {
      if (!cv) return;
      const r = cv.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      drag = digs.find((d) => Math.abs(px - d.x) < d.s * 0.45 && Math.abs(py - d.y) < d.s * 0.55) || null;
      if (drag) {
        drag.dragging = true;
        cv.setPointerCapture(e.pointerId);
      }
    }
    function onCanvasPointerMove(e: PointerEvent) {
      if (!drag || !cv) return;
      const r = cv.getBoundingClientRect();
      drag.vx = (e.clientX - r.left - drag.x) * 0.3;
      drag.vy = (e.clientY - r.top - drag.y) * 0.3;
      drag.x = e.clientX - r.left;
      drag.y = e.clientY - r.top;
    }
    function onCanvasPointerUp() {
      if (drag) {
        drag.dragging = false;
        drag = null;
      }
    }

    cv.addEventListener('pointerdown', onCanvasPointerDown);
    cv.addEventListener('pointermove', onCanvasPointerMove);
    cv.addEventListener('pointerup', onCanvasPointerUp);

    function drawDigit(d: Digit) {
      if (!ctx) return;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.a);
      ctx.font = `700 ${d.s * 1.25}px Georgia,serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const g = ctx.createLinearGradient(0, -d.s / 2, 0, d.s / 2);
      if (winterRef.current) {
        g.addColorStop(0, 'rgba(255,255,255,.95)');
        g.addColorStop(1, 'rgba(150,205,235,.85)');
      } else {
        g.addColorStop(0, 'rgba(235,245,252,.92)');
        g.addColorStop(1, 'rgba(170,200,220,.7)');
      }
      ctx.shadowColor = 'rgba(0,0,0,.35)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = g;
      ctx.fillText(d.ch, 0, 0);
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.strokeText(d.ch, 0, 0);
      ctx.restore();
    }

    function drawFish(f: Fish) {
      if (!ctx) return;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(f.vx < 0 ? -1 : 1, 1);
      ctx.fillStyle = winterRef.current ? 'hsl(195 70% 60%)' : `hsl(${f.h} 85% 55%)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, f.r * 1.6, f.r, 0, 0, 7);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-f.r * 1.4, 0);
      ctx.lineTo(-f.r * 2.5, -f.r * 0.9);
      ctx.lineTo(-f.r * 2.5, f.r * 0.9);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(f.r * 0.9, -f.r * 0.2, f.r * 0.22, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(f.r * 0.95, -f.r * 0.2, f.r * 0.1, 0, 7);
      ctx.fill();
      ctx.restore();
    }

    function drawCrab() {
      if (!ctx) return;
      const y = H - H * 0.09 - 8;
      const x = crab.x;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = winterRef.current ? '#9fd0e6' : '#e2603c';
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 12, 0, 0, 7);
      ctx.fill();
      ctx.fillRect(-26, -14, 8, 8);
      ctx.fillRect(18, -14, 8, 8);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 3;
      for (let i = -1; i <= 1; i += 2) {
        for (let k = 0; k < 3; k++) {
          const w = Math.sin(t * 0.2 + k) * 3;
          ctx.beginPath();
          ctx.moveTo(i * 14, 4);
          ctx.lineTo(i * (24 + k * 3), 10 + w);
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#000';
      ctx.fillRect(-7, -12, 3, 3);
      ctx.fillRect(4, -12, 3, 3);
      ctx.restore();
    }

    function frame() {
      if (!ctx) return;
      t++;
      ctx.clearRect(0, 0, W, H);
      freeze += ((winterRef.current ? 1 : 0) - freeze) * 0.02;
      const floor = H - H * 0.09;

      // Waterline
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const y = H * 0.2 + Math.sin(x * 0.02 + t * 0.03) * 3;
        if (x) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();

      // Bubbles
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      bubbles.forEach((b) => {
        b.y -= b.v;
        b.x += Math.sin((t + b.y) * 0.02) * 0.2;
        if (b.y < H * 0.2) {
          b.y = floor;
          b.x = Math.random() * W;
        }
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, 7);
        ctx.fill();
      });

      // Digits
      digs.forEach((d) => {
        if (!d.dragging) {
          const fz = 1 - freeze;
          d.vy += (d.home.y - d.y) * 0.0015 * fz;
          d.vx += (d.home.x - d.x) * 0.0015 * fz;
          d.vy += Math.sin(t * 0.03 + d.home.x) * 0.012 * fz;
          d.va += (0 - d.a) * 0.002 * fz;
          d.vx *= 0.96;
          d.vy *= 0.96;
          d.va *= 0.96;
          d.x += d.vx * fz;
          d.y += d.vy * fz;
          d.a += d.va * fz;
          const m = d.s * 0.5;
          if (d.x < m) {
            d.x = m;
            d.vx *= -0.5;
          }
          if (d.x > W - m) {
            d.x = W - m;
            d.vx *= -0.5;
          }
          if (d.y < H * 0.2 + m * 0.6) {
            d.y = H * 0.2 + m * 0.6;
            d.vy *= -0.4;
          }
          if (d.y > floor - m * 0.7) {
            d.y = floor - m * 0.7;
            d.vy *= -0.3;
          }
        }
        drawDigit(d);
      });

      // Sand
      ctx.fillStyle = winterRef.current ? '#dfeaf0' : '#c9b58a';
      ctx.fillRect(0, floor, W, H - floor);

      // Fish
      fish.forEach((f) => {
        const fz = 1 - freeze * 0.9;
        f.vy += Math.sin(t * 0.02 + f.x * 0.01) * 0.01 * fz;
        f.vy *= 0.97;
        f.x += f.vx * fz;
        f.y += f.vy * fz;
        const lim = H * 0.22;
        const bot = floor - 20;
        if (f.y < lim) f.vy += 0.1;
        if (f.y > bot) f.vy -= 0.1;
        if (f.x > W + 30) f.x = -30;
        if (f.x < -30) f.x = W + 30;
        if (Math.abs(f.vx) < 0.4) f.vx = Math.sign(f.vx || 1) * 0.5;
        drawFish(f);
      });

      crab.x += crab.dir * 0.4 * (1 - freeze);
      if (crab.x > W * 0.35) crab.dir = -1;
      if (crab.x < 40) crab.dir = 1;
      drawCrab();

      // Frost overlay
      if (freeze > 0.01) {
        ctx.fillStyle = `rgba(215,240,252,${freeze * 0.22})`;
        ctx.fillRect(0, H * 0.2, W, H);
        const ig = ctx.createLinearGradient(0, H * 0.17, 0, H * 0.27);
        ig.addColorStop(0, `rgba(255,255,255,${freeze * 0.9})`);
        ig.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = ig;
        ctx.fillRect(0, H * 0.17, W, H * 0.1);
      }

      rafId = window.requestAnimationFrame(frame);
    }

    function onResize() {
      size();
      mkBubbles();
    }

    window.addEventListener('resize', onResize);
    size();
    mkFish(8);
    mkBubbles();
    crab.x = 60;
    if (reduce) {
      digs.forEach((d) => {
        d.va = 0;
      });
    }
    frame();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', onFirstPointerDown);
      if (motionListening) {
        window.removeEventListener('devicemotion', onMotion);
      }
      cv.removeEventListener('pointerdown', onCanvasPointerDown);
      cv.removeEventListener('pointermove', onCanvasPointerMove);
      cv.removeEventListener('pointerup', onCanvasPointerUp);
    };
  }, []);

  return (
    <div ref={tankRef} className={`aquarium-404-tank${winter ? ' winter' : ''}`}>
      <header>
        <h1>Lost at Sea</h1>
        <p>This page drifted away. Give it a shake and bring it back to shore.</p>
      </header>
      <canvas ref={canvasRef} aria-label="Aquarium with the number 404 floating in water" />
      <div className="bar aquarium-404-bar">
        <button type="button" onClick={() => shakeFnRef.current?.(1.2)}>
          Shake the tank
        </button>
        <button
          type="button"
          aria-pressed={winter}
          onClick={() => setWinter((prev) => !prev)}
        >
          {winter ? 'Summer edition' : 'Winter edition'}
        </button>
        <a href="/" onClick={() => resetDigitsRef.current?.()}>
          Back to shore
        </a>
      </div>
    </div>
  );
}
