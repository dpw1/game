import { prefersReducedMotion } from "./motion";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
};

const COLORS = ["#7c6cff", "#3ee0a0", "#ffd54a", "#ff6b8a", "#6ec8ff", "#fff"];

export function burstConfetti() {
  if (prefersReducedMotion()) return;
  const canvas = document.createElement("canvas");
  canvas.className = "WG__confetti";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const resize = () => {
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  const particles: Particle[] = [];
  const cx = window.innerWidth / 2;
  for (let i = 0; i < 90; i++) {
    const a = (Math.PI * 2 * i) / 90 + Math.random() * 0.4;
    const speed = 6 + Math.random() * 10;
    particles.push({
      x: cx + (Math.random() - 0.5) * 80,
      y: window.innerHeight * 0.28,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 8,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      color: COLORS[i % COLORS.length]!,
    });
  }

  const t0 = performance.now();
  const life = 1400;
  const tick = (now: number) => {
    const elapsed = now - t0;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const p of particles) {
      p.vy += 0.35;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.99;
      p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, 1 - elapsed / life);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (elapsed < life) requestAnimationFrame(tick);
    else canvas.remove();
  };
  requestAnimationFrame(tick);
}
