type Point = { x: number; y: number };

/** 将滚动行程中的一小段映射为缓入缓出，回滚时沿原曲线倒放。 */
function phase(progress: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

/** 沿用页面的纸色和首篇主题色，按小样的 sRGB 比例混色。 */
function mixColor(from: string, to: string, t: number) {
  if (t === 0) return from;
  if (t === 1) return to;
  return `color-mix(in srgb, ${from}, ${to} ${(t * 100).toFixed(2)}%)`;
}

/** 曲线上方的纸面先回暖，下方从底部向边缘逐渐染成首篇底色。 */
function tintCurtain(curtain: HTMLElement, timeline: HTMLElement | null, progress: number) {
  const paper = "var(--sc-paper-timeline)";
  const ink = "var(--lr-bg)";
  const warm = mixColor(paper, "#efe0d8", phase(progress, 0, .14));
  const upper = mixColor(warm, "#a5777b", phase(progress, .1, .405));
  const rose = phase(progress, 0, .18);
  const rim = mixColor(paper, "#c79e9b", rose);
  const base = mixColor(paper, "#a15d67", rose);

  // 两段纸面同步换色，保持曲线背后连续，也不改变拍立得和文字的透明度。
  timeline?.style.setProperty("background-color", upper);
  curtain.style.setProperty("--lr-wave-paper", upper);
  curtain.style.setProperty("--lr-wave-base", mixColor(base, ink, phase(progress, .125, .32)));
  curtain.style.setProperty("--lr-wave-rim", mixColor(rim, ink, phase(progress, .14, .395)));
}

/** 从实际显示的折线取样，保留用户选择的时间跨度和横向滚动位置。 */
function sampleRuler(offset: number, width: number, height: number): Point[] {
  const chart = document.querySelector<SVGSVGElement>("[data-sc-ruler-svg]");
  const curve = chart?.querySelector<SVGPathElement>("[data-sc-ruler-curve]");
  const length = curve?.getTotalLength() ?? 0;
  const points: Point[] = [];
  if (chart && curve && length) {
    const canvas = chart.getBoundingClientRect();
    const viewport = chart.closest("[data-sc-ruler-scroll]")!.getBoundingClientRect();
    const count = Math.ceil(length / 8);
    for (let i = 0; i <= count; i++) {
      const point = curve.getPointAtLength(length * i / count);
      const x = canvas.left + point.x;
      if (x < viewport.left || x > viewport.right) continue;
      points.push({ x, y: canvas.top + offset + point.y });
    }
  }
  // 没有足够的月份绘制折线时，仍可从屏幕下方展开弧线。
  const start = points[0]?.y ?? height * .84;
  const end = points.at(-1)?.y ?? start;
  points.unshift({ x: 0, y: start });
  points.push({ x: width, y: end });
  return points;
}

/** 逐渐抹平月份间的起伏，让原曲线成为上升的幕布边缘。 */
function wavePath(points: Point[], progress: number, width: number, height: number, offset: number) {
  const bend = phase(progress, .045, .29);
  const crest = height * .135 * Math.sin(Math.PI * phase(progress, .04, .43));
  const base = height * (.84 - progress * 2);
  let path = `M0 ${height}`;
  for (const { x, y } of points) {
    const arc = base - crest * Math.sin(Math.PI * x / width);
    const edge = (y - offset) * (1 - bend) + arc * bend;
    path += ` L${x.toFixed(1)} ${edge.toFixed(1)}`;
  }
  return `${path} L${width} ${height} Z`;
}

/** 用同一份滚动进度控制升幕、扉页和首图归位。首图始终来自日志自身。 */
export function setupReviewCurtain(section: HTMLElement) {
  const timeline = document.querySelector<HTMLElement>("[data-sc-timeline-section]");
  const curtain = section.querySelector<HTMLElement>("[data-lr-curtain]")!;
  const wave = curtain.querySelector<SVGPathElement>("[data-lr-wave]")!;
  const title = curtain.querySelector<HTMLElement>(".pv-lr-frontispiece")!;
  const split = section.querySelector<HTMLElement>(".pv-lr-split")!;
  const column = split.querySelector<HTMLElement>(".pv-lr-stage-col")!;
  const plate = column.querySelector<HTMLElement>("[data-lr-plate]")!;
  let points: Point[] | undefined;
  section.classList.add("has-curtain");

  // 每次升幕只采样一次。调整窗口会改变图表尺寸和可见范围。
  window.addEventListener("resize", () => { points = undefined; });

  /** 首篇与屏幕顶边重合时结束转场，容许浏览器缩放产生的亚像素误差。 */
  return function updateCurtain(top: number, firstTop: number, height: number, reduced: boolean) {
    const offset = height - top;
    const progress = offset / (offset + firstTop);
    const active = !reduced && offset > 1.5 && firstTop > 1.5;
    const rising = active && progress < .5;
    if (!rising) {
      points = undefined;
      // 回到时间轴、跳过扉页或切换为减少动态效果时，交还原有的背景样式。
      timeline?.style.removeProperty("background-color");
    }

    // 图框自身在移动，测量其未变换的外栏，避免把上一帧的位移累加进来。
    const width = document.documentElement.clientWidth;
    const box = active ? column.getBoundingClientRect() : null;
    const plateHeight = active ? plate.offsetHeight : 0;
    if (rising) points ??= sampleRuler(offset, width, height);

    section.classList.toggle("is-opening", active);
    section.classList.toggle("is-rising", rising);
    if (!active || !box) return;

    if (points) {
      wave.setAttribute("d", wavePath(points, progress, width, height, offset));
      // 刚开始滑动时让月份刻度淡出，避免不透明的浅色幕布突然盖住刻度。
      wave.style.opacity = phase(progress, 0, .06).toFixed(3);
      tintCurtain(curtain, timeline, progress);
    }

    // 留出完整的章名停驻区，再由两行字之间揭开首图。
    const enter = phase(progress, .18, .385);
    const open = phase(progress, .575, .825);
    const dock = phase(progress, .715, .925);
    const text = phase(progress, .865, .98);
    title.style.setProperty("--lr-title-opacity", (1 - phase(progress, .65, .80)).toFixed(3));
    title.style.setProperty("--lr-title-y", `${((1 - enter) * height * .21).toFixed(1)}px`);
    title.style.setProperty("--lr-long", enter.toFixed(3));
    title.style.setProperty("--lr-reviews", phase(progress, .225, .435).toFixed(3));
    title.style.setProperty("--lr-spread", `${(open * plateHeight * .51).toFixed(1)}px`);
    // 斜体 g 的下伸部越过行框，先抬起一点再揭开图片。
    title.style.setProperty("--lr-clearance", `${(.167 * phase(progress, .54, .62)).toFixed(3)}em`);
    title.style.setProperty("--lr-folio", (1 - phase(progress, .62, .705)).toFixed(3));

    // 正文接手时，裁切和位移均为零，后续阅读与放大图片使用原有布局。
    const style = split.style;
    const dx = (width - box.width) / 2 - box.left;
    const dy = (height - plateHeight) / 2 - (box.top - firstTop);
    style.setProperty("--lr-cover-x", `${(dx * (1 - dock)).toFixed(2)}px`);
    style.setProperty("--lr-cover-y", `${(dy * (1 - dock) - firstTop).toFixed(2)}px`);
    style.setProperty("--lr-crop-x", `${(26 * (1 - open)).toFixed(2)}%`);
    style.setProperty("--lr-crop-y", `${(50 * (1 - open)).toFixed(2)}%`);
    style.setProperty("--lr-text-in", text.toFixed(3));
    style.setProperty("--lr-rail-y", `${(42 * (1 - text) - firstTop + Math.max(0, dy) * (1 - dock)).toFixed(2)}px`);
  };
}
