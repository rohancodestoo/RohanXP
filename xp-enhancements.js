// xp-enhancements.js - Authentic Windows XP Features for RohanXP
(function () {
  'use strict';

  const STORAGE = {
    theme: 'rohanxp_theme',
    volume: 'rohanxp_sound_volume',
    muted: 'rohanxp_sound_muted',
    ssType: 'rohanxp_ss_type',
    ssWait: 'rohanxp_ss_wait',
    notepadText: 'rohanxp_notepad_text',
    notepadName: 'rohanxp_notepad_name',
    iconPositions: 'rohanxp_icon_positions',
    alignGrid: 'rohanxp_align_grid',
    autoArrange: 'rohanxp_auto_arrange',
    taskbarLocked: 'rohanxp_taskbar_locked',
  };

  function lsGet(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch {
      return fallback;
    }
  }
  function lsSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }

  // =========================================================================
  // 1. WEB AUDIO XP SOUND ENGINE + VOLUME/MUTE STATE
  // =========================================================================
  let audioCtx = null;
  let soundVolume = Math.min(1, Math.max(0, parseFloat(lsGet(STORAGE.volume, '0.7')) || 0.7));
  let soundMuted = lsGet(STORAGE.muted, 'false') === 'true';

  function getAudioCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playToneSequence(notes, masterGain = 0.25) {
    if (soundMuted || soundVolume <= 0.001) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    notes.forEach(({ freq, start = 0, dur = 0.12, type = 'sine', gain = 0.4, endFreq }) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + start + dur);
      const peak = Math.max(0.0001, gain * masterGain * soundVolume);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.linearRampToValueAtTime(peak, now + start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    });
  }

  const xpSound = {
    getVolume: () => soundVolume,
    isMuted: () => soundMuted,
    setVolume(v) {
      soundVolume = Math.min(1, Math.max(0, Number(v)));
      lsSet(STORAGE.volume, String(soundVolume));
      updateTraySpeakerIcon();
    },
    setMuted(m) {
      soundMuted = Boolean(m);
      lsSet(STORAGE.muted, String(soundMuted));
      updateTraySpeakerIcon();
    },
    play(kind) {
      switch (kind) {
        case 'error': // Classic XP Critical Stop chord
          playToneSequence([
            { freq: 196, start: 0, dur: 0.22, type: 'sawtooth', gain: 0.35 },
            { freq: 247, start: 0, dur: 0.22, type: 'triangle', gain: 0.3 },
            { freq: 138.6, start: 0.03, dur: 0.32, type: 'sine', gain: 0.55 },
          ], 0.35);
          break;
        case 'exclamation': // Warm XP Exclamation chime
          playToneSequence([
            { freq: 587.3, start: 0, dur: 0.14, type: 'triangle', gain: 0.45 },
            { freq: 440, start: 0.07, dur: 0.26, type: 'sine', gain: 0.4 },
          ], 0.3);
          break;
        case 'balloon': // Crisp XP notification pop
          playToneSequence([
            { freq: 660, start: 0, dur: 0.09, type: 'sine', gain: 0.3, endFreq: 990 },
            { freq: 990, start: 0.08, dur: 0.18, type: 'sine', gain: 0.26 },
          ], 0.26);
          break;
        case 'nav': // Subtle Explorer folder tick
          playToneSequence([
            { freq: 1200, start: 0, dur: 0.028, type: 'triangle', gain: 0.22, endFreq: 520 },
          ], 0.22);
          break;
        case 'ding':
        default:
          playToneSequence([
            { freq: 880, start: 0, dur: 0.25, type: 'sine', gain: 0.35 },
          ], 0.25);
          break;
      }
    },
  };
  window.xpSound = xpSound;

  // =========================================================================
  // 2. NATIVE XP DIALOGS (Replaces browser alert() / confirm())
  // =========================================================================
  const DIALOG_ICONS = {
    error: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><circle cx="16" cy="16" r="14" fill="#d92b2b" stroke="#7d0b0b" stroke-width="1.5"/><path d="M10.5 10.5 L21.5 21.5 M21.5 10.5 L10.5 21.5" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/></svg>`,
    warning: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><path d="M16 3 L30 28 H2 Z" fill="#f7cf2c" stroke="#8c6d08" stroke-width="1.5" stroke-linejoin="round"/><rect x="14.6" y="11" width="2.8" height="9.5" rx="1" fill="#000"/><circle cx="16" cy="24" r="1.7" fill="#000"/></svg>`,
    info: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><circle cx="16" cy="16" r="14" fill="#1d6de0" stroke="#0d3d85" stroke-width="1.5"/><circle cx="16" cy="9.5" r="2" fill="#fff"/><rect x="14.3" y="13.5" width="3.4" height="10.5" rx="1" fill="#fff"/></svg>`,
  };

  let sysDialogOverlay = null;
  let sysDialogCallback = null;

  function ensureSysDialog() {
    if (sysDialogOverlay) return sysDialogOverlay;
    const overlay = document.createElement('div');
    overlay.className = 'xp-sys-dialog-overlay';
    overlay.id = 'xp-sys-dialog-overlay';
    overlay.innerHTML = `
      <div class="xp-sys-dialog" role="dialog" aria-modal="true">
        <div class="title-bar">
          <span id="xp-sys-dialog-title">Windows</span>
          <div class="title-bar-controls">
            <button aria-label="Close" class="close-btn" id="xp-sys-dialog-close"></button>
          </div>
        </div>
        <div class="xp-sys-dialog-body">
          <div class="xp-sys-dialog-row">
            <div class="xp-sys-dialog-icon" id="xp-sys-dialog-icon"></div>
            <div class="xp-sys-dialog-msg" id="xp-sys-dialog-msg"></div>
          </div>
          <div class="xp-sys-dialog-buttons" id="xp-sys-dialog-buttons"></div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#xp-sys-dialog-close').addEventListener('click', () => closeSysDialog(false));
    sysDialogOverlay = overlay;
    return overlay;
  }

  function closeSysDialog(result) {
    if (!sysDialogOverlay) return;
    sysDialogOverlay.classList.remove('open');
    const cb = sysDialogCallback;
    sysDialogCallback = null;
    if (cb) cb(result);
  }

  function showSysDialog({ title = 'Windows', message = '', type = 'info', buttons = ['OK'] }) {
    const overlay = ensureSysDialog();
    overlay.querySelector('#xp-sys-dialog-title').textContent = title;
    overlay.querySelector('#xp-sys-dialog-icon').innerHTML = DIALOG_ICONS[type] || DIALOG_ICONS.info;
    overlay.querySelector('#xp-sys-dialog-msg').textContent = message;
    const btns = overlay.querySelector('#xp-sys-dialog-buttons');
    btns.innerHTML = '';

    xpSound.play(type === 'error' ? 'error' : type === 'warning' ? 'exclamation' : 'ding');

    return new Promise((resolve) => {
      sysDialogCallback = resolve;
      buttons.forEach((label, idx) => {
        const b = document.createElement('button');
        b.className = 'xp-button';
        b.textContent = label;
        b.addEventListener('click', () => closeSysDialog(idx === 0));
        btns.appendChild(b);
      });
      overlay.classList.add('open');
      const first = btns.querySelector('button');
      if (first) first.focus();
    });
  }

  window.xpDialog = {
    error: (message, title = 'Error') => showSysDialog({ title, message, type: 'error', buttons: ['OK'] }),
    info: (message, title = 'Information') => showSysDialog({ title, message, type: 'info', buttons: ['OK'] }),
    warning: (message, title = 'Warning') => showSysDialog({ title, message, type: 'warning', buttons: ['OK'] }),
    confirm: (message, title = 'Confirm') => showSysDialog({ title, message, type: 'warning', buttons: ['OK', 'Cancel'] }),
  };

  // =========================================================================
  // 3. LUNA THEMES + FULL DISPLAY PROPERTIES TABS
  // =========================================================================
  let activeTheme = lsGet(STORAGE.theme, 'blue');
  let pendingTheme = activeTheme;
  let ssType = lsGet(STORAGE.ssType, 'starfield');
  let ssWaitMins = Math.max(1, parseInt(lsGet(STORAGE.ssWait, '2'), 10) || 2);

  function applyTheme(theme) {
    activeTheme = ['blue', 'olive', 'silver'].includes(theme) ? theme : 'blue';
    pendingTheme = activeTheme;
    document.documentElement.setAttribute('data-xp-theme', activeTheme);
    lsSet(STORAGE.theme, activeTheme);
    document.querySelectorAll('.dp-theme-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.theme === activeTheme);
    });
    const sel = document.getElementById('dp-color-scheme-select');
    if (sel) sel.value = activeTheme;
  }

  applyTheme(activeTheme);

  // =========================================================================
  // 4. SCREENSAVER ENGINE (Starfield, 3D Pipes, Mystify)
  // =========================================================================
  let ssOverlay = null;
  let ssRaf = null;
  let ssPreviewRaf = null;
  let idleTimer = null;

  function createScreensaverRenderer(canvas, type) {
    const ctx = canvas.getContext('2d');
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width && rect.height) {
        canvas.width = rect.width;
        canvas.height = rect.height;
      }
    };
    resize();

    if (type === 'starfield') {
      const stars = Array.from({ length: 140 }, () => ({
        x: (Math.random() - 0.5) * 2,
        y: (Math.random() - 0.5) * 2,
        z: Math.random(),
      }));
      return () => {
        const w = canvas.width, h = canvas.height;
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(0, 0, w, h);
        for (const s of stars) {
          const prevX = (s.x / s.z) * (w * 0.45) + w / 2;
          const prevY = (s.y / s.z) * (h * 0.45) + h / 2;
          s.z -= 0.003;
          if (s.z <= 0.02) {
            s.x = (Math.random() - 0.5) * 2;
            s.y = (Math.random() - 0.5) * 2;
            s.z = 1;
            continue;
          }
          const x = (s.x / s.z) * (w * 0.45) + w / 2;
          const y = (s.y / s.z) * (h * 0.45) + h / 2;
          const b = Math.min(255, Math.floor((1 - s.z) * 280));
          ctx.strokeStyle = `rgb(${b},${b},${Math.min(255, b + 20)})`;
          ctx.lineWidth = Math.max(0.8, (1 - s.z) * 2.2);
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
      };
    }

    if (type === 'mystify') {
      const colors = ['#00ffff', '#ff44ff', '#66ff66'];
      let mystifyTick = 0;
      const polys = colors.map((color) => ({
        color,
        pts: Array.from({ length: 4 }, () => ({
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,
          vx: (Math.random() - 0.5) * 1.4,
          vy: (Math.random() - 0.5) * 1.4,
        })),
        trail: [],
      }));
      return () => {
        const w = canvas.width, h = canvas.height;
        mystifyTick++;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        for (const p of polys) {
          for (const pt of p.pts) {
            pt.x += pt.vx; pt.y += pt.vy;
            if (pt.x < 0 || pt.x > w) pt.vx *= -1;
            if (pt.y < 0 || pt.y > h) pt.vy *= -1;
          }
          if (mystifyTick % 3 === 0 || p.trail.length === 0) {
            p.trail.push(p.pts.map((pt) => ({ x: pt.x, y: pt.y })));
            if (p.trail.length > 10) p.trail.shift();
          }
          p.trail.forEach((snap, idx) => {
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = (idx + 1) / p.trail.length;
            ctx.beginPath();
            snap.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
            ctx.closePath();
            ctx.stroke();
          });
          ctx.globalAlpha = 1;
        }
      };
    }

    // 3D-style retro Pipes (2D isometric glowing cylinders)
    const palette = ['#2ecc71', '#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#e67e22'];
    let x = canvas.width / 2, y = canvas.height / 2;
    let dx = 1, dy = 0, steps = 0, color = palette[0], frameCount = 0, pipeTick = 0;
    const stepSize = Math.max(8, Math.min(18, Math.round(canvas.width / 65)));
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    return () => {
      pipeTick++;
      if (pipeTick % 5 !== 0) return;
      frameCount++;
      if (frameCount > 360) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        frameCount = 0;
      }
      if (steps <= 0 || Math.random() < 0.14) {
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const pick = dirs[Math.floor(Math.random() * dirs.length)];
        if (pick[0] !== -dx || pick[1] !== -dy) { dx = pick[0]; dy = pick[1]; }
        if (Math.random() < 0.18) color = palette[Math.floor(Math.random() * palette.length)];
        steps = 4 + Math.floor(Math.random() * 10);
        // Elbow joint sphere
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, stepSize * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(x - stepSize * 0.14, y - stepSize * 0.14, stepSize * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      const nx = x + dx * stepSize;
      const ny = y + dy * stepSize;
      if (nx < 8 || nx > canvas.width - 8 || ny < 8 || ny > canvas.height - 8) {
        x = Math.random() * (canvas.width - 20) + 10;
        y = Math.random() * (canvas.height - 20) + 10;
        color = palette[Math.floor(Math.random() * palette.length)];
        return;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = stepSize * 0.65;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = stepSize * 0.18;
      ctx.beginPath();
      ctx.moveTo(x - 1, y - 1);
      ctx.lineTo(nx - 1, ny - 1);
      ctx.stroke();
      x = nx; y = ny; steps--;
    };
  }

  function startScreensaver(type = ssType) {
    if (type === 'none') return;
    if (!ssOverlay) {
      ssOverlay = document.createElement('div');
      ssOverlay.id = 'xp-screensaver';
      ssOverlay.innerHTML = '<canvas id="xp-ss-canvas"></canvas>';
      document.body.appendChild(ssOverlay);
      const dismiss = (e) => {
        if (e && e.type === 'mousemove' && ssOverlay.dataset.startedAt && Date.now() - Number(ssOverlay.dataset.startedAt) < 600) {
          return;
        }
        stopScreensaver();
      };
      ['mousemove', 'mousedown', 'keydown', 'touchstart'].forEach((evt) => {
        window.addEventListener(evt, () => {
          if (ssOverlay.classList.contains('active')) dismiss({ type: evt });
          resetIdleTimer();
        }, { passive: true });
      });
    }
    ssOverlay.dataset.startedAt = String(Date.now());
    ssOverlay.classList.add('active');
    const canvas = ssOverlay.querySelector('canvas');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const draw = createScreensaverRenderer(canvas, type);
    const loop = () => {
      if (!ssOverlay.classList.contains('active')) return;
      draw();
      ssRaf = requestAnimationFrame(loop);
    };
    if (ssRaf) cancelAnimationFrame(ssRaf);
    loop();
  }

  function stopScreensaver() {
    if (ssRaf) cancelAnimationFrame(ssRaf);
    ssRaf = null;
    if (ssOverlay) ssOverlay.classList.remove('active');
  }

  function resetIdleTimer() {
    if (idleTimer) clearTimeout(idleTimer);
    if (ssType === 'none') return;
    const desktop = document.getElementById('desktop');
    idleTimer = setTimeout(() => {
      if (desktop && desktop.style.display !== 'none' && !document.getElementById('xp-bsod')?.classList.contains('active')) {
        startScreensaver(ssType);
      }
    }, ssWaitMins * 60 * 1000);
  }

  function setupDisplayPropertiesTabs() {
    const win = document.getElementById('window-display-properties');
    if (!win) return;
    const tabs = Array.from(win.querySelectorAll('.tabs .tab'));
    const body = win.querySelector('.display-properties-body');
    const originalContent = win.querySelector('.tab-content');
    const buttonsRow = win.querySelector('.dp-buttons');
    const applyBtn = document.getElementById('display-apply-btn');
    const okBtn = document.getElementById('display-ok-btn');

    if (!originalContent || !buttonsRow) return;

    // Wrap existing Desktop content into a keyed tab panel
    originalContent.classList.add('dp-tab-panel', 'active');
    originalContent.dataset.tabPanel = 'Desktop';

    // Themes panel
    const themesPanel = document.createElement('div');
    themesPanel.className = 'dp-tab-panel';
    themesPanel.dataset.tabPanel = 'Themes';
    themesPanel.innerHTML = `
      <div class="dp-field-row">
        <label>Choose a Windows XP visual style:</label>
        <div class="dp-theme-cards">
          <div class="dp-theme-card ${activeTheme === 'blue' ? 'active' : ''}" data-theme="blue">
            <div class="dp-theme-swatch dp-swatch-blue"></div>
            Luna Blue
          </div>
          <div class="dp-theme-card ${activeTheme === 'olive' ? 'active' : ''}" data-theme="olive">
            <div class="dp-theme-swatch dp-swatch-olive"></div>
            Olive Green
          </div>
          <div class="dp-theme-card ${activeTheme === 'silver' ? 'active' : ''}" data-theme="silver">
            <div class="dp-theme-swatch dp-swatch-silver"></div>
            Silver
          </div>
        </div>
      </div>
      <p style="font-size: 11px; color: #555; margin: 10px 0 0; line-height: 1.4;">
        Themes change the window chrome, title bars, Start button, taskbar, and highlight colors across the entire desktop.
      </p>
    `;

    // Screen Saver panel
    const ssPanel = document.createElement('div');
    ssPanel.className = 'dp-tab-panel';
    ssPanel.dataset.tabPanel = 'Screen Saver';
    ssPanel.innerHTML = `
      <div class="preview-monitor-container">
        <div class="preview-monitor">
          <div class="dp-ss-preview"><canvas id="dp-ss-preview-canvas" width="140" height="105"></canvas></div>
        </div>
      </div>
      <div class="dp-field-row">
        <label for="dp-ss-select">Screen saver:</label>
        <div class="dp-inline-row">
          <select id="dp-ss-select" class="dp-select" style="flex:1;">
            <option value="none">(None)</option>
            <option value="starfield">Starfield</option>
            <option value="pipes">3D Pipes</option>
            <option value="mystify">Mystify</option>
          </select>
          <button type="button" class="xp-button" id="dp-ss-preview-btn">Preview</button>
        </div>
      </div>
      <div class="dp-field-row">
        <div class="dp-inline-row">
          <label for="dp-ss-wait">Wait:</label>
          <input type="number" id="dp-ss-wait" min="1" max="60" value="${ssWaitMins}" class="dp-select" style="width:52px;">
          <span>minutes</span>
        </div>
      </div>
    `;

    // Appearance panel
    const appearPanel = document.createElement('div');
    appearPanel.className = 'dp-tab-panel';
    appearPanel.dataset.tabPanel = 'Appearance';
    appearPanel.innerHTML = `
      <div class="dp-field-row">
        <label>Windows and buttons:</label>
        <select class="dp-select" disabled>
          <option>Windows XP style</option>
        </select>
      </div>
      <div class="dp-field-row">
        <label for="dp-color-scheme-select">Color scheme:</label>
        <select id="dp-color-scheme-select" class="dp-select">
          <option value="blue">Default (blue)</option>
          <option value="olive">Olive Green</option>
          <option value="silver">Silver</option>
        </select>
      </div>
      <div class="dp-field-row">
        <label>Font size:</label>
        <select class="dp-select" disabled>
          <option>Normal</option>
        </select>
      </div>
    `;

    // Settings panel
    const settingsPanel = document.createElement('div');
    settingsPanel.className = 'dp-tab-panel';
    settingsPanel.dataset.tabPanel = 'Settings';
    settingsPanel.innerHTML = `
      <div class="dp-field-row">
        <label><strong>Display:</strong></label>
        <div style="background:#fff;border:1px solid #7f9db9;padding:8px;font-size:11px;line-height:1.6;">
          <div>Plug and Play Monitor on RohanXP Graphics</div>
          <div><strong>Screen resolution:</strong> <span id="dp-res-label">${window.innerWidth} × ${window.innerHeight} pixels</span></div>
          <div><strong>Color quality:</strong> Highest (32 bit)</div>
          <div><strong>OS Build:</strong> RohanXP Professional SP3</div>
        </div>
      </div>
    `;

    [themesPanel, ssPanel, appearPanel, settingsPanel].forEach((p) => {
      body.insertBefore(p, buttonsRow);
    });

    const ssSelect = ssPanel.querySelector('#dp-ss-select');
    const ssWaitInput = ssPanel.querySelector('#dp-ss-wait');
    const ssPreviewBtn = ssPanel.querySelector('#dp-ss-preview-btn');
    const ssPreviewCanvas = ssPanel.querySelector('#dp-ss-preview-canvas');
    ssSelect.value = ssType;

    function runSsPreview() {
      if (ssPreviewRaf) cancelAnimationFrame(ssPreviewRaf);
      const val = ssSelect.value;
      const ctx = ssPreviewCanvas.getContext('2d');
      if (val === 'none') {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, ssPreviewCanvas.width, ssPreviewCanvas.height);
        ctx.fillStyle = '#aaa';
        ctx.font = '10px Tahoma';
        ctx.textAlign = 'center';
        ctx.fillText('No screen saver', ssPreviewCanvas.width / 2, ssPreviewCanvas.height / 2);
        return;
      }
      const draw = createScreensaverRenderer(ssPreviewCanvas, val);
      const tick = () => {
        if (!ssPanel.classList.contains('active') || win.style.display === 'none') return;
        draw();
        ssPreviewRaf = requestAnimationFrame(tick);
      };
      tick();
    }

    ssSelect.addEventListener('change', () => {
      if (applyBtn) applyBtn.removeAttribute('disabled');
      runSsPreview();
    });
    ssWaitInput.addEventListener('input', () => {
      if (applyBtn) applyBtn.removeAttribute('disabled');
    });
    ssPreviewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      startScreensaver(ssSelect.value === 'none' ? 'starfield' : ssSelect.value);
    });

    // Theme cards & dropdown
    win.querySelectorAll('.dp-theme-card').forEach((card) => {
      card.addEventListener('click', () => {
        pendingTheme = card.dataset.theme;
        win.querySelectorAll('.dp-theme-card').forEach((c) => c.classList.toggle('active', c === card));
        const sel = document.getElementById('dp-color-scheme-select');
        if (sel) sel.value = pendingTheme;
        if (applyBtn) applyBtn.removeAttribute('disabled');
      });
    });

    const schemeSelect = appearPanel.querySelector('#dp-color-scheme-select');
    schemeSelect.value = activeTheme;
    schemeSelect.addEventListener('change', () => {
      pendingTheme = schemeSelect.value;
      win.querySelectorAll('.dp-theme-card').forEach((c) => c.classList.toggle('active', c.dataset.theme === pendingTheme));
      if (applyBtn) applyBtn.removeAttribute('disabled');
    });

    function commitDisplayEnhancements() {
      applyTheme(pendingTheme);
      ssType = ssSelect.value;
      ssWaitMins = Math.max(1, Math.min(60, parseInt(ssWaitInput.value, 10) || 2));
      ssWaitInput.value = ssWaitMins;
      lsSet(STORAGE.ssType, ssType);
      lsSet(STORAGE.ssWait, String(ssWaitMins));
      resetIdleTimer();
    }

    if (applyBtn) applyBtn.addEventListener('click', commitDisplayEnhancements);
    if (okBtn) okBtn.addEventListener('click', () => {
      commitDisplayEnhancements();
      if (ssPreviewRaf) cancelAnimationFrame(ssPreviewRaf);
    });
    const cancelBtn = document.getElementById('display-cancel-btn');
    const revertDisplayEnhancements = () => {
      pendingTheme = activeTheme;
      win.querySelectorAll('.dp-theme-card').forEach((c) => c.classList.toggle('active', c.dataset.theme === activeTheme));
      schemeSelect.value = activeTheme;
      ssSelect.value = ssType;
      ssWaitInput.value = ssWaitMins;
      if (applyBtn) applyBtn.setAttribute('disabled', 'true');
      if (ssPreviewRaf) cancelAnimationFrame(ssPreviewRaf);
    };
    if (cancelBtn) cancelBtn.addEventListener('click', revertDisplayEnhancements);
    const dpCloseBtn = win.querySelector('.close-btn');
    if (dpCloseBtn) dpCloseBtn.addEventListener('click', revertDisplayEnhancements);

    // Tab switching
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const label = tab.textContent.trim();
        tabs.forEach((t) => t.classList.toggle('active', t === tab));
        body.querySelectorAll('.dp-tab-panel').forEach((panel) => {
          panel.classList.toggle('active', panel.dataset.tabPanel === label);
        });
        const resLabel = document.getElementById('dp-res-label');
        if (resLabel) resLabel.textContent = `${window.innerWidth} × ${window.innerHeight} pixels`;
        if (label === 'Screen Saver') runSsPreview();
        else if (ssPreviewRaf) cancelAnimationFrame(ssPreviewRaf);
        xpSound.play('nav');
      });
    });
  }

  // =========================================================================
  // 5. CRISP XP SYSTEM TRAY ICONS, VOLUME POPUP, CLOCK TOOLTIP & TOUR TIPS
  // =========================================================================
  const SPEAKER_ON_SVG = `<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 6h2.8L8.5 3v10L4.8 10H2V6z" fill="#e8eef7" stroke="#223557" stroke-width="1"/><path d="M10.5 5.3a3.8 3.8 0 0 1 0 5.4" stroke="#76e376" stroke-width="1.3" stroke-linecap="round"/><path d="M12.4 3.4a6.4 6.4 0 0 1 0 9.2" stroke="#b9f5b9" stroke-width="1.2" stroke-linecap="round"/></svg>`;
  const SPEAKER_MUTE_SVG = `<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 6h2.8L8.5 3v10L4.8 10H2V6z" fill="#e8eef7" stroke="#223557" stroke-width="1"/><path d="M10.5 5.5l4 5M14.5 5.5l-4 5" stroke="#ff3b30" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  const SHIELD_SVG = `<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg"><path d="M8 1.5L2.5 3.6v4.1c0 3.4 2.4 6 5.5 6.9 3.1-.9 5.5-3.5 5.5-6.9V3.6L8 1.5z" fill="#d92b2b" stroke="#5b0909" stroke-width=".9"/><path d="M8 2.4L3.5 4.2v3.5c0 2.9 1.9 5.1 4.5 5.9V2.4z" fill="#f7cf2c"/><path d="M8 2.4l4.5 1.8v3.5c0 2.9-1.9 5.1-4.5 5.9V2.4z" fill="#2e9f43"/><circle cx="8" cy="8" r="2.2" fill="#fff"/></svg>`;
  const NETWORK_SVG = `<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2" width="7" height="5.5" rx=".8" fill="#5da9ff" stroke="#183d75" stroke-width="1"/><rect x="7" y="7.5" width="7" height="5.5" rx=".8" fill="#7dd1ff" stroke="#183d75" stroke-width="1"/><path d="M5.5 7.5v2.7H7" stroke="#ffe066" stroke-width="1.2" fill="none"/></svg>`;

  let speakerBtn = null;
  function updateTraySpeakerIcon() {
    if (!speakerBtn) return;
    speakerBtn.innerHTML = soundMuted || soundVolume === 0 ? SPEAKER_MUTE_SVG : SPEAKER_ON_SVG;
    speakerBtn.title = soundMuted ? 'Volume: Muted' : `Volume: ${Math.round(soundVolume * 100)}%`;
    const pct = document.getElementById('xp-volume-pct');
    const slider = document.getElementById('xp-volume-slider');
    const muteBox = document.getElementById('xp-volume-mute-cb');
    if (pct) pct.textContent = soundMuted ? 'Muted' : `${Math.round(soundVolume * 100)}%`;
    if (slider) slider.value = String(Math.round(soundVolume * 100));
    if (muteBox) muteBox.checked = soundMuted;
  }

  const TOUR_TIPS = [
    ['Welcome to RohanXP!', 'Try right-clicking the desktop to change themes or arrange icons.'],
    ['Did you know?', 'Press Ctrl+Shift+Esc to open Windows Task Manager.'],
    ['Power-User Tip', 'Open Start → Run and type "cmd", "taskmgr", or "bsod".'],
    ['Classic Extras', 'Double-click the clock for Date & Time Properties, or open Display Properties for a Screensaver!'],
  ];
  let tourIndex = 0;

  function showBalloon(title, text, duration = 6000) {
    const balloon = document.getElementById('xp-balloon');
    if (!balloon) return;
    const content = balloon.querySelector('.balloon-content');
    if (content) {
      content.innerHTML = '';
      const s = document.createElement('strong');
      s.textContent = title;
      const sp = document.createElement('span');
      sp.textContent = text;
      content.appendChild(s);
      content.appendChild(sp);
    }
    balloon.style.display = 'block';
    balloon.style.opacity = '1';
    xpSound.play('balloon');
    clearTimeout(balloon._hideTimer);
    balloon._hideTimer = setTimeout(() => {
      if (balloon.style.display !== 'none') {
        balloon.style.display = 'none';
      }
    }, duration);
  }
  window.showXpBalloon = showBalloon;

  function setupSystemTray() {
    const tray = document.querySelector('.system-tray');
    const clock = document.getElementById('clock');
    if (!tray || !clock) return;

    // Replace emoji icons with crisp XP SVGs
    tray.querySelectorAll('.tray-icon').forEach((el) => el.remove());

    const netBtn = document.createElement('button');
    netBtn.className = 'tray-icon-btn';
    netBtn.type = 'button';
    netBtn.title = 'Local Area Connection — Speed: 100.0 Mbps (Connected)';
    netBtn.innerHTML = NETWORK_SVG;
    netBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showBalloon('Local Area Connection', 'Speed: 100.0 Mbps — Status: Connected');
    });

    const shieldBtn = document.createElement('button');
    shieldBtn.className = 'tray-icon-btn';
    shieldBtn.type = 'button';
    shieldBtn.title = 'Windows XP Tour Tips (Click for tip)';
    shieldBtn.innerHTML = SHIELD_SVG;
    shieldBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [t, m] = TOUR_TIPS[tourIndex % TOUR_TIPS.length];
      tourIndex++;
      showBalloon(t, m);
    });

    speakerBtn = document.createElement('button');
    speakerBtn.className = 'tray-icon-btn';
    speakerBtn.type = 'button';
    speakerBtn.id = 'tray-speaker-btn';

    tray.insertBefore(netBtn, clock);
    tray.insertBefore(shieldBtn, clock);
    tray.insertBefore(speakerBtn, clock);

    // Volume popup
    const volPopup = document.createElement('div');
    volPopup.className = 'xp-volume-popup';
    volPopup.id = 'xp-volume-popup';
    volPopup.innerHTML = `
      <div class="xp-volume-title">Volume</div>
      <div class="xp-volume-slider-wrap">
        <input type="range" min="0" max="100" id="xp-volume-slider" class="xp-volume-slider" aria-label="System Volume">
      </div>
      <div class="xp-volume-pct" id="xp-volume-pct"></div>
      <label class="xp-volume-mute"><input type="checkbox" id="xp-volume-mute-cb"> Mute</label>
    `;
    document.body.appendChild(volPopup);
    updateTraySpeakerIcon();

    speakerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      volPopup.classList.toggle('open');
      if (volPopup.classList.contains('open')) xpSound.play('nav');
    });
    volPopup.querySelector('#xp-volume-slider').addEventListener('input', (e) => {
      xpSound.setVolume(Number(e.target.value) / 100);
      if (soundMuted && Number(e.target.value) > 0) xpSound.setMuted(false);
    });
    volPopup.querySelector('#xp-volume-slider').addEventListener('change', () => xpSound.play('ding'));
    volPopup.querySelector('#xp-volume-mute-cb').addEventListener('change', (e) => {
      xpSound.setMuted(e.target.checked);
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#xp-volume-popup') && !e.target.closest('#tray-speaker-btn')) {
        volPopup.classList.remove('open');
      }
    });

    // Full date tooltip on taskbar clock + live update
    function refreshClockTooltip() {
      const now = new Date();
      clock.title = now.toLocaleDateString(undefined, {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      });
      const calTime = document.getElementById('cal-time');
      if (calTime) calTime.textContent = now.toLocaleTimeString();
    }
    refreshClockTooltip();
    setInterval(refreshClockTooltip, 1000);

    // Double-click clock opens Date & Time Properties
    clock.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const cal = document.getElementById('xp-calendar');
      if (cal) cal.style.display = 'none';
      window.openWindow?.('window-datetime', clock);
    });

    // Add "Adjust Date/Time..." link inside calendar popup footer
    const calFooter = document.querySelector('#xp-calendar .calendar-footer');
    if (calFooter && !calFooter.querySelector('.cal-adjust-link')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-adjust-link';
      btn.textContent = 'Adjust Date/Time...';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('xp-calendar').style.display = 'none';
        window.openWindow?.('window-datetime', clock);
      });
      calFooter.appendChild(btn);
    }

    // Periodic gentle tour tip (starts well after login)
    setInterval(() => {
      const desktop = document.getElementById('desktop');
      const balloon = document.getElementById('xp-balloon');
      if (desktop && desktop.style.display !== 'none' && balloon && balloon.style.display === 'none' && !document.hidden) {
        // Don't interrupt screensaver or BSOD
        if (ssOverlay?.classList.contains('active') || document.getElementById('xp-bsod')?.classList.contains('active')) return;
        const [t, m] = TOUR_TIPS[tourIndex % TOUR_TIPS.length];
        tourIndex++;
        showBalloon(t, m, 5500);
      }
    }, 95000);
  }

  // =========================================================================
  // 6. WINDOW RESIZING (8 directions) + DESKTOP EDGE SNAP
  // =========================================================================
  function attachResizeHandles() {
    const dirs = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'];
    const snapPreview = document.createElement('div');
    snapPreview.className = 'xp-snap-preview';
    document.body.appendChild(snapPreview);

    function wireWindow(win) {
      if (win.classList.contains('xp-dialog') || win.dataset.resizableWired) return;
      win.dataset.resizableWired = 'true';
      dirs.forEach((dir) => {
        const handle = document.createElement('div');
        handle.className = `xp-resize-handle xp-resize-${dir}`;
        handle.addEventListener('mousedown', (e) => {
          if (window.innerWidth <= 768 || win.classList.contains('maximized')) return;
          e.preventDefault();
          e.stopPropagation();
          if (window.bringWindowToFront) window.bringWindowToFront(win);

          const startX = e.clientX;
          const startY = e.clientY;
          const rect = win.getBoundingClientRect();
          const minW = 240;
          const minH = 150;
          const maxW = window.innerWidth - 4;
          const maxH = window.innerHeight - 32;

          // Clear GSAP transform offsets into clean left/top coordinates
          if (window.gsap) {
            window.gsap.set(win, { x: 0, y: 0 });
          }
          win.style.left = `${rect.left}px`;
          win.style.top = `${rect.top}px`;
          win.style.width = `${rect.width}px`;
          win.style.height = `${rect.height}px`;
          win.style.maxWidth = 'none';
          win.style.maxHeight = 'none';

          const drag = window.Draggable?.get(win);
          if (drag) drag.disable();

          const onMove = (ev) => {
            const dx = ev.clientX - startX;
            const dy = ev.clientY - startY;
            let newW = rect.width;
            let newH = rect.height;
            let newL = rect.left;
            let newT = rect.top;

            if (dir.includes('e')) newW = Math.min(maxW, Math.max(minW, rect.width + dx));
            if (dir.includes('s')) newH = Math.min(maxH, Math.max(minH, rect.height + dy));
            if (dir.includes('w')) {
              const candW = Math.min(maxW, Math.max(minW, rect.width - dx));
              newL = rect.right - candW;
              newW = candW;
            }
            if (dir.includes('n')) {
              const candH = Math.min(maxH, Math.max(minH, rect.height - dy));
              newT = Math.max(0, rect.bottom - candH);
              newH = rect.bottom - newT;
            }
            // Snap gently to viewport edges within 12px
            if (Math.abs(newL) < 12) { newW += newL; newL = 0; }
            if (Math.abs(newT) < 12) { newH += newT; newT = 0; }

            win.style.width = `${newW}px`;
            win.style.height = `${newH}px`;
            win.style.left = `${newL}px`;
            win.style.top = `${newT}px`;
          };

          const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            if (drag && !win.classList.contains('maximized') && window.innerWidth > 768) {
              drag.enable();
            }
            snapPreview.style.display = 'none';
          };

          document.addEventListener('mousemove', onMove);
          document.addEventListener('mouseup', onUp);
        });
        win.appendChild(handle);
      });
    }

    document.querySelectorAll('.xp-window').forEach(wireWindow);
    window.wireXpResizable = wireWindow;
  }

  // =========================================================================
  // 7. DESKTOP ICON SNAP-TO-GRID / PERSISTENCE
  // =========================================================================
  let alignToGrid = lsGet(STORAGE.alignGrid, 'true') === 'true';
  let autoArrange = lsGet(STORAGE.autoArrange, 'false') === 'true';

  function saveIconPositions() {
    const pos = {};
    document.querySelectorAll('.desktop-icon').forEach((icon) => {
      if (!icon.id || !window.gsap) return;
      pos[icon.id] = {
        x: Math.round(Number(window.gsap.getProperty(icon, 'x')) || 0),
        y: Math.round(Number(window.gsap.getProperty(icon, 'y')) || 0),
      };
    });
    lsSet(STORAGE.iconPositions, JSON.stringify(pos));
  }

  function restoreIconPositions() {
    if (window.innerWidth <= 768 || autoArrange || !window.gsap) return;
    try {
      const pos = JSON.parse(lsGet(STORAGE.iconPositions, '{}')) || {};
      Object.entries(pos).forEach(([id, coords]) => {
        const el = document.getElementById(id);
        if (el && typeof coords.x === 'number' && typeof coords.y === 'number') {
          window.gsap.set(el, { x: coords.x, y: coords.y });
        }
      });
    } catch {}
  }

  function snapIconToGrid(icon) {
    if (!alignToGrid || window.innerWidth <= 768 || !window.gsap) return;
    const stepX = 88;
    const stepY = 92;
    const x = Number(window.gsap.getProperty(icon, 'x')) || 0;
    const y = Number(window.gsap.getProperty(icon, 'y')) || 0;
    const sx = Math.round(x / stepX) * stepX;
    const sy = Math.round(y / stepY) * stepY;
    window.gsap.to(icon, { x: sx, y: sy, duration: 0.12, ease: 'power1.out', onComplete: saveIconPositions });
  }

  function setupDesktopIconsExtras() {
    const container = document.querySelector('.desktop-icons');
    if (!container) return;

    // Attach grid snap / Auto Arrange to desktop icons
    document.querySelectorAll('.desktop-icon').forEach((icon) => {
      const d = window.Draggable?.get(icon);
      if (d) {
        d.vars.onDragEnd = function () {
          if (autoArrange && window.gsap) {
            window.gsap.to(this.target, { x: 0, y: 0, duration: 0.15 });
            lsSet(STORAGE.iconPositions, '{}');
          } else {
            snapIconToGrid(this.target);
          }
        };
      }
    });

    restoreIconPositions();

    // Enhance desktop right-click menu with Align to Grid / Auto Arrange
    const desktopMenuItems = document.querySelector('#desktop-menu .menu-items');
    if (desktopMenuItems && !document.getElementById('toggle-grid-btn')) {
      const resetBtn = document.getElementById('reset-icons-btn');
      const gridBtn = document.createElement('div');
      gridBtn.className = 'menu-item';
      gridBtn.id = 'toggle-grid-btn';
      const autoBtn = document.createElement('div');
      autoBtn.className = 'menu-item';
      autoBtn.id = 'toggle-auto-arrange-btn';

      const syncLabels = () => {
        gridBtn.innerHTML = `<span>${alignToGrid ? '✓ ' : '   '}Align to Grid</span>`;
        autoBtn.innerHTML = `<span>${autoArrange ? '✓ ' : '   '}Auto Arrange</span>`;
      };
      syncLabels();

      gridBtn.addEventListener('click', () => {
        alignToGrid = !alignToGrid;
        lsSet(STORAGE.alignGrid, String(alignToGrid));
        syncLabels();
        if (alignToGrid) document.querySelectorAll('.desktop-icon').forEach(snapIconToGrid);
        document.getElementById('desktop-menu').style.display = 'none';
      });
      autoBtn.addEventListener('click', () => {
        autoArrange = !autoArrange;
        lsSet(STORAGE.autoArrange, String(autoArrange));
        syncLabels();
        if (autoArrange) {
          document.querySelectorAll('.desktop-icon').forEach((ic) => window.gsap?.set(ic, { x: 0, y: 0, clearProps: 'x,y,transform' }));
          lsSet(STORAGE.iconPositions, '{}');
        }
        document.getElementById('desktop-menu').style.display = 'none';
      });
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          document.querySelectorAll('.desktop-icon').forEach((ic) => { ic.style.display = ''; });
          lsSet(STORAGE.iconPositions, '{}');
        });
        resetBtn.after(gridBtn, autoBtn);
      }
    }

    // Wire icon right-click menu Open / Delete / Properties
    const iconMenu = document.getElementById('icon-menu');
    if (iconMenu) {
      iconMenu.querySelectorAll('.menu-item').forEach((item) => {
        const text = item.textContent.trim();
        if (text === 'Open' || text === 'Explore') {
          item.addEventListener('click', () => {
            const sel = document.querySelector('.desktop-icon.selected');
            if (sel?.dataset.window) window.openWindow?.(sel.dataset.window, sel);
            iconMenu.style.display = 'none';
          });
        } else if (text === 'Delete') {
          item.addEventListener('click', () => {
            iconMenu.style.display = 'none';
            xpDialog.info('Portfolio shortcuts cannot be deleted from the desktop.', 'Delete Shortcut');
          });
        } else if (text === 'Properties') {
          item.addEventListener('click', () => {
            const sel = document.querySelector('.desktop-icon.selected');
            iconMenu.style.display = 'none';
            if (!sel) return;
            const label = sel.querySelector('span')?.textContent.trim() || 'Item';
            xpDialog.info(`Name: ${label}\nType: Application Shortcut\nLocation: C:\\Documents and Settings\\Rohan\\Desktop`, `${label} Properties`);
          });
        }
      });
    }
  }

  // =========================================================================
  // 8. NEW WINDOWS: CMD, TASK MANAGER, DATE & TIME, BSOD
  // =========================================================================
  function injectSystemWindows() {
    const container = document.getElementById('windows-container');
    if (!container) return;

    // Command Prompt Window
    if (!document.getElementById('window-cmd')) {
      const el = document.createElement('div');
      el.className = 'xp-window';
      el.id = 'window-cmd';
      el.style.display = 'none';
      el.innerHTML = `
        <div class="title-bar">
          <div class="title-bar-text">C:\\WINDOWS\\system32\\cmd.exe</div>
          <div class="title-bar-controls">
            <button aria-label="Minimize"></button>
            <button aria-label="Maximize"></button>
            <button aria-label="Close" class="close-btn"></button>
          </div>
        </div>
        <div class="window-body cmd-body" id="cmd-body" style="padding:8px 10px;">
          <div class="cmd-output" id="cmd-output"></div>
          <div class="cmd-input-line">
            <span class="cmd-prompt-label" id="cmd-prompt-label">C:\\Documents and Settings\\Rohan&gt;</span>
            <input type="text" class="cmd-input" id="cmd-input" autocomplete="off" spellcheck="false" aria-label="Command Prompt input">
          </div>
        </div>
      `;
      container.appendChild(el);
      setupCommandPrompt(el);
    }

    // Task Manager Window
    if (!document.getElementById('window-taskmgr')) {
      const el = document.createElement('div');
      el.className = 'xp-window';
      el.id = 'window-taskmgr';
      el.style.display = 'none';
      el.innerHTML = `
        <div class="title-bar">
          <div class="title-bar-text">Windows Task Manager</div>
          <div class="title-bar-controls">
            <button aria-label="Minimize"></button>
            <button aria-label="Maximize"></button>
            <button aria-label="Close" class="close-btn"></button>
          </div>
        </div>
        <div class="window-body tm-body">
          <div class="tabs" style="margin-bottom:6px;">
            <div class="tab active" data-tm-tab="apps">Applications</div>
            <div class="tab" data-tm-tab="procs">Processes</div>
            <div class="tab" data-tm-tab="perf">Performance</div>
          </div>
          <div class="tm-panel active" data-tm-panel="apps">
            <div class="tm-list-wrap">
              <table class="tm-table" id="tm-apps-table">
                <thead><tr><th>Task</th><th>Status</th></tr></thead>
                <tbody></tbody>
              </table>
            </div>
            <div class="tm-actions">
              <button class="xp-button" id="tm-end-task">End Task</button>
              <button class="xp-button" id="tm-switch-to">Switch To</button>
              <button class="xp-button" id="tm-new-task">New Task...</button>
            </div>
          </div>
          <div class="tm-panel" data-tm-panel="procs">
            <div class="tm-list-wrap">
              <table class="tm-table" id="tm-procs-table">
                <thead><tr><th>Image Name</th><th>User</th><th>CPU</th><th>Mem Usage</th></tr></thead>
                <tbody></tbody>
              </table>
            </div>
            <div class="tm-actions">
              <button class="xp-button" id="tm-end-proc">End Process</button>
            </div>
          </div>
          <div class="tm-panel" data-tm-panel="perf">
            <div class="tm-perf-grid">
              <div class="tm-meter-box">
                <div>CPU Usage</div>
                <div class="tm-meter-bars" id="tm-cpu-bars"></div>
                <div id="tm-cpu-pct">12%</div>
              </div>
              <div class="tm-graph-box">
                <div class="tm-graph-label">CPU Usage History</div>
                <canvas id="tm-cpu-canvas" width="280" height="110"></canvas>
              </div>
              <div class="tm-meter-box">
                <div>PF Usage</div>
                <div class="tm-meter-bars" id="tm-ram-bars"></div>
                <div id="tm-ram-val">312 MB</div>
              </div>
              <div class="tm-graph-box">
                <div class="tm-graph-label">Page File Usage History</div>
                <canvas id="tm-ram-canvas" width="280" height="110"></canvas>
              </div>
            </div>
            <div class="tm-stats-grid" id="tm-stats">
              <div>Processes: <strong id="tm-stat-procs">18</strong></div>
              <div>Commit Charge: <strong id="tm-stat-mem">312M / 1024M</strong></div>
              <div>CPU Usage: <strong id="tm-stat-cpu">12%</strong></div>
              <div>Up Time: <strong id="tm-stat-up">0:00:01</strong></div>
            </div>
          </div>
          <div class="tm-statusbar">
            <span id="tm-sb-procs">Processes: 18</span>
            <span id="tm-sb-cpu">CPU Usage: 12%</span>
            <span id="tm-sb-mem">Commit Charge: 30%</span>
          </div>
        </div>
      `;
      container.appendChild(el);
      setupTaskManager(el);
    }

    // Date & Time Properties Window
    if (!document.getElementById('window-datetime')) {
      const el = document.createElement('div');
      el.className = 'xp-window xp-dialog';
      el.id = 'window-datetime';
      el.style.display = 'none';
      el.innerHTML = `
        <div class="title-bar">
          <div class="title-bar-text">Date and Time Properties</div>
          <div class="title-bar-controls">
            <button aria-label="Close" class="close-btn"></button>
          </div>
        </div>
        <div class="window-body dt-body">
          <div class="tabs" style="margin-bottom:8px;">
            <div class="tab active" data-dt-tab="dt">Date &amp; Time</div>
            <div class="tab" data-dt-tab="tz">Time Zone</div>
          </div>
          <div class="dt-grid" id="dt-panel-dt">
            <div class="dt-group">
              <div class="dt-group-title">Date</div>
              <div class="dt-cal-controls">
                <select id="dt-month-sel" style="flex:1;"></select>
                <input type="number" id="dt-year-inp" style="width:56px;">
              </div>
              <div class="dt-cal-grid" id="dt-cal-grid"></div>
            </div>
            <div class="dt-group">
              <div class="dt-group-title">Time</div>
              <div class="dt-clock-wrap">
                <canvas id="dt-analog-clock" width="128" height="128"></canvas>
                <div class="dt-digital" id="dt-digital-time">12:00:00 PM</div>
              </div>
            </div>
          </div>
          <div class="dt-group" id="dt-panel-tz" style="display:none;background:#f5f4ea;padding:12px;">
            <div class="dt-group-title">Time Zone</div>
            <p style="margin:4px 0 8px;">Current browser time zone:</p>
            <div class="dt-digital" style="text-align:left;" id="dt-tz-label"></div>
            <p style="margin:8px 0 0;color:#555;">Automatically adjusts clock for daylight saving changes.</p>
          </div>
          <div class="dialog-buttons" style="margin-top:10px;justify-content:flex-end;">
            <button class="xp-button" id="dt-ok-btn">OK</button>
            <button class="xp-button" id="dt-cancel-btn">Cancel</button>
          </div>
        </div>
      `;
      container.appendChild(el);
      setupDateTimeWindow(el);
    }

    // Authentic BSOD Overlay
    if (!document.getElementById('xp-bsod')) {
      const bsod = document.createElement('div');
      bsod.id = 'xp-bsod';
      bsod.innerHTML = `
        <p>A problem has been detected and Windows has been shut down to prevent damage to your computer.</p>
        <p>PORTFOLIO_NOT_LESS_OR_EQUAL</p>
        <p>If this is the first time you've seen this Stop error screen, restart your computer. If this screen appears again, follow these steps:</p>
        <p>Check to make sure any new hardware or software is properly installed. If this is a new installation, ask your hardware or software manufacturer for any Windows updates you might need.</p>
        <p>Technical information:</p>
        <p>*** STOP: 0x0000000A (0x00000028, 0x00000002, 0x00000000, 0x804E71B4)</p>
        <p id="bsod-dump">Beginning dump of physical memory... 0%</p>
        <p class="bsod-hint">Press any key or click anywhere to return to RohanXP.</p>
      `;
      document.body.appendChild(bsod);
      const dismiss = () => {
        if (!bsod.classList.contains('active')) return;
        bsod.classList.remove('active');
        clearInterval(bsod._dumpTimer);
      };
      bsod.addEventListener('click', dismiss);
      window.addEventListener('keydown', () => {
        if (bsod.classList.contains('active')) dismiss();
      });
    }

    window.triggerBsod = function () {
      const bsod = document.getElementById('xp-bsod');
      if (!bsod) return;
      xpSound.play('error');
      bsod.classList.add('active');
      let pct = 0;
      const dumpEl = document.getElementById('bsod-dump');
      clearInterval(bsod._dumpTimer);
      bsod._dumpTimer = setInterval(() => {
        pct = Math.min(100, pct + Math.floor(Math.random() * 14) + 5);
        if (dumpEl) {
          dumpEl.textContent = pct >= 100
            ? 'Physical memory dump complete. Contact your system administrator (Rohan).'
            : `Beginning dump of physical memory... ${pct}%`;
        }
        if (pct >= 100) clearInterval(bsod._dumpTimer);
      }, 220);
    };

    // Re-bind window controls & Draggable for newly injected windows
    ['window-cmd', 'window-taskmgr', 'window-datetime'].forEach((id) => {
      const win = document.getElementById(id);
      if (!win) return;
      win.addEventListener('mousedown', () => window.bringWindowToFront?.(win));
      const closeBtn = win.querySelector('.close-btn');
      const minBtn = win.querySelector('button[aria-label="Minimize"]');
      const maxBtn = win.querySelector('button[aria-label="Maximize"]');
      const titleBar = win.querySelector('.title-bar');
      const toggleMax = () => {
        const isMax = win.classList.toggle('maximized');
        const drag = window.Draggable?.get(win);
        if (drag) isMax ? drag.disable() : drag.enable();
      };
      if (closeBtn) closeBtn.addEventListener('click', (e) => { e.stopPropagation(); window.closeWindow?.(win); });
      if (minBtn) minBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        win.style.display = 'none';
        win.classList.add('minimized');
        win.classList.remove('is-active');
        win.classList.add('is-inactive');
        document.getElementById(`tab-${win.id}`)?.classList.remove('active');
        let topWin = null, topZ = -1;
        document.querySelectorAll('.xp-window').forEach((w) => {
          if (w.style.display !== 'none' && !w.classList.contains('minimized')) {
            const z = parseInt(w.style.zIndex || '0', 10);
            if (z >= topZ) { topZ = z; topWin = w; }
          }
        });
        if (topWin) window.bringWindowToFront?.(topWin);
      });
      if (maxBtn) maxBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMax(); });
      if (titleBar && !win.classList.contains('xp-dialog')) {
        titleBar.addEventListener('dblclick', (e) => { e.stopPropagation(); toggleMax(); });
      }
      if (window.Draggable && window.innerWidth > 768) {
        window.Draggable.create(win, {
          bounds: '.desktop',
          handle: titleBar,
          edgeResistance: 0.65,
          onPress(e) { e.stopPropagation(); window.bringWindowToFront?.(this.target); },
        });
      }
      window.wireXpResizable?.(win);
    });
  }

  // --- Command Prompt Logic ---
  function setupCommandPrompt(win) {
    const out = win.querySelector('#cmd-output');
    const inp = win.querySelector('#cmd-input');
    const body = win.querySelector('#cmd-body');
    const cwd = 'C:\\Documents and Settings\\Rohan';
    const history = [];
    let histIdx = 0;

    function print(text = '') {
      out.textContent += text + '\n';
      body.scrollTop = body.scrollHeight;
    }

    print('Microsoft Windows XP [Version 5.1.2600]');
    print('(C) Copyright 1985-2001 Microsoft Corp.');
    print('Type "help" for a list of available commands.\n');

    const COLOR_MAP = {
      '0a': ['#000000', '#00ff00'],
      '0b': ['#000000', '#00ffff'],
      '0c': ['#000000', '#ff5555'],
      '0e': ['#000000', '#ffff55'],
      '07': ['#000000', '#c0c0c0'],
      '1f': ['#0000aa', '#ffffff'],
      'f0': ['#ffffff', '#000000'],
    };

    function runCmd(raw) {
      const trimmed = raw.trim();
      print(`${cwd}>${raw}`);
      if (!trimmed) return;
      history.push(trimmed);
      histIdx = history.length;

      const [cmdRaw, ...rest] = trimmed.split(/\s+/);
      const cmd = cmdRaw.toLowerCase();
      const arg = rest.join(' ');

      switch (cmd) {
        case 'help':
          print('HELP       Display this help screen');
          print('DIR / LS   List portfolio desktop items');
          print('WHOAMI     Display developer bio');
          print('VER        Show Windows XP version');
          print('DATE/TIME  Display current date and time');
          print('IPCONFIG   Display network configuration');
          print('SYSINFO    Display system summary');
          print('SKILLS     List Rohan\'s technical skills');
          print('PROJECTS   List featured projects');
          print('CONTACT    Show contact info');
          print('START      Launch app (e.g., start notepad)');
          print('COLOR      Change colors (0a, 0b, 0c, 0e, 07, 1f, f0)');
          print('TREE       Show portfolio folder tree');
          print('ECHO       Print text back');
          print('CLS        Clear the screen');
          print('MATRIX     Matrix rain tint shortcut');
          print('BSOD       Trigger classic Blue Screen');
          print('EXIT       Close Command Prompt');
          break;
        case 'dir':
        case 'ls':
          print(` Volume in drive C has no label.\n Directory of ${cwd}\\Desktop\n`);
          print('12/31/2026  08:00 PM    <DIR>          Projects');
          print('12/31/2026  08:00 PM           184,320 My Resume.pdf');
          print('12/31/2026  08:00 PM             4,096 About Me.lnk');
          print('12/31/2026  08:00 PM             2,048 Capabilities.cpl');
          print('12/31/2026  08:00 PM             1,024 Notepad.exe');
          print('12/31/2026  08:00 PM             1,024 Paint.exe');
          print('12/31/2026  08:00 PM             1,024 Minesweeper.exe');
          print('12/31/2026  08:00 PM             1,024 Media Player.exe');
          break;
        case 'whoami':
          print('rohanxp\\rohan — Rohan Vijay Ekshinge');
          print('MCA Student @ DPGU | Web Developer | Video Editor & Motion Designer');
          break;
        case 'ver':
          print('\nMicrosoft Windows XP [Version 5.1.2600] — RohanXP Professional SP3');
          break;
        case 'date':
          print('The current date is: ' + new Date().toLocaleDateString());
          break;
        case 'time':
          print('The current time is: ' + new Date().toLocaleTimeString());
          break;
        case 'echo':
          print(arg);
          break;
        case 'cls':
        case 'clear':
          out.textContent = '';
          break;
        case 'ipconfig':
          print('\nWindows IP Configuration\n');
          print('Ethernet adapter Local Area Connection:');
          print('   IP Address. . . . . . . . . . . . : 192.168.1.42');
          print('   Subnet Mask . . . . . . . . . . . : 255.255.255.0');
          print('   Default Gateway . . . . . . . . . : 192.168.1.1');
          break;
        case 'sysinfo':
          print(`Host Name:        ROHANXP-PC`);
          print(`OS Name:          RohanXP Professional`);
          print(`Theme:            Luna ${activeTheme}`);
          print(`Resolution:       ${window.innerWidth}x${window.innerHeight}`);
          break;
        case 'skills':
          print('Languages:  JavaScript, Python, C#, SQL, HTML, CSS');
          print('Frameworks: ReactJS, Django, WinForms');
          print('Databases:  MongoDB, SQLite, SQL');
          print('Creative:   After Effects, Premiere Pro, Drawing');
          break;
        case 'projects':
          print('1. binge-mern  — Letterboxd clone in MERN stack');
          print('   https://github.com/rohancodestoo/binge-mern');
          print('2. mac-history — Brief history of Apple iMac in CSS');
          print('   https://github.com/rohancodestoo/mac-history');
          break;
        case 'contact':
          print('Email:    realrohan20@gmail.com');
          print('Phone:    +91-9022809616');
          print('GitHub:   https://github.com/rohancodestoo/');
          print('LinkedIn: https://www.linkedin.com/in/rohan-ekshinge');
          break;
        case 'tree':
          print('C:.');
          print('├───Desktop');
          print('│   ├───My Resume.pdf');
          print('│   ├───About Me');
          print('│   ├───Projects');
          print('│   ├───Capabilities');
          print('│   ├───Contact');
          print('│   └───Media Player');
          print('└───WINDOWS\\system32\\cmd.exe');
          break;
        case 'matrix':
          body.style.background = '#000';
          body.style.color = '#00ff41';
          print('Wake up, Neo... The Matrix has you.');
          break;
        case 'color': {
          const pair = COLOR_MAP[arg.toLowerCase()];
          if (pair) {
            body.style.background = pair[0];
            body.style.color = pair[1];
          } else {
            print('Usage: color <0a|0b|0c|0e|07|1f|f0>');
          }
          break;
        }
        case 'start': {
          const map = {
            notepad: 'window-notepad', paint: 'window-paint', mspaint: 'window-paint',
            minesweeper: 'window-minesweeper', resume: 'window-resume', about: 'window-about',
            projects: 'window-projects', capabilities: 'window-capabilities', contact: 'window-contact',
            media: 'window-mediaplayer', wmp: 'window-mediaplayer', search: 'window-search',
            taskmgr: 'window-taskmgr', display: 'window-display-properties',
          };
          const target = map[arg.toLowerCase()];
          if (target) { window.openWindow?.(target, null); print(`Launched ${arg}.`); }
          else print(`Cannot find application "${arg}".`);
          break;
        }
        case 'resume':
          window.openWindow?.('window-resume', null);
          break;
        case 'bsod':
          window.triggerBsod?.();
          break;
        case 'exit':
          window.closeWindow?.(win);
          break;
        default:
          print(`'${cmdRaw}' is not recognized as an internal or external command,\noperable program or batch file.`);
      }
      print('');
    }

    body.addEventListener('click', () => inp.focus());
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = inp.value;
        inp.value = '';
        runCmd(val);
      } else if (e.key === 'ArrowUp') {
        if (histIdx > 0) { histIdx--; inp.value = history[histIdx] || ''; }
        e.preventDefault();
      } else if (e.key === 'ArrowDown') {
        if (histIdx < history.length - 1) { histIdx++; inp.value = history[histIdx] || ''; }
        else { histIdx = history.length; inp.value = ''; }
        e.preventDefault();
      }
    });
  }

  // --- Task Manager Logic ---
  function setupTaskManager(win) {
    const tabs = win.querySelectorAll('.tabs .tab');
    const panels = win.querySelectorAll('.tm-panel');
    const appsBody = win.querySelector('#tm-apps-table tbody');
    const procsBody = win.querySelector('#tm-procs-table tbody');
    const cpuCanvas = win.querySelector('#tm-cpu-canvas');
    const ramCanvas = win.querySelector('#tm-ram-canvas');
    const cpuBars = win.querySelector('#tm-cpu-bars');
    const ramBars = win.querySelector('#tm-ram-bars');
    let selectedWinId = null;
    let selectedProc = null;
    const cpuHist = new Array(48).fill(8);
    const ramHist = new Array(48).fill(30);
    const startedAt = Date.now();

    function buildBars(el) {
      el.innerHTML = '';
      for (let i = 0; i < 28; i++) {
        const d = document.createElement('div');
        d.className = 'tm-meter-bar-seg';
        el.appendChild(d);
      }
    }
    buildBars(cpuBars);
    buildBars(ramBars);

    tabs.forEach((t) => {
      t.addEventListener('click', () => {
        const key = t.dataset.tmTab;
        tabs.forEach((x) => x.classList.toggle('active', x === t));
        panels.forEach((p) => p.classList.toggle('active', p.dataset.tmPanel === key));
        refreshLists();
      });
    });

    function getOpenWindows() {
      return Array.from(document.querySelectorAll('.xp-window')).filter(
        (w) => w.style.display !== 'none' && !w.classList.contains('minimized') && w.id !== 'link-dialog'
      );
    }

    const baseProcs = [
      { name: 'System Idle Process', user: 'SYSTEM', cpu: 82, mem: '28 K' },
      { name: 'explorer.exe', user: 'Rohan', cpu: 3, mem: '24,180 K' },
      { name: 'winlogon.exe', user: 'SYSTEM', cpu: 1, mem: '8,412 K' },
      { name: 'svchost.exe', user: 'SYSTEM', cpu: 0, mem: '19,640 K' },
      { name: 'rohanxp.exe', user: 'Rohan', cpu: 4, mem: '31,200 K' },
      { name: 'dwm_luna.exe', user: 'Rohan', cpu: 2, mem: '14,880 K' },
    ];

    function refreshLists() {
      const openWins = getOpenWindows();
      appsBody.innerHTML = '';
      openWins.forEach((w) => {
        const title = w.querySelector('.title-bar-text')?.textContent.trim() || w.id;
        const tr = document.createElement('tr');
        if (w.id === selectedWinId) tr.classList.add('selected');
        tr.innerHTML = `<td></td><td>Running</td>`;
        tr.children[0].textContent = title;
        tr.addEventListener('click', () => { selectedWinId = w.id; refreshLists(); });
        appsBody.appendChild(tr);
      });

      const allProcs = [...baseProcs];
      openWins.forEach((w) => {
        const exe = w.id.replace('window-', '') + '.exe';
        allProcs.push({ name: exe, user: 'Rohan', cpu: Math.floor(Math.random() * 4), mem: `${12 + Math.floor(Math.random() * 28)},${Math.floor(Math.random() * 899 + 100)} K`, winId: w.id });
      });

      procsBody.innerHTML = '';
      allProcs.forEach((p) => {
        const tr = document.createElement('tr');
        if (selectedProc === p.name) tr.classList.add('selected');
        tr.innerHTML = `<td></td><td>${p.user}</td><td>${String(p.cpu).padStart(2, '0')}</td><td>${p.mem}</td>`;
        tr.children[0].textContent = p.name;
        tr.addEventListener('click', () => { selectedProc = p.name; selectedWinId = p.winId || null; refreshLists(); });
        procsBody.appendChild(tr);
      });

      const pCount = allProcs.length;
      win.querySelector('#tm-sb-procs').textContent = `Processes: ${pCount}`;
      win.querySelector('#tm-stat-procs').textContent = String(pCount);
    }

    function drawGraph(canvas, data, stroke) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        const tw = Math.round(rect.width);
        const th = Math.round(rect.height);
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
      }
      const ctx = canvas.getContext('2d');
      const w = canvas.width, h = canvas.height;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#005500';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      data.forEach((val, i) => {
        const x = (i / (data.length - 1)) * w;
        const y = h - (Math.min(100, Math.max(0, val)) / 100) * (h - 6) - 3;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    function setBars(el, pct) {
      const segs = Array.from(el.children);
      const rows = segs.length / 2;
      const lit = Math.round((pct / 100) * rows);
      segs.forEach((s, idx) => {
        const rowFromBottom = rows - 1 - Math.floor(idx / 2);
        s.classList.toggle('on', rowFromBottom < lit);
      });
    }

    win.querySelector('#tm-end-task').addEventListener('click', () => {
      if (!selectedWinId) return;
      const target = document.getElementById(selectedWinId);
      if (target) { window.closeWindow?.(target); selectedWinId = null; setTimeout(refreshLists, 250); }
    });
    win.querySelector('#tm-switch-to').addEventListener('click', () => {
      if (!selectedWinId) return;
      const target = document.getElementById(selectedWinId);
      if (target) window.bringWindowToFront?.(target);
    });
    win.querySelector('#tm-new-task').addEventListener('click', () => window.openWindow?.('window-run', null));
    win.querySelector('#tm-end-proc').addEventListener('click', () => {
      if (selectedProc === 'explorer.exe' || selectedProc === 'winlogon.exe') {
        xpDialog.confirm(`Ending critical system process "${selectedProc}" will crash Windows. Continue?`, 'Task Manager Warning').then((ok) => {
          if (ok) window.triggerBsod?.();
        });
        return;
      }
      if (selectedWinId) {
        const target = document.getElementById(selectedWinId);
        if (target) { window.closeWindow?.(target); selectedWinId = null; selectedProc = null; setTimeout(refreshLists, 250); }
      }
    });

    setInterval(() => {
      if (win.style.display === 'none') return;
      const openCount = getOpenWindows().length;
      const cpu = Math.min(96, Math.max(3, Math.round(6 + openCount * 3.5 + (Math.random() - 0.35) * 18)));
      const ram = Math.min(90, Math.round(26 + openCount * 4.5 + Math.random() * 4));
      cpuHist.push(cpu); cpuHist.shift();
      ramHist.push(ram); ramHist.shift();

      drawGraph(cpuCanvas, cpuHist, '#00ff00');
      drawGraph(ramCanvas, ramHist, '#ffff00');
      setBars(cpuBars, cpu);
      setBars(ramBars, ram);

      const ramMb = Math.round((ram / 100) * 1024);
      win.querySelector('#tm-cpu-pct').textContent = `${cpu}%`;
      win.querySelector('#tm-ram-val').textContent = `${ramMb} MB`;
      win.querySelector('#tm-stat-cpu').textContent = `${cpu}%`;
      win.querySelector('#tm-stat-mem').textContent = `${ramMb}M / 1024M`;
      win.querySelector('#tm-sb-cpu').textContent = `CPU Usage: ${cpu}%`;
      win.querySelector('#tm-sb-mem').textContent = `Commit Charge: ${ram}%`;

      const sec = Math.floor((Date.now() - startedAt) / 1000);
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
      win.querySelector('#tm-stat-up').textContent = `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      refreshLists();
    }, 1000);

    window.onXpWindowChange = refreshLists;
  }

  // --- Date & Time Properties Logic ---
  function setupDateTimeWindow(win) {
    const monthSel = win.querySelector('#dt-month-sel');
    const yearInp = win.querySelector('#dt-year-inp');
    const calGrid = win.querySelector('#dt-cal-grid');
    const analogCanvas = win.querySelector('#dt-analog-clock');
    const digitalEl = win.querySelector('#dt-digital-time');
    const tzLabel = win.querySelector('#dt-tz-label');

    const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    months.forEach((m, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = m;
      monthSel.appendChild(opt);
    });
    const nowInit = new Date();
    monthSel.value = String(nowInit.getMonth());
    yearInp.value = String(nowInit.getFullYear());
    tzLabel.textContent = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local System Time';

    function renderCal() {
      const y = parseInt(yearInp.value, 10) || new Date().getFullYear();
      const m = parseInt(monthSel.value, 10) || 0;
      const today = new Date();
      calGrid.innerHTML = ['S','M','T','W','T','F','S'].map((d) => `<div class="dt-cal-dow">${d}</div>`).join('');
      const first = new Date(y, m, 1).getDay();
      const days = new Date(y, m + 1, 0).getDate();
      for (let i = 0; i < first; i++) calGrid.innerHTML += '<div></div>';
      for (let d = 1; d <= days; d++) {
        const isToday = y === today.getFullYear() && m === today.getMonth() && d === today.getDate();
        calGrid.innerHTML += `<div class="dt-cal-day ${isToday ? 'today' : ''}">${d}</div>`;
      }
    }
    monthSel.addEventListener('change', renderCal);
    yearInp.addEventListener('change', renderCal);
    renderCal();

    function drawClock() {
      const ctx = analogCanvas.getContext('2d');
      const r = analogCanvas.width / 2;
      const now = new Date();
      ctx.clearRect(0, 0, analogCanvas.width, analogCanvas.height);
      ctx.save();
      ctx.translate(r, r);
      // Dial face
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, r - 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6f85a6'; ctx.lineWidth = 3; ctx.stroke();
      // Hour ticks
      for (let i = 0; i < 12; i++) {
        const ang = (i * Math.PI) / 6;
        ctx.strokeStyle = '#008080';
        ctx.lineWidth = i % 3 === 0 ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(Math.sin(ang) * (r - 16), -Math.cos(ang) * (r - 16));
        ctx.lineTo(Math.sin(ang) * (r - 10), -Math.cos(ang) * (r - 10));
        ctx.stroke();
      }
      const sec = now.getSeconds();
      const min = now.getMinutes() + sec / 60;
      const hr = (now.getHours() % 12) + min / 60;
      // Hour hand
      ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin((hr * Math.PI) / 6) * 28, -Math.cos((hr * Math.PI) / 6) * 28); ctx.stroke();
      // Minute hand
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin((min * Math.PI) / 30) * 40, -Math.cos((min * Math.PI) / 30) * 40); ctx.stroke();
      // Second hand
      ctx.strokeStyle = '#d92b2b'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin((sec * Math.PI) / 30) * 44, -Math.cos((sec * Math.PI) / 30) * 44); ctx.stroke();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      digitalEl.textContent = now.toLocaleTimeString();
    }
    drawClock();
    setInterval(() => { if (win.style.display !== 'none') drawClock(); }, 1000);

    win.querySelectorAll('.tabs .tab').forEach((t) => {
      t.addEventListener('click', () => {
        win.querySelectorAll('.tabs .tab').forEach((x) => x.classList.toggle('active', x === t));
        const isDt = t.dataset.dtTab === 'dt';
        win.querySelector('#dt-panel-dt').style.display = isDt ? 'grid' : 'none';
        win.querySelector('#dt-panel-tz').style.display = isDt ? 'none' : 'block';
      });
    });
    win.querySelector('#dt-ok-btn').addEventListener('click', () => window.closeWindow?.(win));
    win.querySelector('#dt-cancel-btn').addEventListener('click', () => window.closeWindow?.(win));
  }

  // =========================================================================
  // 9. FUNCTIONAL MENU BARS (Notepad, Paint, Minesweeper, Explorer)
  // =========================================================================
  let openDropdown = null;
  let openMenuTrigger = null;

  function closeMenuDropdown() {
    if (openDropdown) openDropdown.remove();
    if (openMenuTrigger) openMenuTrigger.classList.remove('menu-open');
    openDropdown = null;
    openMenuTrigger = null;
  }

  function openMenuDropdown(trigger, items) {
    if (openMenuTrigger === trigger) {
      closeMenuDropdown();
      return;
    }
    closeMenuDropdown();
    const rect = trigger.getBoundingClientRect();
    const dd = document.createElement('div');
    dd.className = 'xp-menu-dropdown open';
    items.forEach((item) => {
      if (item.sep) {
        const sep = document.createElement('div');
        sep.className = 'xp-dropdown-sep';
        dd.appendChild(sep);
        return;
      }
      const row = document.createElement('div');
      row.className = 'xp-dropdown-item' + (item.disabled ? ' disabled' : '');
      if (item.checked) {
        const c = document.createElement('span');
        c.className = 'check';
        c.textContent = '✓';
        row.appendChild(c);
      }
      const label = document.createElement('span');
      label.textContent = item.label;
      row.appendChild(label);
      if (item.shortcut) {
        const sc = document.createElement('span');
        sc.className = 'shortcut';
        sc.textContent = item.shortcut;
        row.appendChild(sc);
      }
      if (!item.disabled) {
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          closeMenuDropdown();
          item.action?.();
        });
      }
      dd.appendChild(row);
    });
    document.body.appendChild(dd);
    const ddRect = dd.getBoundingClientRect();
    const isStartCascade = Boolean(trigger.closest('.start-menu'));
    let left = isStartCascade ? rect.right - 2 : rect.left;
    let top = isStartCascade ? rect.bottom - ddRect.height : rect.bottom;
    if (left + ddRect.width > window.innerWidth - 4) {
      left = Math.max(4, window.innerWidth - ddRect.width - 4);
    }
    if (top + ddRect.height > window.innerHeight - 32) {
      top = Math.max(4, rect.top - ddRect.height);
    }
    if (top < 4) top = 4;
    dd.style.left = `${left}px`;
    dd.style.top = `${top}px`;
    trigger.classList.add('menu-open');
    openDropdown = dd;
    openMenuTrigger = trigger;
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.xp-menu-dropdown') && !e.target.closest('.menu-bar span')) {
      closeMenuDropdown();
    }
  });

  // --- Notepad Enhancement ---
  let notepadFileName = lsGet(STORAGE.notepadName, 'Untitled');
  let notepadDirty = false;
  let notepadWordWrap = true;
  function updateNotepadTitle(name = notepadFileName, dirty = notepadDirty) {
    notepadFileName = name;
    notepadDirty = dirty;
    lsSet(STORAGE.notepadName, notepadFileName);
    const win = document.getElementById('window-notepad');
    if (!win) return;
    const tbText = win.querySelector('.title-bar-text');
    if (!tbText) return;
    const img = tbText.querySelector('img');
    tbText.textContent = ` ${dirty ? '*' : ''}${name} - Notepad`;
    if (img) tbText.prepend(img);
  }

  function setupNotepadEnhancements() {
    const win = document.getElementById('window-notepad');
    const ta = win?.querySelector('.notepad-textarea');
    if (!win || !ta) return;

    // Restore saved draft
    const saved = lsGet(STORAGE.notepadText, '');
    if (saved) ta.value = saved;
    updateNotepadTitle(notepadFileName, false);

    // Status bar
    const statusBar = document.createElement('div');
    statusBar.className = 'notepad-statusbar';
    statusBar.id = 'notepad-statusbar';
    statusBar.textContent = 'Ln 1, Col 1';
    win.querySelector('.notepad-body').appendChild(statusBar);

    const updateCursor = () => {
      const text = ta.value.slice(0, ta.selectionStart || 0);
      const lines = text.split('\n');
      statusBar.textContent = `Ln ${lines.length}, Col ${lines[lines.length - 1].length + 1}   |   ${ta.value.length} chars`;
    };
    ta.addEventListener('input', () => {
      lsSet(STORAGE.notepadText, ta.value);
      updateNotepadTitle(notepadFileName, true);
      updateCursor();
    });
    ta.addEventListener('click', updateCursor);
    ta.addEventListener('keyup', updateCursor);

    // Hidden file input for File -> Open
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.txt,.md,.js,.css,.html,.json';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    fileInput.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        ta.value = String(reader.result || '');
        lsSet(STORAGE.notepadText, ta.value);
        updateNotepadTitle(f.name.replace(/\.txt$/i, ''), false);
        updateCursor();
      };
      reader.readAsText(f);
      fileInput.value = '';
    });

    const downloadTxt = (name) => {
      const fname = name.endsWith('.txt') ? name : `${name}.txt`;
      const blob = new Blob([ta.value], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      a.click();
      URL.revokeObjectURL(a.href);
      updateNotepadTitle(fname.replace(/\.txt$/i, ''), false);
      xpSound.play('nav');
    };

    const menus = {
      File: () => [
        { label: 'New', shortcut: 'Ctrl+N', action: () => { ta.value = ''; lsSet(STORAGE.notepadText, ''); updateNotepadTitle('Untitled', false); updateCursor(); } },
        { label: 'Open...', shortcut: 'Ctrl+O', action: () => fileInput.click() },
        { label: 'Save', shortcut: 'Ctrl+S', action: () => downloadTxt(notepadFileName) },
        { label: 'Save As...', action: () => downloadTxt(`RohanXP-Note-${Date.now()}`) },
        { sep: true },
        { label: 'Exit', action: () => window.closeWindow?.(win) },
      ],
      Edit: () => [
        { label: 'Select All', shortcut: 'Ctrl+A', action: () => { ta.focus(); ta.select(); } },
        { label: 'Time/Date', shortcut: 'F5', action: () => { ta.setRangeText(new Date().toLocaleString(), ta.selectionStart, ta.selectionEnd, 'end'); lsSet(STORAGE.notepadText, ta.value); updateCursor(); } },
        { sep: true },
        { label: 'Clear All', action: () => { ta.value = ''; lsSet(STORAGE.notepadText, ''); updateNotepadTitle(notepadFileName, true); updateCursor(); } },
      ],
      Format: () => [
        { label: 'Word Wrap', checked: notepadWordWrap, action: () => { notepadWordWrap = !notepadWordWrap; ta.style.whiteSpace = notepadWordWrap ? 'pre-wrap' : 'pre'; } },
      ],
      View: () => [
        { label: 'Status Bar', checked: statusBar.style.display !== 'none', action: () => { statusBar.style.display = statusBar.style.display === 'none' ? 'flex' : 'none'; } },
      ],
      Help: () => [
        { label: 'About Notepad', action: () => xpDialog.info('Microsoft Notepad — RohanXP Edition\nVersion 5.1 (with localStorage auto-save)', 'About Notepad') },
      ],
    };

    win.querySelectorAll('.menu-bar span').forEach((span) => {
      const key = span.textContent.trim();
      if (!menus[key]) return;
      span.addEventListener('click', (e) => {
        e.stopPropagation();
        openMenuDropdown(span, menus[key]());
      });
    });
  }

  // --- MS Paint Enhancement (Undo, Save PNG, Invert Colors, Brush Size) ---
  function setupPaintEnhancements() {
    const win = document.getElementById('window-paint');
    const canvas = document.getElementById('paint-canvas');
    const toolbar = win?.querySelector('.paint-toolbar');
    if (!win || !canvas || !toolbar) return;
    const ctx = canvas.getContext('2d');
    const undoStack = [];

    const pushUndo = () => {
      undoStack.push(canvas.toDataURL());
      if (undoStack.length > 15) undoStack.shift();
    };
    canvas.addEventListener('mousedown', pushUndo);
    canvas.addEventListener('touchstart', pushUndo, { passive: true });
    document.getElementById('paint-clear')?.addEventListener('mousedown', pushUndo);

    // Brush size selector (matches default ctx.lineWidth = 3 in script.js)
    const sizeGroup = document.createElement('div');
    sizeGroup.className = 'paint-size-group';
    sizeGroup.innerHTML = '<span>Size:</span>';
    [3, 6, 10, 18].forEach((sz, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'paint-size-btn' + (i === 0 ? ' active' : '');
      b.title = `Brush size ${sz}px`;
      b.innerHTML = `<span class="paint-size-dot" style="width:${Math.min(14, sz + 1)}px;height:${Math.min(14, sz + 1)}px;"></span>`;
      b.addEventListener('click', () => {
        sizeGroup.querySelectorAll('.paint-size-btn').forEach((x) => x.classList.toggle('active', x === b));
        ctx.lineWidth = sz;
      });
      sizeGroup.appendChild(b);
    });
    toolbar.appendChild(sizeGroup);

    const menus = {
      File: () => [
        { label: 'New', action: () => { pushUndo(); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height); } },
        { label: 'Save as PNG...', action: () => {
          const a = document.createElement('a');
          a.href = canvas.toDataURL('image/png');
          a.download = 'rohanxp-painting.png';
          a.click();
          xpSound.play('nav');
        }},
        { sep: true },
        { label: 'Exit', action: () => window.closeWindow?.(win) },
      ],
      Edit: () => [
        { label: 'Undo', shortcut: 'Ctrl+Z', disabled: undoStack.length === 0, action: () => {
          const prev = undoStack.pop();
          if (!prev) return;
          const img = new Image();
          img.onload = () => { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0); };
          img.src = prev;
        }},
        { label: 'Clear Image', action: () => { pushUndo(); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height); } },
      ],
      Image: () => [
        { label: 'Invert Colors', action: () => {
          pushUndo();
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          for (let i = 0; i < img.data.length; i += 4) {
            img.data[i] = 255 - img.data[i];
            img.data[i + 1] = 255 - img.data[i + 1];
            img.data[i + 2] = 255 - img.data[i + 2];
          }
          ctx.putImageData(img, 0, 0);
        }},
      ],
      Colors: () => ['black','red','blue','green','yellow','orange','purple','white'].map((c) => ({
        label: c.charAt(0).toUpperCase() + c.slice(1),
        action: () => {
          ctx.strokeStyle = c;
          win.querySelectorAll('.color-swatch').forEach((sw) => sw.classList.toggle('active', sw.dataset.color === c));
        },
      })),
      Help: () => [
        { label: 'About Paint', action: () => xpDialog.info('Microsoft Paint — RohanXP Edition\nIncludes undo, brush sizes, invert colors, and PNG export.', 'About Paint') },
      ],
    };

    win.querySelectorAll('.menu-bar span').forEach((span) => {
      const key = span.textContent.trim();
      if (!menus[key]) return;
      span.addEventListener('click', (e) => {
        e.stopPropagation();
        openMenuDropdown(span, menus[key]());
      });
    });
  }

  // --- Minesweeper & Explorer Menus ---
  function setupOtherMenus() {
    const msWin = document.getElementById('window-minesweeper');
    if (msWin) {
      msWin.querySelectorAll('.menu-bar span').forEach((span) => {
        const key = span.textContent.trim();
        span.addEventListener('click', (e) => {
          e.stopPropagation();
          if (key === 'Game') {
            openMenuDropdown(span, [
              { label: 'New', shortcut: 'F2', action: () => document.getElementById('ms-face')?.click() },
              { sep: true },
              { label: 'Exit', action: () => window.closeWindow?.(msWin) },
            ]);
          } else if (key === 'Help') {
            openMenuDropdown(span, [
              { label: 'How to Play', action: () => xpDialog.info('Left-click to reveal a tile. Right-click to place a flag on suspected mines. Clear all safe tiles to win!', 'Minesweeper Help') },
            ]);
          }
        });
      });
    }

    ['window-about', 'window-projects', 'window-resume'].forEach((id) => {
      const w = document.getElementById(id);
      if (!w) return;
      w.querySelectorAll('.menu-bar span').forEach((span) => {
        const key = span.textContent.trim();
        span.addEventListener('click', (e) => {
          e.stopPropagation();
          if (key === 'File') {
            openMenuDropdown(span, [
              { label: 'Open Command Prompt', action: () => window.openWindow?.('window-cmd', null) },
              { sep: true },
              { label: 'Close', action: () => window.closeWindow?.(w) },
            ]);
          } else if (key === 'View') {
            openMenuDropdown(span, [
              { label: 'Refresh', shortcut: 'F5', action: () => window.fakeRefresh?.() },
              { label: 'Display Properties', action: () => window.openWindow?.('window-display-properties', null) },
            ]);
          } else if (key === 'Help') {
            openMenuDropdown(span, [
              { label: 'About Windows', action: () => xpDialog.info('RohanXP Professional\nVersion 5.1 (Build 2600.xpsp3)\nPortfolio Edition by Rohan Ekshinge', 'About Windows') },
            ]);
          } else {
            openMenuDropdown(span, [
              { label: 'Open Run...', action: () => window.openWindow?.('window-run', null) },
            ]);
          }
        });
      });
    });
  }

  // =========================================================================
  // 10. TASKBAR MENU ACTIONS + START MENU EXTRAS + GLOBAL SHORTCUTS
  // =========================================================================
  function setupTaskbarAndShortcuts() {
    const tbMenu = document.getElementById('taskbar-menu');
    const getVisibleWins = () =>
      Array.from(document.querySelectorAll('.xp-window')).filter(
        (w) => w.style.display !== 'none' && !w.classList.contains('minimized') && !w.classList.contains('xp-dialog')
      );

    if (tbMenu) {
      let locked = lsGet(STORAGE.taskbarLocked, 'false') === 'true';
      tbMenu.querySelectorAll('.menu-item').forEach((item) => {
        const label = item.textContent.trim();
        if (['Cascade Windows', 'Tile Windows Horizontally', 'Tile Windows Vertically', 'Show the Desktop', 'Task Manager', 'Lock the Taskbar'].includes(label)) {
          item.classList.remove('disabled');
        }
        if (label === 'Lock the Taskbar') {
          item.innerHTML = `<span>${locked ? '✓ ' : ''}Lock the Taskbar</span>`;
        }
        item.addEventListener('click', () => {
          tbMenu.style.display = 'none';
          const wins = getVisibleWins();
          const dw = window.innerWidth;
          const dh = window.innerHeight - 30;
          if (label === 'Task Manager') {
            window.openWindow?.('window-taskmgr', null);
          } else if (label === 'Show the Desktop') {
            wins.forEach((w) => {
              w.style.display = 'none';
              w.classList.add('minimized');
              w.classList.remove('is-active');
              w.classList.add('is-inactive');
            });
            document.querySelectorAll('.taskbar-tab').forEach((t) => t.classList.remove('active'));
          } else if (label === 'Cascade Windows') {
            wins.forEach((w, i) => {
              w.classList.remove('maximized');
              window.Draggable?.get(w)?.enable();
              window.gsap?.set(w, { x: 0, y: 0 });
              w.style.left = `${30 + i * 26}px`;
              w.style.top = `${30 + i * 26}px`;
              window.bringWindowToFront?.(w);
            });
          } else if (label === 'Tile Windows Horizontally' && wins.length) {
            const tileWins = wins.filter((w) => w.id !== 'window-minesweeper' && w.id !== 'window-display-properties');
            if (!tileWins.length) return;
            const h = Math.floor(dh / tileWins.length);
            tileWins.forEach((w, i) => {
              w.classList.remove('maximized');
              window.Draggable?.get(w)?.enable();
              window.gsap?.set(w, { x: 0, y: 0 });
              w.style.left = '0px';
              w.style.top = `${i * h}px`;
              w.style.width = `${dw}px`;
              w.style.height = `${h}px`;
              w.style.maxWidth = 'none';
              w.style.maxHeight = 'none';
            });
          } else if (label === 'Tile Windows Vertically' && wins.length) {
            const tileWins = wins.filter((w) => w.id !== 'window-minesweeper' && w.id !== 'window-display-properties');
            if (!tileWins.length) return;
            const wd = Math.floor(dw / tileWins.length);
            tileWins.forEach((w, i) => {
              w.classList.remove('maximized');
              window.Draggable?.get(w)?.enable();
              window.gsap?.set(w, { x: 0, y: 0 });
              w.style.top = '0px';
              w.style.left = `${i * wd}px`;
              w.style.width = `${wd}px`;
              w.style.height = `${dh}px`;
              w.style.maxWidth = 'none';
              w.style.maxHeight = 'none';
            });
          } else if (label.includes('Lock the Taskbar')) {
            locked = !locked;
            lsSet(STORAGE.taskbarLocked, String(locked));
            item.innerHTML = `<span>${locked ? '✓ ' : ''}Lock the Taskbar</span>`;
          } else if (label === 'Properties') {
            window.openWindow?.('window-display-properties', null);
          }
        });
      });
    }

    const closeStartIfOpen = () => {
      const sm = document.getElementById('start-menu');
      const sb = document.getElementById('start-btn');
      if (sm && sb && sm.style.display === 'flex') sb.click();
    };

    // Wire "Control Panel" & "All Programs" in Start menu
    document.querySelectorAll('.start-item').forEach((item) => {
      const txt = item.textContent.trim();
      if (txt === 'Control Panel') {
        item.addEventListener('click', (e) => {
          e.preventDefault();
          window.openWindow?.('window-display-properties', item);
        });
      } else if (txt.includes('All Programs')) {
        item.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openMenuDropdown(item, [
            { label: 'Command Prompt', action: () => { closeStartIfOpen(); window.openWindow?.('window-cmd', null); } },
            { label: 'Task Manager', action: () => { closeStartIfOpen(); window.openWindow?.('window-taskmgr', null); } },
            { label: 'Display Properties', action: () => { closeStartIfOpen(); window.openWindow?.('window-display-properties', null); } },
            { label: 'Date and Time', action: () => { closeStartIfOpen(); window.openWindow?.('window-datetime', null); } },
            { sep: true },
            { label: 'Start Screensaver Now', action: () => { closeStartIfOpen(); startScreensaver(ssType === 'none' ? 'starfield' : ssType); } },
            { label: 'Trigger BSOD Easter Egg', action: () => { closeStartIfOpen(); window.triggerBsod?.(); } },
          ]);
        });
      }
    });

    // Global Keyboard Shortcuts: Ctrl+Shift+Esc -> Task Manager, Escape -> close dialog/menu
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'escape') {
        e.preventDefault();
        window.openWindow?.('window-taskmgr', null);
      } else if (e.key === 'Escape') {
        if (sysDialogOverlay?.classList.contains('open')) closeSysDialog(false);
        closeMenuDropdown();
      }
    });
  }

  // =========================================================================
  // INIT
  // =========================================================================
  document.addEventListener('DOMContentLoaded', () => {
    setupDisplayPropertiesTabs();
    setupSystemTray();
    attachResizeHandles();
    injectSystemWindows();
    setupDesktopIconsExtras();
    setupNotepadEnhancements();
    setupPaintEnhancements();
    setupOtherMenus();
    setupTaskbarAndShortcuts();
    resetIdleTimer();
  });
})();
