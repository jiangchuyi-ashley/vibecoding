const state = {
  previews: [],
  selectedIndex: 0,
};

const els = {
  input: document.querySelector("#imageInput"),
  fileMeta: document.querySelector("#fileMeta"),
  gallery: document.querySelector("#previewGallery"),
  template: document.querySelector(".preview-item").cloneNode(true),
  topOpacity: document.querySelector("#topOpacity"),
  bottomOpacity: document.querySelector("#bottomOpacity"),
  darkenAmount: document.querySelector("#darkenAmount"),
  backgroundBrightness: document.querySelector("#backgroundBrightness"),
  saturationBias: document.querySelector("#saturationBias"),
  topOpacityValue: document.querySelector("#topOpacityValue"),
  bottomOpacityValue: document.querySelector("#bottomOpacityValue"),
  darkenAmountValue: document.querySelector("#darkenAmountValue"),
  backgroundBrightnessValue: document.querySelector("#backgroundBrightnessValue"),
  saturationBiasValue: document.querySelector("#saturationBiasValue"),
  topSwatch: document.querySelector("#topSwatch"),
  bottomSwatch: document.querySelector("#bottomSwatch"),
  topDarkSwatch: document.querySelector("#topDarkSwatch"),
  bottomDarkSwatch: document.querySelector("#bottomDarkSwatch"),
  topHex: document.querySelector("#topHex"),
  bottomHex: document.querySelector("#bottomHex"),
  topDarkHex: document.querySelector("#topDarkHex"),
  bottomDarkHex: document.querySelector("#bottomDarkHex"),
  canvas: document.querySelector("#sampleCanvas"),
  demoButton: document.querySelector("#demoButton"),
  downloadButton: document.querySelector("#downloadButton"),
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rgbToHex({ r, g, b }) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function rgbToHsl({ r, g, b }) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
    }
    h /= 6;
  }

  return { h, s, l };
}

function hslToRgb({ h, s, l }) {
  if (s === 0) {
    const value = Math.round(l * 255);
    return { r: value, g: value, b: value };
  }

  const hueToRgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hueToRgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hueToRgb(p, q, h) * 255),
    b: Math.round(hueToRgb(p, q, h - 1 / 3) * 255),
  };
}

function applyColorPriority(color, colorPriority) {
  const hsl = rgbToHsl(color);
  return hslToRgb({
    h: hsl.h,
    s: clamp(hsl.s * (0.8 + colorPriority * 0.45), 0, 1),
    l: clamp(hsl.l * (1 - colorPriority * 0.04), 0, 1),
  });
}

function deepen(color) {
  const darken = Number(els.darkenAmount.value) / 100;
  const hsl = rgbToHsl(color);
  return hslToRgb({
    h: hsl.h,
    s: clamp(hsl.s * 1.08 + 0.04, 0, 1),
    l: clamp(hsl.l * (1 - darken) - 0.04, 0.025, 0.45),
  });
}

