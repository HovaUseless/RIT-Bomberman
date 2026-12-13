import { COLS, ROWS, TILE, W, H, WALL, SOFT, BOMB_FUSE, FLAME_TIME, EFFECT, clamp } from './constants.js';
import { POWER_TYPES } from './powerups.js';

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (canvas) {
      canvas.width = W * this.dpr;
      canvas.height = H * this.dpr;
    }
    this.lastT = 0;
  }
  loop(game, ui) {
    const step = t => {
      const dt = Math.min(0.05, (t - this.lastT) / 1000 || 0.016);
      this.lastT = t;
      game.update(dt);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.render(this.ctx, game);
      ui?.updateHUD(game);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  render(ctx, game) {
    ctx.save();
    if (game.shake > 0) ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    this.drawArena(ctx, game);
    this.drawPowerups(ctx, game);
    this.drawBombs(ctx, game);
    this.drawBlasts(ctx, game);
    this.drawParticles(ctx, game);
    for (const p of game.players) if (p.alive) this.drawPlayer(ctx, p, game);
    ctx.restore();
  }
  drawArena(ctx, game) {
    const grid = game.map.grid;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      ctx.fillStyle = (c + r) % 2 === 0 ? '#1d222b' : '#20262f';
      ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
    }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const g = grid[r][c];
      const x = c * TILE, y = r * TILE;
      if (g === WALL) {
        this.drawBlock(ctx, x, y, '#39404f', '#4d5568', '#262c38');
        ctx.fillStyle = '#2c323f';
        ctx.fillRect(x + 8, y + 10, TILE - 16, TILE - 20);
      } else if (g === SOFT) {
        this.drawBlock(ctx, x, y, '#7c4f2a', '#96613a', '#5b3a1e');
        ctx.fillStyle = '#5b3a1e';
        for (let i = 1; i < 3; i++) ctx.fillRect(x + 4, y + i * (TILE / 3), TILE - 8, 3);
        ctx.fillRect(x + TILE / 2 - 1, y + 6, 3, TILE / 3 - 8);
        ctx.fillRect(x + TILE / 3, y + TILE / 3 + 8, 3, TILE / 3 - 8);
      }
    }
  }
  drawBlock(ctx, x, y, fill, hi, lo) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = hi;
    ctx.fillRect(x, y, TILE, 4);
    ctx.fillStyle = lo;
    ctx.fillRect(x, y + TILE - 4, TILE, 4);
    ctx.fillStyle = lo;
    ctx.fillRect(x + TILE - 3, y + 4, 3, TILE - 8);
  }
  drawPowerups(ctx, game) {
    for (const [i, id] of game.powerups) {
      const pt = POWER_TYPES[id];
      const c = i % COLS, r = (i / COLS) | 0;
      const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
      const pulse = 1 + Math.sin(game.time * 5 + i) * 0.08;
      ctx.fillStyle = '#12151c';
      ctx.beginPath(); ctx.arc(x, y, 15 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(x, y, 12 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#12151c';
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(pt.label, x, y + 1);
    }
  }
  drawBombs(ctx, game) {
    for (const b of game.bombs.values()) {
      const tc = b.dir ? b.fromC + (b.c - b.fromC) * Math.min(1, b.moveT) : b.c;
      const tr = b.dir ? b.fromR + (b.r - b.fromR) * Math.min(1, b.moveT) : b.r;
      const x = (tc + 0.5) * TILE, y = (tr + 0.5) * TILE;
      const urgency = clamp(2 - b.fuse / BOMB_FUSE, 0, 2);
      const pulse = 1 + Math.sin(game.time * 14) * 0.06 * urgency;
      if (b.mine) {
        ctx.strokeStyle = '#5c5344';
        ctx.lineWidth = 3;
        for (let a = 0; a < 6; a++) {
          const ang = a * Math.PI / 3 + game.time * 0.6;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(ang) * 8, y - 2 + Math.sin(ang) * 8);
          ctx.lineTo(x + Math.cos(ang) * 15, y - 2 + Math.sin(ang) * 15);
          ctx.stroke();
        }
        ctx.fillStyle = '#3b3428';
        ctx.beginPath(); ctx.arc(x, y - 2, 12 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = Math.sin(game.time * 8) > 0 ? '#ff5c3d' : '#7c2a1e';
        ctx.beginPath(); ctx.arc(x, y - 2, 4, 0, Math.PI * 2); ctx.fill();
        continue;
      }
      ctx.fillStyle = '#0d0f14';
      ctx.beginPath(); ctx.ellipse(x, y + 4, 15, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#22262e';
      ctx.beginPath(); ctx.arc(x, y - 2, 15 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3b4250';
      ctx.beginPath(); ctx.arc(x - 5, y - 7, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y - 15 * pulse);
      ctx.quadraticCurveTo(x + 6, y - 22, x + 10, y - 18);
      ctx.stroke();
      ctx.fillStyle = Math.sin(game.time * 25) > 0 ? '#ffd23d' : '#ff5c3d';
      ctx.beginPath(); ctx.arc(x + 10, y - 18, 3 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawBlasts(ctx, game) {
    for (const bl of game.blasts) {
      const a = clamp(bl.t / FLAME_TIME, 0, 1);
      for (const cell of bl.cells) {
        const x = cell.c * TILE, y = cell.r * TILE;
        ctx.globalAlpha = a;
        ctx.fillStyle = '#ff6a2a';
        roundRect(ctx, x + 3, y + 3, TILE - 6, TILE - 6, 8); ctx.fill();
        ctx.fillStyle = '#ffb23d';
        roundRect(ctx, x + 9, y + 9, TILE - 18, TILE - 18, 6); ctx.fill();
        ctx.fillStyle = '#fff3b0';
        roundRect(ctx, x + 16, y + 16, TILE - 32, TILE - 32, 5); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  drawParticles(ctx, game) {
    for (const pt of game.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
      ctx.globalAlpha = 1;
    }
  }
  drawPlayer(ctx, p, game) {
    const bob = Math.sin(p.walkT / 6) * 2;
    const x = p.x, y = p.y + bob;
    const R = 17;
    if (p.hasEffect(EFFECT.SLOW)) {
      ctx.strokeStyle = '#9aa0ad';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(x, y, R + 5 + Math.sin(game.time * 6) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 21, 13, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    const step = Math.sin(p.walkT / 4) * 3.5;
    ctx.fillStyle = p.dark;
    roundRect(ctx, x - 11, y + 13 + step, 9, 7, 3); ctx.fill();
    roundRect(ctx, x + 2, y + 13 - step, 9, 7, 3); ctx.fill();
    ctx.beginPath(); ctx.arc(x - R - 1, y + 5, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + R + 1, y + 5, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.ellipse(x - 5, y + 3, 6.5, 8.5, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.dark;
    ctx.beginPath(); ctx.arc(x, y - 1, R, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = p.dark;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - R - 1); ctx.lineTo(x, y - R - 6); ctx.stroke();
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath(); ctx.arc(x, y - R - 8, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y - 1, R - 3, Math.PI * 1.15, Math.PI * 1.5); ctx.stroke();
    const ex = p.faceX * 3.5, ey = p.faceY * 3.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x - 6 + ex * 0.5, y + 6 + ey * 0.5, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 6 + ex * 0.5, y + 6 + ey * 0.5, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#14171d';
    ctx.beginPath(); ctx.arc(x - 6 + ex, y + 6 + ey, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 6 + ex, y + 6 + ey, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = p.dark;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(x, y + 9, 3.4, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  }
}
