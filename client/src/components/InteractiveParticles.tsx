import React, { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  size: number;
  width: number;
  angle: number;
  spinSpeed: number;
  color: string;
  noiseOffset: number;
  noiseSpeed: number;
}

const COLORS = [
  'rgba(59, 130, 246, 0.25)',  // Blue
  'rgba(20, 184, 166, 0.25)',  // Teal
  'rgba(139, 92, 246, 0.25)', // Violet
  'rgba(244, 63, 94, 0.25)',   // Rose/Coral
  'rgba(16, 185, 129, 0.25)',  // Emerald
];

export const InteractiveParticles: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mouseRef = useRef<{ x: number | null; y: number | null }>({ x: null, y: null });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const parent = canvas.parentElement;
    if (!parent) return;

    let particles: Particle[] = [];
    let animationFrameId: number;
    let width = 0;
    let height = 0;

    const initParticles = (w: number, h: number) => {
      // Dynamic density based on size
      const count = Math.min(180, Math.max(60, Math.floor((w * h) / 10000)));
      const newParticles: Particle[] = [];

      for (let i = 0; i < count; i++) {
        const bx = Math.random() * w;
        const by = Math.random() * h;
        const size = Math.random() * 8 + 6; // Length of the leaf
        const widthVal = size * (Math.random() * 0.25 + 0.15); // Thickness of the leaf
        const color = COLORS[Math.floor(Math.random() * COLORS.length)];

        newParticles.push({
          x: bx,
          y: by,
          baseX: bx,
          baseY: by,
          vx: 0,
          vy: 0,
          size,
          width: widthVal,
          angle: Math.random() * Math.PI * 2,
          spinSpeed: (Math.random() - 0.5) * 0.005,
          color,
          noiseOffset: Math.random() * 1000,
          noiseSpeed: Math.random() * 0.002 + 0.001,
        });
      }
      particles = newParticles;
    };

    const handleResize = () => {
      const parentRect = parent.getBoundingClientRect();
      width = parentRect.width;
      height = parentRect.height;
      
      canvas.width = width;
      canvas.height = height;
      
      initParticles(width, height);
    };

    // Initialize dimensions and particles
    handleResize();

    // Resize observer to handle height changes when modals open/close or cards render
    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    resizeObserver.observe(parent);

    const handleMouseMove = (e: MouseEvent) => {
      const rect = parent.getBoundingClientRect();
      // Mouse coordinates relative to the parent/canvas container
      mouseRef.current.x = e.clientX - rect.left;
      mouseRef.current.y = e.clientY - rect.top;
    };

    const handleMouseLeave = () => {
      mouseRef.current.x = null;
      mouseRef.current.y = null;
    };

    parent.addEventListener('mousemove', handleMouseMove);
    parent.addEventListener('mouseleave', handleMouseLeave);

    // Animation Loop
    let time = 0;
    const animate = () => {
      time += 0.01;
      ctx.clearRect(0, 0, width, height);

      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;
      const repulsionRadius = 180;
      const repulsionStrength = 6;
      const springConstant = 0.02;
      const friction = 0.85;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // 1. Organic gentle floating drift
        const driftX = Math.sin(time * p.noiseSpeed * 10 + p.noiseOffset) * 0.15;
        const driftY = Math.cos(time * p.noiseSpeed * 10 + p.noiseOffset) * 0.15;
        p.vx += driftX;
        p.vy += driftY;
        p.angle += p.spinSpeed;

        // 2. Mouse Repulsion Physics
        if (mx !== null && my !== null) {
          const dx = p.x - mx;
          const dy = p.y - my;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < repulsionRadius && dist > 0) {
            // Stronger repulsion the closer the mouse is
            const force = (repulsionRadius - dist) / repulsionRadius;
            const pushX = (dx / dist) * force * repulsionStrength;
            const pushY = (dy / dist) * force * repulsionStrength;
            p.vx += pushX;
            p.vy += pushY;
          }
        }

        // 3. Spring force returning to anchor position
        const returnX = (p.baseX - p.x) * springConstant;
        const returnY = (p.baseY - p.y) * springConstant;
        p.vx += returnX;
        p.vy += returnY;

        // 4. Update velocity and position
        p.vx *= friction;
        p.vy *= friction;
        p.x += p.vx;
        p.y += p.vy;

        // Draw particle (stylized leaf/oval capsule)
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        
        ctx.beginPath();
        // Leaf oval
        ctx.ellipse(0, 0, p.size, p.width, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Subtle center leaf vein line
        ctx.strokeStyle = p.color.replace('0.25', '0.08');
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-p.size, 0);
        ctx.lineTo(p.size, 0);
        ctx.stroke();
        
        ctx.restore();
      }

      animationFrameId = requestAnimationFrame(animate);
    };

    animate();

    // Clean up
    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      parent.removeEventListener('mousemove', handleMouseMove);
      parent.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none z-0"
    />
  );
};