function rgba(color, alpha) {
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha})`;
}

function relativeLuma({ r, g, b }) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function mixColors(base, overlay, alpha) {
  return {
    r: base.r * (1 - alpha) + overlay.r * alpha,
    g: base.g * (1 - alpha) + overlay.g * alpha,
    b: base.b * (1 - alpha) + overlay.b * alpha,
  };
}

function pickWeightedColor(imageData, width, height, yStart, yEnd, colorPriority) {
  const buckets = new Map();
  const start = Math.floor(height * yStart);
  const end = Math.floor(height * yEnd);
  const step = Math.max(1, Math.floor(Math.min(width, height) / 120));

  for (let y = start; y < end; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const r = imageData[i];
      const g = imageData[i + 1];
      const b = imageData[i + 2];
      const a = imageData[i + 3];
      if (a < 200) continue;

      const hsl = rgbToHsl({ r, g, b });
      const brightness = hsl.l;
      const chroma = hsl.s;
      if (brightness > 0.92 || brightness < 0.035) continue;
      if (brightness > 0.84 && chroma < 0.16) continue;

      const q = 18;
      const key = `${Math.round(r / q) * q},${Math.round(g / q) * q},${Math.round(b / q) * q}`;
      const stableDarkWeight = 1 - Math.abs(brightness - 0.38);
      const weight = 0.6 + chroma * colorPriority * 2 + stableDarkWeight * 0.8;
      const bucket = buckets.get(key) || { r: 0, g: 0, b: 0, weight: 0 };
      bucket.r += r * weight;
      bucket.g += g * weight;
      bucket.b += b * weight;
      bucket.weight += weight;
      buckets.set(key, bucket);
    }
  }

  const ranked = [...buckets.values()].sort((a, b) => b.weight - a.weight);
  const best = ranked[0] || { r: 16, g: 23, b: 51, weight: 1 };
  return {
    r: Math.round(best.r / best.weight),
    g: Math.round(best.g / best.weight),
    b: Math.round(best.b / best.weight),
  };
}

function createImageSample(img) {
  const canvas = els.canvas;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const maxSide = 360;
  const scale = Math.min(maxSide / img.naturalWidth, maxSide / img.naturalHeight, 1);
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  canvas.width = width;
  canvas.height = height;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const data = new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
  return { data, width, height };
}

function analyzeSample(sample) {
  const colorPriority = Number(els.saturationBias.value) / 100;
  const topColor = pickWeightedColor(sample.data, sample.width, sample.height, 0, 0.22, colorPriority);
  const bottomColor = pickWeightedColor(sample.data, sample.width, sample.height, 0.72, 1, colorPriority);
  return {
    topColor: applyColorPriority(topColor, colorPriority),
    bottomColor: applyColorPriority(bottomColor, colorPriority),
  };
}

function calculateMaskedLuma(preview) {
  const sample = preview.sample;
  const topDark = deepen(preview.topColor);
  const bottomDark = deepen(preview.bottomColor);
  const topAlpha = Number(els.topOpacity.value) / 100;
  const bottomAlpha = Number(els.bottomOpacity.value) / 100;
  const brightness = Number(els.backgroundBrightness.value) / 100;
  const topHeight = sample.height * 0.29;
  const bottomStart = sample.height * 0.58;
  let total = 0;
  let count = 0;
  const step = Math.max(1, Math.floor(Math.min(sample.width, sample.height) / 140));

  for (let y = 0; y < sample.height; y += step) {
    for (let x = 0; x < sample.width; x += step) {
      const i = (y * sample.width + x) * 4;
      let color = {
        r: sample.data[i] * brightness,
        g: sample.data[i + 1] * brightness,
        b: sample.data[i + 2] * brightness,
      };

      if (y < topHeight) {
        const progress = y / topHeight;
        const alpha = topAlpha * (1 - progress) + topAlpha * 0.52 * progress;
        color = mixColors(color, topDark, alpha);
      }

      if (y >= bottomStart) {
        const progress = (y - bottomStart) / (sample.height - bottomStart);
        const alpha = bottomAlpha * 0.58 * (1 - progress) + bottomAlpha * progress;
        color = mixColors(color, bottomDark, alpha);
      }

      total += relativeLuma(color);
      count++;
    }
  }

  return Math.round((total / Math.max(1, count)) * 100);
}

function applyPreviewStyles(preview, item) {
  const room = item.querySelector(".live-room");
  const bg = item.querySelector(".background-layer");
  const topDark = deepen(preview.topColor);
  const bottomDark = deepen(preview.bottomColor);
  const topAlpha = Number(els.topOpacity.value) / 100;
  const bottomAlpha = Number(els.bottomOpacity.value) / 100;
  const brightness = Number(els.backgroundBrightness.value) / 100;

  room.style.setProperty("--top-mask", rgba(topDark, topAlpha));
  room.style.setProperty("--top-mask-mid", rgba(topDark, topAlpha * 0.52));
  room.style.setProperty("--bottom-mask", rgba(bottomDark, bottomAlpha));
  room.style.setProperty("--bottom-mask-mid", rgba(bottomDark, bottomAlpha * 0.58));
  room.style.setProperty("--bg-brightness", brightness);
  bg.style.backgroundImage = `url("${preview.url}")`;

  const captionName = item.querySelector("#activePreviewName");
  const captionMeta = item.querySelector("#activePreviewMeta");
  const maskedLuma = calculateMaskedLuma(preview);
  captionName.textContent = preview.name;
  captionMeta.textContent = `${preview.width}×${preview.height} · 蒙层后明度 ${maskedLuma} · 顶部 ${rgbToHex(preview.topColor)} / 底部 ${rgbToHex(preview.bottomColor)}`;
}

function renderGallery() {
  els.gallery.textContent = "";
  state.previews.forEach((preview, index) => {
    const item = els.template.cloneNode(true);
    item.classList.toggle("selected", index === state.selectedIndex);
    item.addEventListener("click", () => {
      state.selectedIndex = index;
      renderGallery();
    });
    applyPreviewStyles(preview, item);
    els.gallery.appendChild(item);
  });
  updateControlsAndSwatches();
}

function updateControlsAndSwatches() {
  els.topOpacityValue.textContent = `${els.topOpacity.value}%`;
  els.bottomOpacityValue.textContent = `${els.bottomOpacity.value}%`;
  els.darkenAmountValue.textContent = `${els.darkenAmount.value}%`;
  els.backgroundBrightnessValue.textContent = `${els.backgroundBrightness.value}%`;
  els.saturationBiasValue.textContent = `${els.saturationBias.value}%`;

  const selected = state.previews[state.selectedIndex];
  if (!selected) return;
  const topDark = deepen(selected.topColor);
  const bottomDark = deepen(selected.bottomColor);
  updateSwatch(els.topSwatch, els.topHex, selected.topColor);
  updateSwatch(els.bottomSwatch, els.bottomHex, selected.bottomColor);
  updateSwatch(els.topDarkSwatch, els.topDarkHex, topDark);
  updateSwatch(els.bottomDarkSwatch, els.bottomDarkHex, bottomDark);
}

function updateSwatch(swatch, label, color) {
  const hex = rgbToHex(color);
  swatch.style.background = hex;
  label.textContent = hex;
}

function imageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function makePreview(url, name) {
  const img = await imageFromUrl(url);
  const sample = createImageSample(img);
  return {
    name,
    url,
    width: img.naturalWidth,
    height: img.naturalHeight,
    image: img,
    sample,
    ...analyzeSample(sample),
  };
}

async function handleUpload(files) {
  const list = [...files];
  if (!list.length) return;
  els.fileMeta.textContent = `正在分析 ${list.length} 张图片...`;
  const previews = [];

  for (const file of list) {
    const url = await fileToDataUrl(file);
    previews.push(await makePreview(url, file.name));
  }

  state.previews = previews;
  state.selectedIndex = 0;
  els.fileMeta.textContent = `已加载 ${previews.length} 张背景图，点击左侧预览可查看对应取色`;
  renderGallery();
}

function downloadRules() {
  const rules = {
    sampleBands: {
      top: "0%-22%",
      bottom: "72%-100%",
    },
    filters: ["alpha >= 200", "lightness between 0.035 and 0.92", "skip near-white low-chroma pixels"],
    controls: {
      topOpacity: Number(els.topOpacity.value) / 100,
      bottomOpacity: Number(els.bottomOpacity.value) / 100,
      darkenAmount: Number(els.darkenAmount.value) / 100,
      backgroundBrightness: Number(els.backgroundBrightness.value) / 100,
      colorPriority: Number(els.saturationBias.value) / 100,
    },
    previews: state.previews.map((preview) => {
      const topDark = deepen(preview.topColor);
      const bottomDark = deepen(preview.bottomColor);
      const topAlpha = Number(els.topOpacity.value) / 100;
      const bottomAlpha = Number(els.bottomOpacity.value) / 100;
      return {
        imageName: preview.name,
        size: `${preview.width}x${preview.height}`,
        colors: {
          topSource: rgbToHex(preview.topColor),
          bottomSource: rgbToHex(preview.bottomColor),
          topMask: rgbToHex(topDark),
          bottomMask: rgbToHex(bottomDark),
        },
        css: {
          backgroundBrightness: `brightness(${Number(els.backgroundBrightness.value) / 100})`,
          topMask: `linear-gradient(180deg, ${rgba(topDark, topAlpha)} 0%, ${rgba(topDark, topAlpha * 0.52)} 48%, rgba(0,0,0,0) 100%)`,
          bottomMask: `linear-gradient(0deg, ${rgba(bottomDark, bottomAlpha)} 0%, ${rgba(bottomDark, bottomAlpha * 0.58)} 52%, rgba(0,0,0,0) 100%)`,
        },
      };
    }),
  };

  const blob = new Blob([JSON.stringify(rules, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "live-background-mask-rules.json";
  link.click();
  URL.revokeObjectURL(url);
}

function demoSvg(stops, glows, name) {
  const circles = glows
    .map((glow) => `<circle cx="${glow.x}" cy="${glow.y}" r="${glow.r}" fill="${glow.color}" opacity="${glow.opacity}"/>`)
    .join("");
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${stops[0]}"/>
          <stop offset=".52" stop-color="${stops[1]}"/>
          <stop offset="1" stop-color="${stops[2]}"/>
        </linearGradient>
      </defs>
      <rect width="1080" height="1920" fill="url(#bg)"/>
      ${circles}
      <path d="M0 1180 C230 1030 374 1300 562 1112 C725 949 870 1044 1080 898 L1080 1920 L0 1920Z" fill="#080a18" opacity=".35"/>
    </svg>`;
  return {
    name,
    url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  };
}

