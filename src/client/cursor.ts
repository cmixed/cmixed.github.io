/* 指针特效层：一束落在材质上的光，而不是四套并列的 canvas 特效。
 *
 *   光核     .fx-core      跟随最快的小团柔光
 *   余晖     .fx-afterglow 更大更淡、慢半拍，制造“光有惯性”
 *   尾迹     .fx-streak    只在快速移动时出现的一小段光
 *   点击脉冲 .fx-pulse     一次 DOM 环，WAAPI 播完即删
 *
 * 所有层都是 fixed 小元素，脚本只写 transform / opacity；渐变由 CSS 栅格化一次，
 * 移动交给合成器。没有 canvas、没有全屏 clearRect、没有每帧读取样式。
 * 指针静止后 rAF 自停，画面保留，零每帧开销。
 *
 * 深浅差异只在 --fx-* token：暗色是「光」，浅色是「墨」，脚本不读 data-theme。
 * 触屏只保留点击脉冲；prefers-reduced-motion 下整个文件不启动。
 *
 * 源码由 scripts/client-scripts.ts 编成经典脚本（cursor.js / ui.js），
 * 不能有顶层 import / export。 */
(() => {
  const doc = document;
  const root = doc.documentElement;

  if (typeof requestAnimationFrame !== 'function') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const CORE_FOLLOW = 0.42; /* 光核跟随系数 */
  const AFTER_FOLLOW = 0.16; /* 余晖跟随系数 */
  const STREAK_MIN_SPEED = 0.35; /* px/ms；低于它不显示尾迹 */
  const STREAK_LEN = 120; /* 与 CSS --fx-streak-len 对应 */
  const PULSE_LIFE = 520;
  const PULSE_MAX = 3;

  function layer(className: string): HTMLElement {
    const el = doc.createElement('span');
    el.className = `fx ${className}`;
    el.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(el);
    return el;
  }

  /* 先建尾迹，再建余晖，最后建光核：同一 z-index 下 DOM 顺序就是叠放顺序。 */
  const streak = FINE ? layer('fx-streak') : null;
  const after = FINE ? layer('fx-afterglow') : null;
  const core = FINE ? layer('fx-core') : null;

  let coreX = -1e4;
  let coreY = -1e4;
  let afterX = -1e4;
  let afterY = -1e4;
  let targetX = -1e4;
  let targetY = -1e4;
  let visible = false;
  let raf: number | null = null;

  function place(el: HTMLElement | null, x: number, y: number): void {
    if (!el) return;
    el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
  }

  function tick(): void {
    raf = null;
    if (!core || !after) return;

    const dx = targetX - coreX;
    const dy = targetY - coreY;
    const ax = targetX - afterX;
    const ay = targetY - afterY;

    if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) {
      coreX = targetX;
      coreY = targetY;
    } else {
      coreX += dx * CORE_FOLLOW;
      coreY += dy * CORE_FOLLOW;
    }
    afterX += ax * AFTER_FOLLOW;
    afterY += ay * AFTER_FOLLOW;

    place(core, coreX, coreY);
    place(after, afterX, afterY);

    if (
      Math.abs(targetX - coreX) >= 0.25 ||
      Math.abs(targetY - coreY) >= 0.25 ||
      Math.abs(targetX - afterX) >= 0.25 ||
      Math.abs(targetY - afterY) >= 0.25
    ) {
      raf = requestAnimationFrame(tick);
    }
  }

  function ensureTick(): void {
    if (!raf && core) raf = requestAnimationFrame(tick);
  }

  function hideStreak(): void {
    if (streak) streak.style.opacity = '0';
  }

  function hideFx(): void {
    visible = false;
    core?.classList.remove('is-visible');
    after?.classList.remove('is-visible');
    hideStreak();
    if (raf) {
      cancelAnimationFrame(raf);
      raf = null;
    }
  }

  function showFx(): void {
    if (!visible) {
      visible = true;
      coreX = targetX;
      coreY = targetY;
      afterX = targetX;
      afterY = targetY;
      place(core, coreX, coreY);
      place(after, afterX, afterY);
    }
    core?.classList.add('is-visible');
    after?.classList.add('is-visible');
  }

  let lastX = 0;
  let lastY = 0;
  let lastT = 0;
  let streakTimer = 0;

  function updateStreak(x: number, y: number, now: number): void {
    if (!streak) return;
    const dt = now - lastT;
    if (lastT && dt > 0 && dt < 80) {
      const dx = x - lastX;
      const dy = y - lastY;
      const speed = Math.hypot(dx, dy) / dt;
      if (speed > STREAK_MIN_SPEED) {
        const angle = Math.atan2(dy, dx);
        const midX = x - Math.cos(angle) * (STREAK_LEN / 2);
        const midY = y - Math.sin(angle) * (STREAK_LEN / 2);
        streak.style.transform = `translate3d(${midX}px, ${midY}px, 0) rotate(${angle}rad)`;
        streak.style.opacity = String(Math.min(0.55, (speed - STREAK_MIN_SPEED) * 0.9));
      } else {
        hideStreak();
      }
    } else {
      hideStreak();
    }
    lastX = x;
    lastY = y;
    lastT = now;
    window.clearTimeout(streakTimer);
    streakTimer = window.setTimeout(hideStreak, 80);
  }

  function suspended(): boolean {
    return root.classList.contains('modal-open');
  }

  doc.addEventListener(
    'pointermove',
    (e: PointerEvent) => {
      if (!FINE || suspended()) return;
      if (e.pointerType && e.pointerType !== 'mouse') return;

      targetX = e.clientX;
      targetY = e.clientY;
      showFx();
      ensureTick();
      updateStreak(e.clientX, e.clientY, performance.now());
    },
    { passive: true }
  );

  doc.addEventListener('mouseout', (e: MouseEvent) => {
    if (!e.relatedTarget) hideFx();
  });

  /* 弹窗打开时整层已被 CSS 藏掉；关闭时把坐标复位，避免闪回打开前那一帧。 */
  function resetFx(): void {
    hideFx();
    coreX = afterX = targetX = -1e4;
    coreY = afterY = targetY = -1e4;
    place(core, -1e4, -1e4);
    place(after, -1e4, -1e4);
  }
  doc.getElementById('siteModal')?.addEventListener('close', resetFx);

  /* 点击脉冲：不维护数组，每次点击一个 DOM 环，动画结束即删；最多同时 3 个。 */
  let pulses = 0;
  function pulse(x: number, y: number): void {
    if (suspended() || pulses >= PULSE_MAX) return;
    pulses += 1;
    const el = layer('fx-pulse');
    const at = (scale: number): string =>
      `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
    el.style.transform = at(0.2);

    const done = (): void => {
      pulses = Math.max(0, pulses - 1);
      el.remove();
    };

    if (typeof el.animate === 'function') {
      const anim = el.animate(
        [
          { opacity: 0.62, transform: at(0.2) },
          { opacity: 0, transform: at(1) },
        ],
        { duration: PULSE_LIFE, easing: 'cubic-bezier(0.16, 0.84, 0.34, 1)' }
      );
      anim.addEventListener('finish', done);
      anim.addEventListener('cancel', done);
    } else {
      // 极老浏览器：没有 WAAPI 时直接显示后移除，不留下常驻节点
      el.style.opacity = '0.62';
      window.setTimeout(done, PULSE_LIFE);
    }
  }

  doc.addEventListener(
    'pointerdown',
    (e: PointerEvent) => {
      if (suspended()) return;
      if (e.button !== undefined && e.button !== 0) return;
      pulse(e.clientX, e.clientY);
    },
    { passive: true }
  );

  /* 卡片受光：只移动固定尺寸的高光团，不写卡片的 --mx/--my，不重绘背景图。 */
  let glareCard: HTMLElement | null = null;
  let glareDot: HTMLElement | null = null;
  let glareX = 0;
  let glareY = 0;
  let glareRaf: number | null = null;

  function applyGlare(): void {
    glareRaf = null;
    if (!glareCard || !glareDot) return;
    const rect = glareCard.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    glareDot.style.transform = `translate3d(${glareX - rect.left}px, ${glareY - rect.top}px, 0)`;
  }

  doc.addEventListener(
    'pointermove',
    (e: PointerEvent) => {
      if (suspended()) return;
      const target = e.target instanceof Element ? e.target : null;
      const card = target?.closest<HTMLElement>('.card[data-card]') ?? null;
      if (card !== glareCard) {
        glareCard = card;
        glareDot = card?.querySelector<HTMLElement>('.card-glare-dot') ?? null;
      }
      if (!glareCard || !glareDot) return;
      glareX = e.clientX;
      glareY = e.clientY;
      if (!glareRaf) glareRaf = requestAnimationFrame(applyGlare);
    },
    { passive: true }
  );
})();
