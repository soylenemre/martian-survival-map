/**
 * MarsWalk Atlas — Onboarding Tour
 * Shows tooltip-style hints for first-time users. Dismissed on click/tap.
 * Checks localStorage to only show once.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'marswalk_onboarded';

  const STEPS = [
    { target: '#btn-mars', text: 'Click Mars to explore the globe and pick any region', pos: 'bottom' },
    { target: '#btn-3d', text: 'View the study area as a 3D terrain mesh', pos: 'bottom' },
    { target: '#btn-hud', text: 'HUD mode shows a helmet-visor display during the walk', pos: 'bottom' },
    { target: '#btn-add', text: 'Click the map to add custom science stops', pos: 'top' },
    { target: '#btn-plan', text: 'Plan the safest route through all your stops', pos: 'top' },
    { target: '#btn-play', text: 'Play the walk simulation and watch the astronaut readout', pos: 'top' },
  ];

  function shouldShow() {
    try { return !localStorage.getItem(STORAGE_KEY); } catch { return true; }
  }

  function markDone() {
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch { /* no storage */ }
  }

  function show() {
    if (!shouldShow()) return;
    let step = 0;

    const overlay = document.createElement('div');
    overlay.id = 'onboard-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:8000;background:rgba(11,8,6,.6);transition:opacity .3s;';

    const tip = document.createElement('div');
    tip.style.cssText = 'position:absolute;z-index:8001;background:#291D15;border:1px solid #3B2B1E;border-radius:10px;padding:10px 14px;color:#EFE6DA;font:13px/1.4 system-ui;max-width:260px;box-shadow:0 4px 16px #000a;pointer-events:auto;';

    const skipBtn = document.createElement('button');
    skipBtn.textContent = 'Skip tour';
    skipBtn.style.cssText = 'margin-top:8px;background:#1E1611;border:1px solid #3B2B1E;color:#A89684;border-radius:6px;padding:4px 10px;cursor:pointer;font:12px system-ui;';

    function advance() {
      if (step >= STEPS.length) {
        markDone();
        overlay.style.opacity = '0';
        setTimeout(() => overlay.remove(), 300);
        return;
      }
      const s = STEPS[step];
      const el = document.querySelector(s.target);
      if (!el) { step++; advance(); return; }
      const rect = el.getBoundingClientRect();
      tip.textContent = '';
      const msg = document.createElement('div');
      msg.textContent = s.text;
      tip.appendChild(msg);
      tip.appendChild(skipBtn);

      const left = Math.min(rect.left, window.innerWidth - 280);
      if (s.pos === 'bottom') {
        tip.style.top = (rect.bottom + 8) + 'px';
        tip.style.left = Math.max(8, left) + 'px';
      } else {
        tip.style.top = (rect.top - 80) + 'px';
        tip.style.left = Math.max(8, left) + 'px';
      }
      step++;
    }

    overlay.appendChild(tip);
    document.body.appendChild(overlay);

    overlay.addEventListener('click', advance);
    skipBtn.addEventListener('click', e => {
      e.stopPropagation();
      markDone();
      overlay.style.opacity = '0';
      setTimeout(() => overlay.remove(), 300);
    });

    setTimeout(advance, 1200);
  }

  window.addEventListener('DOMContentLoaded', () => setTimeout(show, 2000));
})();
