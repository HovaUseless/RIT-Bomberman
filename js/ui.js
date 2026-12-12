import { MATCH_TARGET } from './constants.js';

export class UI {
  constructor(els) {
    this.menu = els.menu;
    this.banner = els.banner;
    this.bannerTitle = els.bannerTitle;
    this.bannerSub = els.bannerSub;
    this.hud = els.hud;
  }
  setBanner(title, sub) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub || '';
    this.banner.classList.remove('hidden');
  }
  hideBanner() {
    this.banner.classList.add('hidden');
  }
  updateHUD(game) {
    let html = '';
    for (const p of game.players) {
      const dot = `<span class="dot" style="background:${p.color}"></span>`;
      const cls = 'chip' + (p.alive ? ' alive' : '') + (p.wins >= MATCH_TARGET ? ' champ' : '');
      html += `<div class="${cls}">${dot}<span class="name">${p.name}</span><span class="wins">${p.wins}</span></div>`;
    }
    html += `<div class="chip info">first to ${MATCH_TARGET} &middot; [M] sound</div>`;
    this.hud.innerHTML = html;
  }
}
