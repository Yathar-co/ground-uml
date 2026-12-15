// GroundUML website behaviour. Everything here is an enhancement: without
// JavaScript the pages read fine and every download link leads to the
// GitHub releases page.
(() => {
  'use strict';

  const REPO = 'Yathar-co/ground-uml';
  const doc = document.documentElement;
  doc.classList.add('js');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const ua = navigator.userAgent;
  const os = /Windows/i.test(ua) ? 'windows'
    : /Android|iPhone|iPad|iPod/i.test(ua) ? 'mobile'
    : /Mac/i.test(ua) ? 'mac'
    : /Linux|X11|CrOS/i.test(ua) ? 'linux'
    : 'other';
  const isMac = os === 'mac';

  // ---- Navigation: current page, scrolled state, phone menu ----------------------
  const page = document.body.dataset.page;
  $$('[data-nav]').forEach((a) => { if (a.dataset.nav === page) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); } });
  const nav = $('.nav');
  const menuBtn = $('#menu-btn');
  if (menuBtn) {
    const setOpen = (open) => { doc.classList.toggle('nav-open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
    menuBtn.addEventListener('click', () => setOpen(!doc.classList.contains('nav-open')));
    $$('#nav-links a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  }

  // ---- Scroll: progress bar, nav background, hero screenshot tilt -----------------
  const bar = $('.progress span');
  const shot = $('#shot');
  let ticking = false;
  function onScroll() {
    ticking = false;
    const y = window.scrollY;
    const max = doc.scrollHeight - window.innerHeight;
    if (bar) bar.style.setProperty('--p', max > 0 ? (y / max).toFixed(4) : '0');
    if (nav) nav.classList.toggle('scrolled', y > 8);
    if (shot && !reduced) {
      // Tilted back at the top of the page, flat once scrolled ~60% of a screen.
      const t = Math.min(1, y / (window.innerHeight * 0.6));
      shot.style.setProperty('--tilt-x', `${(22 * (1 - t)).toFixed(2)}deg`);
      shot.style.setProperty('--tilt-s', (0.94 + 0.06 * t).toFixed(4));
    }
  }
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // ---- Pointer effects: glow that follows the cursor, card spotlights, tilt -------
  if (finePointer && !reduced) {
    const glow = $('.cursor-glow');
    let gx = 0, gy = 0, cx = 0, cy = 0, moving = false;
    const follow = () => {
      cx += (gx - cx) * 0.12; cy += (gy - cy) * 0.12;
      if (glow) { glow.style.setProperty('--cx', `${cx.toFixed(1)}px`); glow.style.setProperty('--cy', `${cy.toFixed(1)}px`); }
      if (Math.abs(gx - cx) + Math.abs(gy - cy) > 0.5) requestAnimationFrame(follow); else moving = false;
    };
    window.addEventListener('pointermove', (e) => {
      gx = e.clientX; gy = e.clientY;
      doc.classList.add('has-pointer');
      if (!moving) { moving = true; requestAnimationFrame(follow); }
    }, { passive: true });
    document.addEventListener('pointerleave', () => doc.classList.remove('has-pointer'));

    document.addEventListener('pointermove', (e) => {
      const card = e.target instanceof Element && e.target.closest('.spot');
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    }, { passive: true });

    const stage = $('#stage');
    if (stage && shot) {
      stage.addEventListener('pointermove', (e) => {
        const r = stage.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        shot.style.setProperty('--tilt-y', `${((px - 0.5) * 6).toFixed(2)}deg`);
        shot.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
        shot.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
      });
      stage.addEventListener('pointerleave', () => shot.style.setProperty('--tilt-y', '0deg'));
    }

    // Buttons lean towards the pointer.
    $$('.magnetic').forEach((btn) => {
      btn.addEventListener('pointermove', (e) => {
        const r = btn.getBoundingClientRect();
        const dx = (e.clientX - r.left - r.width / 2) / r.width, dy = (e.clientY - r.top - r.height / 2) / r.height;
        btn.style.transform = `translate(${(dx * 8).toFixed(1)}px, ${(dy * 8).toFixed(1)}px)`;
      });
      btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
    });
  }

  // ---- Reveal on scroll, count-up numbers, diagram drawing ------------------------
  const counters = new WeakSet();
  function countUp(el) {
    if (counters.has(el)) return;
    counters.add(el);
    const to = Number(el.dataset.to), decimals = Number(el.dataset.decimals || 0);
    if (reduced || to === 0) { el.textContent = to.toFixed(decimals); return; }
    const start = performance.now(), dur = 1400;
    const step = (now) => {
      const t = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - t, 4);
      el.textContent = (to * e).toFixed(decimals);
      if (t < 1) requestAnimationFrame(step);
    };
    el.textContent = (0).toFixed(decimals);
    requestAnimationFrame(step);
  }
  // Stagger siblings that appear together.
  $$('.reveal').forEach((el) => {
    const sibs = Array.from(el.parentElement ? el.parentElement.children : []).filter((c) => c.classList.contains('reveal'));
    const i = sibs.indexOf(el);
    if (i > 0) el.style.setProperty('--stagger', `${Math.min(i, 8) * 70}ms`);
  });
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      el.classList.add('in');
      // Once shown, hand transform back to hover effects such as the card tilt.
      setTimeout(() => el.classList.remove('reveal', 'in'), 1000 + (parseFloat(getComputedStyle(el).getPropertyValue('--stagger')) || 0));
      $$('.count', el).forEach(countUp);
      if (el.matches('.model-art')) $('#uml')?.classList.add('drawn');
      io.unobserve(el);
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }) : null;
  $$('.reveal').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));
  if (!io) { $$('.count').forEach(countUp); $('#uml')?.classList.add('drawn'); }

  // ---- Interactive class diagram: hover to trace relations, drag to rearrange ----
  const uml = $('#uml');
  if (uml) {
    const nodes = $$('.node', uml);
    const edges = $$('.edge', uml);
    const label = $('.lbl', uml);
    nodes.forEach((n, i) => n.style.setProperty('--i', String(i)));
    const VIEW = uml.viewBox.baseVal;
    const pos = new Map();
    const home = new Map();
    for (const n of nodes) {
      const m = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(n.getAttribute('transform') || '');
      const r = $('rect', n);
      const p = { x: Number(m[1]), y: Number(m[2]), w: Number(r.getAttribute('width')), h: Number(r.getAttribute('height')) };
      pos.set(n.dataset.id, p);
      home.set(n.dataset.id, { x: p.x, y: p.y });
    }
    // Where the line from a box's centre towards (tx, ty) leaves the box.
    const exit = (p, tx, ty) => {
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      const dx = tx - cx, dy = ty - cy;
      if (!dx && !dy) return { x: cx, y: cy };
      const s = Math.min(Math.abs((p.w / 2) / (dx || 1e-9)), Math.abs((p.h / 2) / (dy || 1e-9)));
      return { x: cx + dx * s, y: cy + dy * s };
    };
    const route = () => {
      for (const e of edges) {
        const a = pos.get(e.dataset.a), b = pos.get(e.dataset.b);
        const s0 = exit(a, b.x + b.w / 2, b.y + b.h / 2), e0 = exit(b, a.x + a.w / 2, a.y + a.h / 2);
        e.setAttribute('d', `M${s0.x.toFixed(1)} ${s0.y.toFixed(1)} L${e0.x.toFixed(1)} ${e0.y.toFixed(1)}`);
        if (label && e.dataset.a === 'library') {
          label.setAttribute('x', ((s0.x + e0.x) / 2).toFixed(1));
          label.setAttribute('y', ((s0.y + e0.y) / 2 - 8).toFixed(1));
        }
      }
    };
    const place = (id) => { const p = pos.get(id); $(`.node[data-id="${id}"]`, uml).setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`); };
    route();
    // Once drawn, edges can change length freely.
    setTimeout(() => uml.classList.add('settled'), reduced ? 0 : 2600);

    const focus = (id) => {
      uml.classList.add('focus');
      const linked = new Set([id]);
      for (const e of edges) {
        const on = e.dataset.a === id || e.dataset.b === id;
        e.classList.toggle('on', on);
        if (on) { linked.add(e.dataset.a); linked.add(e.dataset.b); }
      }
      nodes.forEach((n) => n.classList.toggle('on', linked.has(n.dataset.id)));
    };
    const clear = () => { uml.classList.remove('focus'); $$('.on', uml).forEach((x) => x.classList.remove('on')); };
    const reset = $('#model-reset');
    let drag = null;
    const toSvg = (e) => {
      const pt = uml.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      return pt.matrixTransform(uml.getScreenCTM().inverse());
    };
    for (const n of nodes) {
      const id = n.dataset.id;
      n.addEventListener('pointerenter', () => { if (!drag) focus(id); });
      n.addEventListener('pointerleave', () => { if (!drag) clear(); });
      n.addEventListener('pointerdown', (e) => {
        const p = toSvg(e), q = pos.get(id);
        drag = { id, dx: p.x - q.x, dy: p.y - q.y, moved: false };
        try { n.setPointerCapture(e.pointerId); } catch { /* not needed: moves are tracked on the window */ }
        n.classList.add('dragging');
        n.parentNode.appendChild(n); // bring to front
        focus(id);
        e.preventDefault();
      });
    }
    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = toSvg(e), q = pos.get(drag.id);
      q.x = Math.max(VIEW.x - 20, Math.min(VIEW.x + VIEW.width - q.w + 20, p.x - drag.dx));
      q.y = Math.max(VIEW.y - 20, Math.min(VIEW.y + VIEW.height - q.h + 20, p.y - drag.dy));
      drag.moved = true;
      place(drag.id);
      route();
      reset?.classList.add('show');
    });
    const endDrag = (e) => {
      if (!drag) return;
      const n = $(`.node[data-id="${drag.id}"]`, uml);
      n.classList.remove('dragging');
      drag = null;
      if (!(e.target instanceof Element && n.contains(e.target))) clear();
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    reset?.addEventListener('click', () => {
      const from = new Map([...pos].map(([k, p]) => [k, { x: p.x, y: p.y }]));
      const t0 = performance.now(), dur = reduced ? 1 : 600;
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur), k = 1 - Math.pow(1 - t, 3);
        for (const [id, p] of pos) {
          const a = from.get(id), b = home.get(id);
          p.x = a.x + (b.x - a.x) * k; p.y = a.y + (b.y - a.y) * k;
          place(id);
        }
        route();
        if (t < 1) requestAnimationFrame(step); else reset.classList.remove('show');
      };
      requestAnimationFrame(step);
    });
  }

  // ---- Typing demo: UML text becomes structured members --------------------------
  const typing = $('#typing');
  if (typing) {
    const samples = [
      { text: '+renew(days: Integer): void', vis: 'public', name: 'renew', params: 'days: Integer', ret: 'void' },
      { text: '#search(query: String): Item[*]', vis: 'protected', name: 'search', params: 'query: String', ret: 'Item[*]' },
      { text: '-isOverdue(): Boolean', vis: 'private', name: 'isOverdue', params: '(none)', ret: 'Boolean' },
    ];
    const paint = (s) => s
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/^([+\-#~])/, '<span class="vis">$1</span>')
      .replace(/: ([A-Za-z[\]*]+)/g, ': <span class="ty">$1</span>')
      .replace(/([():,])/g, '<span class="pn">$1</span>');
    const parsed = $('#parsed');
    const show = (sample) => {
      if (!parsed) return;
      for (const key of ['vis', 'name', 'params', 'ret']) {
        const v = $(`[data-f="${key}"]`, parsed);
        if (!v) continue;
        v.textContent = sample[key];
        v.classList.add('flash');
        setTimeout(() => v.classList.remove('flash'), 600);
      }
    };
    if (reduced) {
      typing.innerHTML = paint(samples[0].text);
      show(samples[0]);
    } else {
      let si = 0;
      const run = () => {
        const s = samples[si];
        let i = 0;
        const type = () => {
          i++;
          typing.innerHTML = paint(s.text.slice(0, i));
          if (i < s.text.length) setTimeout(type, 45 + Math.random() * 55);
          else { show(s); setTimeout(erase, 2400); }
        };
        const erase = () => {
          i--;
          typing.innerHTML = paint(s.text.slice(0, i));
          if (i > 0) setTimeout(erase, 18);
          else { si = (si + 1) % samples.length; setTimeout(run, 400); }
        };
        type();
      };
      // Start when visible.
      const tio = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { tio.disconnect(); run(); } }) : null;
      if (tio) tio.observe(typing); else run();
    }
  }

  // ---- Sub-page tabs and docs table of contents follow the scroll -----------------
  const trackers = $$('.tabs a[href^="#"], .toc a[href^="#"]');
  if (trackers.length && 'IntersectionObserver' in window) {
    const byId = new Map(trackers.map((a) => [a.getAttribute('href').slice(1), a]));
    const sio = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const group = byId.get(e.target.id)?.parentElement;
        if (!group) continue;
        $$('a', group).forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${e.target.id}`));
      }
    }, { rootMargin: '-30% 0px -60% 0px' });
    byId.forEach((_, id) => { const t = document.getElementById(id); if (t) sio.observe(t); });
  }

  // ---- Keyboard shortcuts shown for the visitor's computer ------------------------
  const kbds = $$('kbd[data-key]');
  if (kbds.length) {
    const MAC = { CmdOrCtrl: '⌘', Cmd: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Backspace: '⌫', Delete: '⌦', Tab: '⇥' };
    const PC = { CmdOrCtrl: 'Ctrl', Cmd: 'Ctrl' };
    for (const k of kbds) {
      const acc = (isMac && k.dataset.mac) || k.dataset.key;
      const parts = acc.split('+').map((p) => (isMac ? MAC[p] : PC[p]) || p);
      const frag = document.createDocumentFragment();
      parts.forEach((p, i) => {
        const el = i === 0 ? k : document.createElement('kbd');
        el.textContent = p;
        if (i > 0) frag.append(el);
      });
      k.after(frag);
    }
    const label = $('#kbd-os');
    if (label) label.textContent = isMac ? 'macOS' : os === 'windows' ? 'Windows' : os === 'linux' ? 'Linux' : 'Windows and Linux';
  }

  // ---- Copy buttons ---------------------------------------------------------------
  $$('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const src = document.getElementById(btn.dataset.copy);
      if (!src) return;
      const text = src.innerText.split('\n').map((l) => l.replace(/^\$\s?/, '')).join('\n');
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = 'Copied';
        btn.classList.add('done');
        setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('done'); }, 1800);
      } catch { /* clipboard not allowed: the text is still selectable */ }
    });
  });

  // ---- Button ripple ---------------------------------------------------------------
  document.addEventListener('pointerdown', (e) => {
    const btn = e.target instanceof Element && e.target.closest('.btn');
    if (!btn || reduced) return;
    const r = btn.getBoundingClientRect();
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.left = `${e.clientX - r.left}px`;
    dot.style.top = `${e.clientY - r.top}px`;
    btn.append(dot);
    setTimeout(() => dot.remove(), 650);
  });

  // ---- Cards tilt towards the pointer ----------------------------------------------
  if (finePointer && !reduced) {
    $$('.tilt').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        el.classList.add('tilting');
        el.style.setProperty('--ry', `${(px * 6).toFixed(2)}deg`);
        el.style.setProperty('--rx', `${(-py * 6).toFixed(2)}deg`);
      });
      el.addEventListener('pointerleave', () => {
        el.classList.remove('tilting');
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
      });
    });
  }

  // ---- Screenshot hotspots ---------------------------------------------------------
  $$('.hotspot').forEach((h) => {
    h.style.left = `${h.dataset.x}%`;
    h.style.top = `${h.dataset.y}%`;
    h.setAttribute('aria-label', $('b', h)?.textContent || 'Explain');
    h.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = !h.classList.contains('open');
      $$('.hotspot.open').forEach((o) => o.classList.remove('open'));
      h.classList.toggle('open', open);
    });
  });
  document.addEventListener('click', () => $$('.hotspot.open').forEach((o) => o.classList.remove('open')));

  // ---- Features: sliding tab indicator, diagram type filter ------------------------
  const ink = $('.tab-ink');
  if (ink) {
    const moveInk = () => {
      const active = $('.tabs .tab.active');
      if (!active) { ink.style.opacity = '0'; return; }
      ink.style.opacity = '1';
      ink.style.left = `${active.offsetLeft}px`;
      ink.style.width = `${active.offsetWidth}px`;
    };
    new MutationObserver(moveInk).observe($('.tabs'), { subtree: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', moveInk);
  }
  $$('.filter').forEach((f) => f.addEventListener('click', () => {
    $$('.filter').forEach((b) => { b.classList.toggle('active', b === f); b.setAttribute('aria-pressed', String(b === f)); });
    const g = f.dataset.filter;
    $$('.type').forEach((t) => {
      const show = g === 'all' || t.dataset.group === g;
      t.classList.toggle('hidden', !show);
      if (show && !reduced) t.animate([{ opacity: 0, transform: 'translateY(10px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  }));

  // ---- FAQ search -------------------------------------------------------------------
  const q = $('#faq-q');
  if (q) {
    const items = $$('.faq details');
    const originals = new Map(items.map((d) => [d, d.innerHTML]));
    const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    q.addEventListener('input', () => {
      const term = q.value.trim();
      let shown = 0;
      for (const d of items) {
        d.innerHTML = originals.get(d);
        const match = !term || d.textContent.toLowerCase().includes(term.toLowerCase());
        d.hidden = !match;
        d.classList.add('in');
        if (match) shown++;
        if (match && term.length > 1) {
          d.open = true;
          // Highlight matches in text nodes only.
          const walker = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
          const hits = [];
          while (walker.nextNode()) if (new RegExp(escRe(term), 'i').test(walker.currentNode.nodeValue)) hits.push(walker.currentNode);
          for (const node of hits) {
            const frag = document.createDocumentFragment();
            node.nodeValue.split(new RegExp(`(${escRe(term)})`, 'i')).forEach((part, i) => {
              if (i % 2) { const m = document.createElement('mark'); m.textContent = part; frag.append(m); } else if (part) frag.append(part);
            });
            node.replaceWith(frag);
          }
        } else if (!term) d.open = false;
      }
      const empty = $('#faq-empty');
      if (empty) empty.style.display = shown ? 'none' : 'block';
    });
  }

  // ---- Docs: press a shortcut, see it light up ---------------------------------------
  const keyOut = $('#key-out');
  if (keyOut) {
    const NAMES = { ' ': 'Space', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
    document.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) return;
      const primary = isMac ? e.metaKey : e.ctrlKey;
      const parts = [];
      if (primary) parts.push('CmdOrCtrl');
      if (isMac && e.ctrlKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      let key = e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5) : e.key;
      if (e.code === 'Equal') key = '='; else if (e.code === 'Minus') key = '-'; else if (e.code === 'Slash') key = '/';
      else if (e.code === 'Quote') key = "'"; else if (e.code === 'BracketLeft') key = '['; else if (e.code === 'BracketRight') key = ']';
      parts.push(key.length === 1 ? key.toUpperCase() : key);
      const acc = parts.join('+');
      const rows = $$('.shortcut-group dl > div').filter((row) => {
        const k = $('kbd[data-key]', row);
        return k && ((isMac && k.dataset.mac) || k.dataset.key).toLowerCase() === acc.toLowerCase();
      });
      const pretty = acc.split('+').map((p) => (isMac ? { CmdOrCtrl: '⌘', Alt: '⌥', Shift: '⇧', Ctrl: '⌃' }[p] : { CmdOrCtrl: 'Ctrl' }[p]) || NAMES[p] || p).join(isMac ? '' : '+');
      keyOut.textContent = rows.length ? `${pretty} → ${$('dt', rows[0]).textContent}` : `${pretty} · not a GroundUML shortcut`;
      if (rows.length) {
        e.preventDefault();
        rows.forEach((row) => {
          row.classList.remove('hit');
          void row.offsetWidth;
          row.classList.add('hit');
          setTimeout(() => row.classList.remove('hit'), 1200);
        });
        rows[0].scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      }
    });
  }

  // ---- Back to top -------------------------------------------------------------------
  const toTop = $('#to-top');
  if (toTop) {
    toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }));
    window.addEventListener('scroll', () => toTop.classList.toggle('show', window.scrollY > window.innerHeight * 1.2), { passive: true });
  }

  // ---- Downloads: newest release's files, visitor's system highlighted ------------
  const PATTERNS = {
    'mac-arm': /_aarch64\.dmg$/i,
    'mac-intel': /_x64\.dmg$/i,
    'win-exe': /_x64-setup\.exe$/i,
    'win-msi': /_x64.*\.msi$/i,
    'linux-appimage': /\.AppImage$/i,
    'linux-deb': /\.deb$/i,
    'linux-rpm': /\.rpm$/i,
  };
  const LABELS = { mac: 'Download for macOS', windows: 'Download for Windows', linux: 'Download for Linux' };
  const PRIMARY = { mac: 'mac-arm', windows: 'win-exe', linux: 'linux-appimage' };

  const card = $(`.dl[data-os="${os}"]`);
  if (card) card.classList.add('current');
  const heroLabel = $('#hero-download-label');
  if (heroLabel) {
    if (LABELS[os]) heroLabel.textContent = LABELS[os];
    else if (os === 'mobile') {
      heroLabel.textContent = 'Get it for your computer';
      const hint = $('#hero-hint');
      if (hint) hint.textContent = 'GroundUML runs on macOS, Windows, Linux and desktop browsers.';
    }
  }

  async function wireRelease() {
    let release;
    try {
      const cached = sessionStorage.getItem('gu-release');
      if (cached) release = JSON.parse(cached);
    } catch { /* storage may be blocked */ }
    if (!release) {
      try {
        const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
        if (!res.ok) return; // no published release yet: keep the links to the releases page
        release = await res.json();
        try { sessionStorage.setItem('gu-release', JSON.stringify({ tag_name: release.tag_name, html_url: release.html_url, assets: (release.assets || []).map((a) => ({ name: a.name, size: a.size, browser_download_url: a.browser_download_url })) })); } catch { /* ignore */ }
      } catch {
        return;
      }
    }
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const version = String(release.tag_name || '').replace(/^v/, '');
    if (/^\d+\.\d+\.\d+/.test(version)) $$('[data-version]').forEach((el) => { el.textContent = version; });

    const safe = (u) => typeof u === 'string' && /^https:\/\/github\.com\//.test(u);
    let found = 0;
    for (const btn of $$('[data-asset]')) {
      const asset = assets.find((a) => PATTERNS[btn.dataset.asset].test(a.name) && safe(a.browser_download_url));
      if (!asset) continue;
      btn.href = asset.browser_download_url;
      btn.title = `${asset.name} · ${(asset.size / 1048576).toFixed(1)} MB`;
      found++;
    }
    const primaryAsset = PRIMARY[os] && assets.find((a) => PATTERNS[PRIMARY[os]].test(a.name) && safe(a.browser_download_url));
    const heroBtn = $('#hero-download');
    if (heroBtn && primaryAsset) heroBtn.href = primaryAsset.browser_download_url;
    const status = $('#dl-status');
    if (status && found) {
      status.textContent = `Version ${version || release.tag_name}. All files and release notes are on the `;
      const a = document.createElement('a');
      a.href = safe(release.html_url) ? release.html_url : `https://github.com/${REPO}/releases`;
      a.rel = 'noopener';
      a.textContent = 'release page';
      status.append(a, '.');
    }
  }
  wireRelease();
})();
