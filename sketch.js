// ─────────────────────────────────────────────────────────────────────────────
// Credit Optimizer — Fronteira Eficiente (p5.js)
// Banco Pan · Risco × Retorno por Cluster
// Features: pan/zoom, trend curve, cluster editing
// ─────────────────────────────────────────────────────────────────────────────

// ── Dataset ───────────────────────────────────────────────────────────────────
const DATA = [
  { cluster: "C-12", pd: 1.2,  receita: 4500, volume: 1200, status: "oportunidade" },
  { cluster: "C-03", pd: 1.8,  receita: 5100, volume: 980,  status: "oportunidade" },
  { cluster: "C-07", pd: 2.4,  receita: 3900, volume: 1550, status: "oportunidade" },
  { cluster: "C-19", pd: 2.9,  receita: 5400, volume: 620,  status: "oportunidade" },
  { cluster: "C-05", pd: 3.8,  receita: 3200, volume: 850,  status: "manutencao"   },
  { cluster: "C-11", pd: 4.1,  receita: 2700, volume: 1900, status: "manutencao"   },
  { cluster: "C-08", pd: 4.6,  receita: 4100, volume: 430,  status: "manutencao"   },
  { cluster: "C-22", pd: 5.0,  receita: 2200, volume: 1100, status: "manutencao"   },
  { cluster: "C-15", pd: 5.2,  receita: 1800, volume: 2100, status: "risco"        },
  { cluster: "C-17", pd: 6.4,  receita: 1400, volume: 760,  status: "risco"        },
  { cluster: "C-09", pd: 7.1,  receita: 2500, volume: 390,  status: "risco"        },
  { cluster: "C-21", pd: 8.3,  receita: 900,  volume: 1450, status: "risco"        },
  { cluster: "C-04", pd: 9.0,  receita: 600,  volume: 580,  status: "risco"        },
];

// ── Palette ───────────────────────────────────────────────────────────────────
const COLORS = {
  bg:           "#F8F9FE",
  bgDrag:       "#F0F2FC",
  grid:         "#E5E7EB",
  axis:         "#C4C8D0",
  axisLabel:    "#6B7280",
  oportunidade: "#10B981",
  manutencao:   "#F59E0B",
  risco:        "#EF4444",
  frontier:     "#6366F1",
  trend:        "#8B5CF6",
  selected:     "#F59E0B",
  tooltipBg:    "#1A1D23",
  tooltipText:  "#F9FAFB",
};

// ── Canvas / chart layout ─────────────────────────────────────────────────────
const W          = 836;
const H          = 520;
const PAD_LEFT   = 78;
const PAD_RIGHT  = 28;
const PAD_TOP    = 28;
const PAD_BOT    = 68;

const X_MIN = 0,  X_MAX = 10;
const Y_MIN = 0,  Y_MAX = 6000;
const BUBBLE_MIN = 28;   // min radius px (world space)
const BUBBLE_MAX = 54;   // max radius px (world space)

// ── Pan / Zoom state ──────────────────────────────────────────────────────────
let panX = 0, panY = 0;
let zoom = 1;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 7;

let isDragging   = false;
let dragMoved    = false;
let dragStartX   = 0, dragStartY = 0;
let lastMX       = 0, lastMY    = 0;
const DRAG_THRESH = 5;

// ── App state ─────────────────────────────────────────────────────────────────
let clusters        = [];
let frontier        = [];
let regrCoeffs      = [];
let selectedCluster = null;
let hoveredAny      = false;

// ─────────────────────────────────────────────────────────────────────────────
// COORDINATE TRANSFORMS
// World space  = canvas-relative pixels (0..W, 0..H) before pan/zoom
// Screen space = actual pixels the user sees (same as world when pan=0, zoom=1)
// Data space   = pd [0..10] × receita [0..6000]
// ─────────────────────────────────────────────────────────────────────────────

