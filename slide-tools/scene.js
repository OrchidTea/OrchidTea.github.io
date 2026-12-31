// 標題區飄落的花瓣
{
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  function petal(g, r) {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-r * 0.75, -r * 0.3, -r * 0.6, -r * 0.95, -r * 0.18, -r);
    g.lineTo(0, -r * 0.82);
    g.lineTo(r * 0.18, -r);
    g.bezierCurveTo(r * 0.6, -r * 0.95, r * 0.75, -r * 0.3, 0, 0);
  }
  if (!still) {
    const cv = document.getElementById("petals"), g = cv.getContext("2d"), fall = [];
    const step = (t) => {
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.getBoundingClientRect().bottom > 0 && !document.hidden) {
        if (cv.width !== w || cv.height !== h) {
          cv.width = w;
          cv.height = h;
        }
        g.clearRect(0, 0, w, h);
        while (fall.length < Math.min(22, w / 45)) fall.push({ x: Math.random() * w * 1.2, y: Math.random() * h, r: 6 + Math.random() * 6, a: Math.random() * 7, p: Math.random() * 7, c: ["#ffe1ea", "#f9bfd1", "#f19ab7"][Math.floor(Math.random() * 3)] });
        for (const p of fall) {
          p.x += -0.6 + Math.sin(t / 900 + p.p) * 0.4;
          p.y += 0.6;
          p.a += 0.012;
          if (p.y > h + 10 || p.x < -20) {
            p.x = Math.random() * w * 1.2;
            p.y = -10;
          }
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.a);
          g.scale(1, 0.45 + Math.abs(Math.sin(t / 700 + p.p)) * 0.55);
          petal(g, p.r);
          g.fillStyle = p.c;
          g.fill();
          g.restore();
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