async function useDemoBackgrounds() {
  const demos = [
    demoSvg(["#20305f", "#304678", "#4f2567"], [
      { x: 798, y: 360, r: 230, color: "#ec6f9d", opacity: 0.24 },
      { x: 238, y: 1410, r: 310, color: "#21d5ec", opacity: 0.16 },
    ], "示例 1 紫蓝背景"),
    demoSvg(["#28442f", "#5c6845", "#2f182e"], [
      { x: 820, y: 420, r: 260, color: "#f6c65b", opacity: 0.22 },
      { x: 300, y: 1320, r: 330, color: "#2fd39b", opacity: 0.16 },
    ], "示例 2 绿金背景"),
    demoSvg(["#522630", "#7b3955", "#1b223a"], [
      { x: 220, y: 420, r: 250, color: "#ff7ca8", opacity: 0.24 },
      { x: 780, y: 1320, r: 340, color: "#4aa8ff", opacity: 0.18 },
    ], "示例 3 粉蓝背景"),
  ];

  state.previews = [];
  for (const demo of demos) {
    state.previews.push(await makePreview(demo.url, demo.name));
  }
  state.selectedIndex = 0;
  els.fileMeta.textContent = `已加载 ${state.previews.length} 张示例背景`;
  renderGallery();
}

async function reanalyzeAll() {
  for (const preview of state.previews) {
    Object.assign(preview, analyzeSample(preview.sample));
  }
  renderGallery();
}

els.input.addEventListener("change", (event) => handleUpload(event.target.files));
els.saturationBias.addEventListener("input", reanalyzeAll);
els.saturationBias.addEventListener("change", reanalyzeAll);
els.darkenAmount.addEventListener("input", renderGallery);
els.topOpacity.addEventListener("input", renderGallery);
els.bottomOpacity.addEventListener("input", renderGallery);
els.backgroundBrightness.addEventListener("input", renderGallery);
els.demoButton.addEventListener("click", useDemoBackgrounds);
els.downloadButton.addEventListener("click", downloadRules);

useDemoBackgrounds();