function worldToScreen(wx, wy) {
  return {
    x: (wx - W / 2) * zoom + W / 2 + panX,
    y: (wy - H / 2) * zoom + H / 2 + panY,
  };
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - panX - W / 2) / zoom + W / 2,
    y: (sy - panY - H / 2) / zoom + H / 2,
  };
}

function dataToWorld(pd, receita) {
  return {
    x: map(pd,      X_MIN, X_MAX, PAD_LEFT,     W - PAD_RIGHT),
    y: map(receita, Y_MIN, Y_MAX, H - PAD_BOT,  PAD_TOP),
  };
}

function isMouseInCanvas() {
  return mouseX >= 0 && mouseX <= W && mouseY >= 0 && mouseY <= H;
}

function isPanelOpen() {
  return document.getElementById('edit-panel').classList.contains('open');
}

// ─────────────────────────────────────────────────────────────────────────────
// POLYNOMIAL REGRESSION (quadratic, degree 2)
// ─────────────────────────────────────────────────────────────────────────────

function gaussianElim(A, b) {
  const n   = b.length;
  const aug = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(aug[row][col]) > Math.abs(aug[maxRow][col])) maxRow = row;
    }
    [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];
    for (let row = col + 1; row < n; row++) {
      const f = aug[row][col] / aug[col][col];
      for (let k = col; k <= n; k++) aug[row][k] -= f * aug[col][k];
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = aug[i][n];
    for (let j = i + 1; j < n; j++) x[i] -= aug[i][j] * x[j];
    x[i] /= aug[i][i];
  }
  return x;
}

function polyRegression(xs, ys, degree) {
  const d = degree + 1;
  const A = Array.from({ length: d }, (_, i) =>
    Array.from({ length: d }, (_, j) =>
      xs.reduce((acc, x) => acc + Math.pow(x, i + j), 0)
    )
  );
  const b = Array.from({ length: d }, (_, i) =>
    xs.reduce((acc, x, idx) => acc + Math.pow(x, i) * ys[idx], 0)
  );
  return gaussianElim(A, b);
}

function evalPoly(coeffs, x) {
  return coeffs.reduce((acc, c, k) => acc + c * Math.pow(x, k), 0);
}

// ─────────────────────────────────────────────────────────────────────────────
// CLUSTER BUBBLE CLASS
// ─────────────────────────────────────────────────────────────────────────────

class ClusterBubble {
  constructor(data) {
    this.cluster     = data.cluster;
    this.pd          = data.pd;
    this.receita     = data.receita;
    this.volume      = data.volume;
    this.status      = data.status;

    // Store originals for reset
    this.origPd      = data.pd;
    this.origReceita = data.receita;
    this.origStatus  = data.status;

    // World-space position + radius (updated by computePosition)
    this.wx = 0;
    this.wy = 0;
    this.wr = 0;

    this.hovered   = false;
    this._alpha    = 200;
    this._targetA  = 200;
    this._pulse    = 0; // for selected animation
  }

  computePosition(allVolumes) {
    const wp   = dataToWorld(this.pd, this.receita);
    this.wx    = wp.x;
    this.wy    = wp.y;
    const vMin = min(allVolumes);
    const vMax = max(allVolumes);
    this.wr    = map(this.volume, vMin, vMax, BUBBLE_MIN, BUBBLE_MAX);
  }

  // Screen-space helpers
  screenPos() { return worldToScreen(this.wx, this.wy); }
  screenR()   { return this.wr * zoom; }

  isSelected() { return this === selectedCluster; }

  statusColor(alpha) {
    const hex = COLORS[this.status] || "#888";
    const c   = color(hex);
    if (alpha !== undefined) c.setAlpha(alpha);
    return c;
  }

  checkHover() {
    if (!isMouseInCanvas()) { this.hovered = false; return; }
    // Convert mouse to world space for distance check
    const mw      = screenToWorld(mouseX, mouseY);
    this.hovered  = dist(mw.x, mw.y, this.wx, this.wy) < this.wr;
    this._targetA = this.hovered ? 255 : 200;
  }

  update() {
    this._alpha = lerp(this._alpha, this._targetA, 0.15);
    this._pulse = (this._pulse + 0.06) % TWO_PI;
  }

  // ── Draw in WORLD SPACE (called inside push/transform/pop) ────────────────
  draw() {
    const selected = this.isSelected();

    // Pulsing selection ring
    if (selected) {
      const pulse  = (sin(this._pulse) + 1) / 2;
      const ringR  = this.wr + map(pulse, 0, 1, 6, 14);
      noFill();
      const ringC = this.statusColor(map(pulse, 0, 1, 80, 25));
      stroke(ringC);
      strokeWeight(3 / zoom);
      ellipse(this.wx, this.wy, ringR * 2);
    }

    // Hover glow
    if (this.hovered && !selected) {
      noFill();
      stroke(this.statusColor(50));
      strokeWeight(10 / zoom);
      ellipse(this.wx, this.wy, (this.wr + 6) * 2);
    }

    // Bubble fill
    const c = this.statusColor(this._alpha);
    fill(c);

    const strokeAlpha = selected ? 230 : (this.hovered ? 220 : 100);
    stroke(color(255, 255, 255, strokeAlpha));
    strokeWeight((selected ? 3 : 1.5) / zoom);

    ellipse(this.wx, this.wy, this.wr * 2);

    // Cluster label (only if bubble is large enough on screen)
    if (this.wr * zoom >= 28) {
      noStroke();
      fill(255, 255, 255, 230);
      textAlign(CENTER, CENTER);
      textSize(10 / zoom);
      textStyle(BOLD);
      text(this.cluster, this.wx, this.wy);
    }

    textStyle(NORMAL);
  }

  // ── Draw tooltip in SCREEN SPACE (called after pop()) ─────────────────────
  drawTooltip() {
    // Hide tooltip for selected cluster — the edit panel shows its info
    if (!this.hovered || this.isSelected()) return;

    const sp  = this.screenPos();
    const sr  = this.screenR();
    const pad = 14, lh = 20;

    const lines = [
      `Cluster    ${this.cluster}`,
      `PD         ${this.pd.toFixed(1)}%`,
      `Receita    R$ ${this.receita.toLocaleString("pt-BR")}`,
      `Volume     ${this.volume.toLocaleString("pt-BR")} clientes`,
      `Clique para editar`,
    ];

    const bw = 218;
    const bh = pad * 2 + lines.length * lh;

    let tx = sp.x + sr + 12;
    let ty = sp.y - bh / 2;
    if (tx + bw > W - 10)  tx = sp.x - sr - bw - 12;
    ty = constrain(ty, PAD_TOP, H - PAD_BOT - bh);

    drawingContext.shadowColor   = "rgba(0,0,0,.18)";
    drawingContext.shadowBlur    = 12;
    drawingContext.shadowOffsetY = 4;

    fill(color(COLORS.tooltipBg));
    noStroke();
    rect(tx, ty, bw, bh, 10);

    drawingContext.shadowBlur    = 0;
    drawingContext.shadowOffsetY = 0;

    // Status dot
    fill(this.statusColor(255));
    rect(tx + pad, ty + pad, 8, 8, 2);

    fill(color(COLORS.tooltipText));
    textAlign(LEFT, TOP);

    lines.forEach((line, i) => {
      const isFirst = i === 0;
      const isLast  = i === lines.length - 1;
      textSize(isFirst ? 12 : 11);
      textStyle(isFirst ? BOLD : NORMAL);
      fill(isLast ? color(150, 150, 180) : color(COLORS.tooltipText));
      const lx = isFirst ? tx + pad + 14 : tx + pad;
      text(line, lx, ty + pad + i * lh + (isFirst ? 0 : 2));
    });

    textStyle(NORMAL);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// EFFICIENT FRONTIER
// ─────────────────────────────────────────────────────────────────────────────

function computeFrontier(cls) {
  const sorted = [...cls].sort((a, b) => a.pd - b.pd);
  const front  = [];
  let   maxR   = -Infinity;
  for (const c of sorted) {
    if (c.receita >= maxR) { front.push(c); maxR = c.receita; }
  }
  return front;
}

// Called in WORLD SPACE
function drawFrontier(front) {
  if (front.length < 2) return;
  const pts = front.map(c => ({ x: c.wx, y: c.wy }));

  drawingContext.setLineDash([8 / zoom, 5 / zoom]);
  stroke(color(COLORS.frontier));
  strokeWeight(2 / zoom);
  noFill();

  beginShape();
  curveVertex(pts[0].x, pts[0].y);
  pts.forEach(p => curveVertex(p.x, p.y));
  curveVertex(pts[pts.length - 1].x, pts[pts.length - 1].y);
  endShape();

  drawingContext.setLineDash([]);

  const mid = pts[Math.floor(pts.length / 2)];
  noStroke();
  fill(color(COLORS.frontier));
  textAlign(LEFT, BOTTOM);
  textSize(10 / zoom);
  textStyle(ITALIC);
  text("Fronteira Eficiente", mid.x + 10 / zoom, mid.y - 8 / zoom);
  textStyle(NORMAL);
}

// ─────────────────────────────────────────────────────────────────────────────
// TREND CURVE (quadratic regression)
// ─────────────────────────────────────────────────────────────────────────────

// Called in WORLD SPACE
function drawTrendCurve(coeffs) {
  if (!coeffs || coeffs.length === 0) return;

  const steps = 200;
  const pts   = [];

  for (let i = 0; i <= steps; i++) {
    const pd      = map(i, 0, steps, X_MIN, X_MAX);
    const receita = evalPoly(coeffs, pd);
    if (receita < Y_MIN * 1.5 || receita > Y_MAX * 1.5) continue;
    pts.push({
      x: map(pd,      X_MIN, X_MAX, PAD_LEFT,    W - PAD_RIGHT),
      y: map(receita, Y_MIN, Y_MAX, H - PAD_BOT, PAD_TOP),
    });
  }

  if (pts.length < 2) return;

  stroke(color(COLORS.trend));
  strokeWeight(2.5 / zoom);
  strokeCap(ROUND);
  noFill();

  beginShape();
  pts.forEach(p => vertex(p.x, p.y));
  endShape();

  // Label near the right end of the curve
  const lp = pts[Math.floor(pts.length * 0.82)];
  noStroke();
  fill(color(COLORS.trend));
  textAlign(LEFT, BOTTOM);
  textSize(10 / zoom);
  textStyle(ITALIC);
  text("Tendência", lp.x + 6 / zoom, lp.y - 5 / zoom);
  textStyle(NORMAL);
}

// ─────────────────────────────────────────────────────────────────────────────
// GRID & AXES (WORLD SPACE)
// ─────────────────────────────────────────────────────────────────────────────

function drawGrid() {
  const yTicks = [0, 1000, 2000, 3000, 4000, 5000, 6000];
  yTicks.forEach(v => {
    const y = map(v, Y_MIN, Y_MAX, H - PAD_BOT, PAD_TOP);
    stroke(color(COLORS.grid));
    strokeWeight(1 / zoom);
    line(PAD_LEFT, y, W - PAD_RIGHT, y);

    noStroke();
    fill(color(COLORS.axisLabel));
    textAlign(RIGHT, CENTER);
    textSize(10 / zoom);
    textStyle(NORMAL);
    const label = v >= 1000 ? `R$${(v / 1000).toFixed(0)}k` : `R$${v}`;
    text(label, PAD_LEFT - 7 / zoom, y);
  });

  const xTicks = [0, 2, 4, 6, 8, 10];
  xTicks.forEach(v => {
    const x = map(v, X_MIN, X_MAX, PAD_LEFT, W - PAD_RIGHT);
    stroke(color(COLORS.grid));
    strokeWeight(1 / zoom);
    line(x, PAD_TOP, x, H - PAD_BOT);

    noStroke();
    fill(color(COLORS.axisLabel));
    textAlign(CENTER, TOP);
    textSize(10 / zoom);
    text(`${v}%`, x, H - PAD_BOT + 7 / zoom);
  });
}

function drawAxes() {
  stroke(color(COLORS.axis));
  strokeWeight(1.5 / zoom);
  line(PAD_LEFT, H - PAD_BOT, W - PAD_RIGHT, H - PAD_BOT);
  line(PAD_LEFT, PAD_TOP,     PAD_LEFT,       H - PAD_BOT);

  noStroke();
  fill(color(COLORS.axisLabel));
  textStyle(BOLD);

  textAlign(CENTER, BOTTOM);
  textSize(11 / zoom);
  text("PROBABILIDADE DE INADIMPLÊNCIA (PD %)", (PAD_LEFT + W - PAD_RIGHT) / 2, H - 5 / zoom);

  push();
  translate(14 / zoom, (PAD_TOP + H - PAD_BOT) / 2);
  rotate(-HALF_PI);
  textAlign(CENTER, CENTER);
  text("RECEITA DE INTERCHANGE (R$)", 0, 0);
  pop();

  textStyle(NORMAL);
}

// ─────────────────────────────────────────────────────────────────────────────
// HUD OVERLAY (SCREEN SPACE — drawn after pop())
// ─────────────────────────────────────────────────────────────────────────────

function drawHUD() {
  const panned = panX !== 0 || panY !== 0 || zoom !== 1;

  // Zoom pill
  const zText = `${zoom.toFixed(1)}×`;
  const pW = 52, pH = 22;
  const px = W - pW - 8, py = 8;

  noStroke();
  fill(255, 255, 255, 200);
  rect(px, py, pW, pH, 7);
  fill(color(COLORS.axisLabel));
  textAlign(CENTER, CENTER);
  textSize(11);
  textStyle(NORMAL);
  text(zText, px + pW / 2, py + pH / 2);

  // Reset hint
  if (panned) {
    const hint = "Duplo clique para reiniciar";
    const hW = 188, hH = 22;
    const hx = W / 2 - hW / 2, hy = H - PAD_BOT - 36;

    fill(255, 255, 255, 195);
    rect(hx, hy, hW, hH, 6);
    fill(color(COLORS.axisLabel));
    textAlign(CENTER, CENTER);
    textSize(10);
    text(hint, W / 2, hy + hH / 2);
  }

  // Edit mode indicator
  if (selectedCluster) {
    const msg = `Editando ${selectedCluster.cluster}`;
    const mW  = textWidth(msg) + 24;
    const mH  = 22;
    const mx  = 8, my = 8;

    fill(color(COLORS[selectedCluster.status]), 220);
    rect(mx, my, mW, mH, 7);
    fill(255);
    textAlign(LEFT, CENTER);
    textSize(11);
    textStyle(BOLD);
    text(msg, mx + 12, my + mH / 2);
    textStyle(NORMAL);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DERIVED DATA RECOMPUTATION
// ─────────────────────────────────────────────────────────────────────────────

function recomputeAll() {
  frontier   = computeFrontier(clusters);
  regrCoeffs = polyRegression(
    clusters.map(c => c.pd),
    clusters.map(c => c.receita),
    2
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CLUSTER SELECTION
// ─────────────────────────────────────────────────────────────────────────────

function selectCluster(c) {
  selectedCluster = c;
  // openEditPanel is defined in index.html and accesses global `clusters`
  openEditPanel(c);
}

function deselectCluster() {
  selectedCluster = null;
  closeEditPanel();
}

// ─────────────────────────────────────────────────────────────────────────────
// p5.js LIFECYCLE
// ─────────────────────────────────────────────────────────────────────────────

function setup() {
  const cnv = createCanvas(W, H);
  cnv.parent("sketch-container");
  textFont("Inter, sans-serif");

  const volumes = DATA.map(d => d.volume);
  clusters = DATA.map(d => {
    const cb = new ClusterBubble(d);
    cb.computePosition(volumes);
    return cb;
  });

  recomputeAll();
}

function draw() {
  background(color(isDragging && dragMoved ? COLORS.bgDrag : COLORS.bg));

  // ── Chart content in world space ──────────────────────────────────────────
  push();
  translate(W / 2 + panX, H / 2 + panY);
  scale(zoom);
  translate(-W / 2, -H / 2);

  drawGrid();
  drawAxes();
  drawTrendCurve(regrCoeffs);
  drawFrontier(frontier);

  // Update hover state + draw bubbles (hovered/selected on top)
  hoveredAny = false;
  clusters.forEach(c => { c.checkHover(); c.update(); if (c.hovered) hoveredAny = true; });

  clusters
    .filter(c => !c.hovered && !c.isSelected())
    .forEach(c => c.draw());
  clusters
    .filter(c => c.hovered || c.isSelected())
    .forEach(c => c.draw());

  pop();

  // ── Screen space: tooltips + HUD ──────────────────────────────────────────
  clusters.forEach(c => c.drawTooltip());
  drawHUD();

  // Cursor
  if      (hoveredAny)             cursor(HAND);
  else if (isDragging && dragMoved) cursor('grabbing');
  else                              cursor('grab');
}

// ─────────────────────────────────────────────────────────────────────────────
// p5.js INTERACTION EVENTS
// ─────────────────────────────────────────────────────────────────────────────

function mousePressed() {
  if (!isMouseInCanvas()) return;
  isDragging  = true;
  dragMoved   = false;
  dragStartX  = mouseX;
  dragStartY  = mouseY;
  lastMX      = mouseX;
  lastMY      = mouseY;
}

function mouseDragged() {
  if (!isDragging) return;

  // Detect intent: click vs drag
  if (!dragMoved && dist(mouseX, mouseY, dragStartX, dragStartY) > DRAG_THRESH) {
    dragMoved = true;
  }

  // Only pan when not interacting with the edit panel
  if (dragMoved && !isPanelOpen()) {
    panX += mouseX - lastMX;
    panY += mouseY - lastMY;
  }

  lastMX = mouseX;
  lastMY = mouseY;
}

function mouseReleased() {
  if (!isDragging) return;
  isDragging = false;

  // Click (no drag) → select / deselect cluster
  if (!dragMoved && isMouseInCanvas()) {
    const mw      = screenToWorld(mouseX, mouseY);
    let   clicked = null;

    // Find topmost (last drawn = hovered) cluster hit
    for (let i = clusters.length - 1; i >= 0; i--) {
      if (dist(mw.x, mw.y, clusters[i].wx, clusters[i].wy) < clusters[i].wr) {
        clicked = clusters[i];
        break;
      }
    }

    if (clicked) {
      if (clicked === selectedCluster) deselectCluster();
      else                             selectCluster(clicked);
    } else {
      deselectCluster();
    }
  }

  dragMoved = false;
}

function doubleClicked() {
  if (!isMouseInCanvas()) return;
  panX = 0; panY = 0; zoom = 1;
}

function mouseWheel(event) {
  if (!isMouseInCanvas()) return;

  const factor  = event.delta > 0 ? 0.88 : 1.14;
  const wMX     = (mouseX - panX - W / 2) / zoom + W / 2;
  const wMY     = (mouseY - panY - H / 2) / zoom + H / 2;
  zoom          = constrain(zoom * factor, ZOOM_MIN, ZOOM_MAX);
  panX          = mouseX - (wMX - W / 2) * zoom - W / 2;
  panY          = mouseY - (wMY - H / 2) * zoom - H / 2;

  return false; // prevent page scroll
}
