import React, { useMemo } from 'react';
import { mulberry32, randInt, randRange, pick, chance } from '../utils/prng';
import { BLOB_PALETTES } from '../templates/coverTemplates';
import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../utils/exportCover';
import {
  ASCII_RAMPS,
  generateProceduralAsciiGrid,
  mapCellToGlyph,
  resampleAsciiGrid,
} from '../utils/asciiArt';

const FONT_STACK =
  "'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Helvetica Neue', Arial, sans-serif";
const MONO_STACK = "'JetBrains Mono', 'SF Mono', Menlo, Monaco, Consolas, monospace";

function isLightColor(hex) {
  if (!hex || typeof hex !== 'string') return false;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.52;
}

function getSafeZones(template) {
  switch (template) {
    case 'live-studio':
      return { maxWidth: 1120, maxHeight: 330, centerX: CANVAS_WIDTH / 2 + 24 };
    case 'timeline-clipping':
      return { maxWidth: 1320, maxHeight: 248, centerX: CANVAS_WIDTH / 2 };
    case 'orbital-ellipses':
      return { maxWidth: 880, maxHeight: 360, centerX: CANVAS_WIDTH / 2 };
    case 'node-graph':
      return { maxWidth: 860, maxHeight: 240, centerX: CANVAS_WIDTH / 2 };
    case 'circuit-branches':
      return { maxWidth: 920, maxHeight: 290, centerX: CANVAS_WIDTH / 2 };
    case 'playful-blobs':
    case 'sticker-chars':
    case 'pixel-sprites':
    case 'confetti-geo':
    case 'floating-eyes':
    case 'retro-badges':
    case 'squiggle-pop':
      return { maxWidth: 880, maxHeight: 280, centerX: CANVAS_WIDTH / 2 };
    case 'horizon-bars':
    case 'waveform-minimal':
      return { maxWidth: 1180, maxHeight: 250, centerX: CANVAS_WIDTH / 2 };
    case 'isometric-wire':
      return { maxWidth: 920, maxHeight: 300, centerX: CANVAS_WIDTH / 2 };
    case 'dot-matrix':
    case 'corner-brackets':
    case 'editorial-rule':
    case 'ascii-art':
      return { maxWidth: 1180, maxHeight: 320, centerX: CANVAS_WIDTH / 2 };
    default:
      return { maxWidth: 1220, maxHeight: 320, centerX: CANVAS_WIDTH / 2 };
  }
}

function measureApproxWidth(text, fontSize, letterSpacing) {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilI1|!.,:;\'"`'.includes(ch)) units += 0.28;
    else if ('fjt r'.includes(ch)) units += 0.36;
    else if ('mwMW@%'.includes(ch)) units += 0.82;
    else if (ch >= 'A' && ch <= 'Z') units += 0.64;
    else units += 0.54;
  }
  return units * fontSize + Math.max(0, text.length - 1) * letterSpacing;
}

function wrapLineToWidth(line, maxWidth, fontSize, letterSpacing) {
  if (!line.trim()) return [];
  if (measureApproxWidth(line, fontSize, letterSpacing) <= maxWidth) {
    return [line];
  }
  const words = line.trim().split(/\s+/);
  const wrapped = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || measureApproxWidth(candidate, fontSize, letterSpacing) <= maxWidth) {
      current = candidate;
    } else {
      wrapped.push(current);
      current = word;
    }
  }
  if (current) wrapped.push(current);
  return wrapped;
}

function layoutTypography(title, config) {
  const safe = getSafeZones(config.template);
  const rawParagraphs = (title || '').split('\n');
  const hasContent = rawParagraphs.some((p) => p.trim().length > 0);
  const paragraphs = hasContent ? rawParagraphs : ['Untitled Article'];

  if (!config.autoFit) {
    return {
      lines: paragraphs.filter((p, i) => p.length > 0 || i === 0),
      fontSize: config.fontSize,
      letterSpacing: config.letterSpacing,
      safe,
    };
  }

  let fontSize = config.fontSize;
  const minFontSize = 36;
  let lines = [];

  while (fontSize >= minFontSize) {
    const scaledTracking = config.letterSpacing * (fontSize / Math.max(config.fontSize, 1));
    lines = [];
    for (const para of paragraphs) {
      const w = wrapLineToWidth(para, safe.maxWidth, fontSize, scaledTracking);
      if (w.length > 0) lines.push(...w);
    }
    if (lines.length === 0) lines = ['Untitled Article'];

    let widest = 0;
    for (const l of lines) {
      const w = measureApproxWidth(l, fontSize, scaledTracking);
      if (w > widest) widest = w;
    }
    const totalH = lines.length * fontSize * config.lineHeight;

    if (widest <= safe.maxWidth * 1.02 && totalH <= safe.maxHeight) {
      return { lines, fontSize, letterSpacing: scaledTracking, safe };
    }
    fontSize -= 4;
  }

  const finalTracking = config.letterSpacing * (minFontSize / Math.max(config.fontSize, 1));
  return { lines, fontSize: minFontSize, letterSpacing: finalTracking, safe };
}

function estimateTitleBox(lines, fontSize, lineHeight, letterSpacing, centerX) {
  const maxWidth = Math.max(
    ...lines.map((l) => measureApproxWidth(l, fontSize, letterSpacing)),
    180
  );
  const width = Math.min(CANVAS_WIDTH - 120, maxWidth + 96);
  const height = lines.length * fontSize * lineHeight + 52;
  return {
    x: centerX - width / 2,
    y: (CANVAS_HEIGHT - height) / 2,
    width,
    height,
  };
}

function renderTimelineClipping(config, rng) {
  const {
    foregroundColor: fg,
    backgroundColor: bg,
    strokeOpacity,
    strokeWidth,
    density,
    topStartTs,
    topEndTs,
    bottomStartTs,
    bottomEndTs,
    bracketSpan,
  } = config;

  const frameCount = Math.max(7, Math.round(8 + density * 4));
  const gap = 14;
  const frameW = Math.round((CANVAS_WIDTH + 120) / frameCount - gap);
  const frameH = 84;
  const startOffset = -randInt(rng, 20, Math.min(90, Math.floor(frameW * 0.6)));
  const span = Math.max(2, Math.min(4, Number(bracketSpan) || 3));

  const maxStartIdx = Math.max(1, frameCount - span - 1);
  const topBracketStart = randInt(rng, Math.floor(maxStartIdx * 0.5), maxStartIdx);
  const bottomBracketStart = randInt(rng, 1, Math.max(1, Math.floor(maxStartIdx * 0.45)));

  const rows = [
    {
      key: 'top',
      y: 46,
      bracketIdx: topBracketStart,
      startTs: topStartTs || '12:04',
      endTs: topEndTs || '12:41',
      tsY: 46 + frameH + 34,
    },
    {
      key: 'bottom',
      y: CANVAS_HEIGHT - 46 - frameH,
      bracketIdx: bottomBracketStart,
      startTs: bottomStartTs || '1:14',
      endTs: bottomEndTs || '1:52',
      tsY: CANVAS_HEIGHT - 46 - frameH - 18,
    },
  ];

  return (
    <g>
      {rows.map((row) => {
        const frames = [];
        for (let i = 0; i < frameCount + 1; i++) {
          const x = startOffset + i * (frameW + gap);
          frames.push(
            <rect
              key={`${row.key}-f-${i}`}
              x={x}
              y={row.y}
              width={frameW}
              height={frameH}
              fill="none"
              stroke={fg}
              strokeOpacity={strokeOpacity}
              strokeWidth={strokeWidth}
            />
          );
        }

        const bx = startOffset + row.bracketIdx * (frameW + gap) - 16;
        const bw = span * frameW + (span - 1) * gap + 32;
        const by = row.y - 6;
        const bh = frameH + 12;

        return (
          <g key={row.key}>
            {frames}
            <rect x={bx} y={by} width={bw} height={bh} fill="none" stroke={fg} strokeWidth={3} />
            <rect x={bx} y={by} width={14} height={bh} fill={fg} />
            <line
              x1={bx + 7}
              y1={by + bh * 0.34}
              x2={bx + 7}
              y2={by + bh * 0.66}
              stroke={bg}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <rect x={bx + bw - 14} y={by} width={14} height={bh} fill={fg} />
            <line
              x1={bx + bw - 7}
              y1={by + bh * 0.34}
              x2={bx + bw - 7}
              y2={by + bh * 0.66}
              stroke={bg}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <text
              x={bx}
              y={row.tsY}
              fill={fg}
              fillOpacity={0.55}
              fontSize={18}
              fontFamily={FONT_STACK}
              fontWeight={500}
              letterSpacing="0.01em"
            >
              {row.startTs}
            </text>
            <text
              x={bx + bw}
              y={row.tsY}
              fill={fg}
              fillOpacity={0.55}
              fontSize={18}
              fontFamily={FONT_STACK}
              fontWeight={500}
              textAnchor="end"
              letterSpacing="0.01em"
            >
              {row.endTs}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function renderOrbitalCircles(config, rng) {
  const {
    foregroundColor: fg,
    backgroundColor: bg,
    strokeOpacity,
    strokeWidth,
    density,
    showPills,
    topPillIcon,
    topPillText,
    bottomPillIcon,
    bottomPillText,
  } = config;

  const railYs = [66, CANVAS_HEIGHT / 2, CANVAS_HEIGHT - 66];
  const baseRadius = 116;
  const circleCount = Math.max(4, Math.round(5 + density * 5));
  const elements = [];

  railYs.forEach((ry, railIdx) => {
    elements.push(
      <line
        key={`rail-${railIdx}`}
        x1={0}
        y1={ry}
        x2={CANVAS_WIDTH}
        y2={ry}
        stroke={fg}
        strokeOpacity={strokeOpacity * 0.72}
        strokeWidth={strokeWidth}
      />
    );

    const step = CANVAS_WIDTH / circleCount;
    for (let i = 0; i <= circleCount; i++) {
      const jitter = randRange(rng, -step * 0.28, step * 0.28);
      const cx = i * step + jitter;
      const r = baseRadius + randRange(rng, -12, 10);

      elements.push(
        <circle
          key={`c-${railIdx}-${i}`}
          cx={cx}
          cy={ry}
          r={r}
          fill="none"
          stroke={fg}
          strokeOpacity={strokeOpacity}
          strokeWidth={strokeWidth}
        />
      );

      if (railIdx !== 1 && chance(rng, 0.7)) {
        elements.push(
          <circle
            key={`n-${railIdx}-${i}`}
            cx={cx}
            cy={ry}
            r={9}
            fill={bg}
            stroke={fg}
            strokeOpacity={Math.min(1, strokeOpacity + 0.15)}
            strokeWidth={strokeWidth}
          />
        );
      }
    }
  });

  const renderPill = (x, y, icon, text, key) => {
    const pillW = Math.max(190, (text || '').length * 14 + 92);
    const pillH = 50;
    const r = pillH / 2;
    return (
      <g key={key} transform={`translate(${x}, ${y})`}>
        <rect
          x={r}
          y={0}
          width={pillW - r}
          height={pillH}
          fill={bg}
          stroke={fg}
          strokeOpacity={0.55}
          strokeWidth={strokeWidth}
        />
        <circle cx={r} cy={r} r={r} fill={fg} />
        <text
          x={r}
          y={r + 1}
          fill={bg}
          fontSize={22}
          fontWeight={700}
          fontFamily={FONT_STACK}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {icon}
        </text>
        <text
          x={pillH + 20}
          y={r + 1}
          fill={fg}
          fontSize={23}
          fontWeight={500}
          fontFamily={FONT_STACK}
          dominantBaseline="central"
          letterSpacing="-0.01em"
        >
          {text}
        </text>
      </g>
    );
  };

  return (
    <g>
      {elements}
      {showPills && (
        <>
          {renderPill(
            CANVAS_WIDTH - 290,
            66 - 25,
            topPillIcon || '$',
            topPillText || '2984.05',
            'top-pill'
          )}
          {renderPill(
            260,
            CANVAS_HEIGHT - 66 - 25,
            bottomPillIcon || '@',
            bottomPillText || 'X Creators',
            'bottom-pill'
          )}
        </>
      )}
    </g>
  );
}

function renderNodeGraph(config, rng) {
  const {
    foregroundColor: fg,
    backgroundColor: bg,
    strokeOpacity,
    strokeWidth,
    density,
    symmetric,
  } = config;

  const trackYs = [142, CANVAS_HEIGHT - 142];
  const nodeTypes = ['big-square', 'small-square', 'circle', 'diamond'];
  const halfNodes = Math.max(3, Math.round(3 + density * 3));

  const generateTrackNodes = () => {
    const nodes = [];
    const span = CANVAS_WIDTH / 2 - 40;
    const step = span / halfNodes;
    for (let i = 0; i < halfNodes; i++) {
      const x = 40 + i * step + randRange(rng, -14, 14);
      const type = i === 1 ? 'big-square' : pick(rng, nodeTypes);
      nodes.push({ x, type });
    }
    if (symmetric) {
      const mirrored = nodes.map((n) => ({ x: CANVAS_WIDTH - n.x, type: n.type }));
      return [...nodes, { x: CANVAS_WIDTH / 2, type: 'small-square' }, ...mirrored];
    }
    const rightNodes = [];
    for (let i = 0; i < halfNodes; i++) {
      const x = CANVAS_WIDTH / 2 + 40 + i * step + randRange(rng, -14, 14);
      rightNodes.push({ x, type: pick(rng, nodeTypes) });
    }
    return [
      ...nodes,
      { x: CANVAS_WIDTH / 2, type: pick(rng, ['small-square', 'circle']) },
      ...rightNodes,
    ];
  };

  const topNodes = generateTrackNodes();
  const bottomNodes = symmetric ? topNodes : generateTrackNodes();

  const renderNode = (node, y, key) => {
    const strokeProps = { fill: bg, stroke: fg, strokeOpacity, strokeWidth };
    if (node.type === 'big-square') {
      const s = 92;
      return <rect key={key} x={node.x - s / 2} y={y - s / 2} width={s} height={s} {...strokeProps} />;
    }
    if (node.type === 'small-square') {
      const s = 36;
      return <rect key={key} x={node.x - s / 2} y={y - s / 2} width={s} height={s} {...strokeProps} />;
    }
    if (node.type === 'diamond') {
      const s = 24;
      return (
        <rect
          key={key}
          x={node.x - s / 2}
          y={y - s / 2}
          width={s}
          height={s}
          transform={`rotate(45 ${node.x} ${y})`}
          {...strokeProps}
        />
      );
    }
    return <circle key={key} cx={node.x} cy={y} r={13} {...strokeProps} />;
  };

  return (
    <g>
      {[-12, CANVAS_WIDTH / 2 - 204, CANVAS_WIDTH - 204].map((bx, i) => (
        <g key={`crop-${i}`}>
          <rect
            x={bx}
            y={-40}
            width={i === 1 ? 408 : 216}
            height={72}
            fill="none"
            stroke={fg}
            strokeOpacity={strokeOpacity}
            strokeWidth={strokeWidth}
          />
          <rect
            x={bx}
            y={CANVAS_HEIGHT - 32}
            width={i === 1 ? 408 : 216}
            height={72}
            fill="none"
            stroke={fg}
            strokeOpacity={strokeOpacity}
            strokeWidth={strokeWidth}
          />
        </g>
      ))}

      <rect
        x={-2}
        y={CANVAS_HEIGHT / 2 - 74}
        width={206}
        height={148}
        fill={bg}
        stroke={fg}
        strokeOpacity={strokeOpacity}
        strokeWidth={strokeWidth}
      />
      <line
        x1={204}
        y1={CANVAS_HEIGHT / 2}
        x2={376}
        y2={CANVAS_HEIGHT / 2}
        stroke={fg}
        strokeOpacity={strokeOpacity}
        strokeWidth={strokeWidth}
      />

      <rect
        x={CANVAS_WIDTH - 204}
        y={CANVAS_HEIGHT / 2 - 74}
        width={206}
        height={148}
        fill={bg}
        stroke={fg}
        strokeOpacity={strokeOpacity}
        strokeWidth={strokeWidth}
      />
      <line
        x1={CANVAS_WIDTH - 376}
        y1={CANVAS_HEIGHT / 2}
        x2={CANVAS_WIDTH - 204}
        y2={CANVAS_HEIGHT / 2}
        stroke={fg}
        strokeOpacity={strokeOpacity}
        strokeWidth={strokeWidth}
      />

      {trackYs.map((ty, tIdx) => (
        <g key={`track-${tIdx}`}>
          <line
            x1={0}
            y1={ty}
            x2={CANVAS_WIDTH}
            y2={ty}
            stroke={fg}
            strokeOpacity={strokeOpacity}
            strokeWidth={strokeWidth}
            strokeDasharray="7 7"
          />
          {(tIdx === 0 ? topNodes : bottomNodes).map((n, i) =>
            renderNode(n, ty, `node-${tIdx}-${i}`)
          )}
        </g>
      ))}
    </g>
  );
}

function renderOrbitalEllipses(config, rng) {
  const { foregroundColor: fg, backgroundColor: bg, strokeOpacity, strokeWidth, density } = config;
  const cy = CANVAS_HEIGHT / 2;
  const clusterCount = Math.max(3, Math.round(3 + density * 4));
  const jitterX = randRange(rng, -18, 18);

  const leftSpecs = [];
  for (let i = 0; i < clusterCount; i++) {
    const t = i / Math.max(1, clusterCount - 1);
    leftSpecs.push({
      cx: 40 + t * 230 + jitterX * (0.4 + t * 0.6),
      rx: 155 - t * 42 + randRange(rng, -8, 8),
      ry: 375 - t * 105 + randRange(rng, -10, 10),
    });
  }

  const outerNodeX = 132 + jitterX * 0.5;
  const innerNodeX = 336 + jitterX * 0.4;

  const renderSide = (mirror) => {
    const transform = mirror ? `translate(${CANVAS_WIDTH}, 0) scale(-1, 1)` : undefined;
    return (
      <g key={mirror ? 'right' : 'left'} transform={transform}>
        {leftSpecs.map((spec, idx) => (
          <ellipse
            key={`el-${idx}`}
            cx={spec.cx}
            cy={cy}
            rx={Math.max(45, spec.rx)}
            ry={Math.max(180, spec.ry)}
            fill="none"
            stroke={fg}
            strokeOpacity={strokeOpacity}
            strokeWidth={strokeWidth}
          />
        ))}
        <path
          d={`M ${outerNodeX - 112} ${cy - 6} L ${outerNodeX - 107} ${cy + 2} L ${outerNodeX - 102} ${cy - 6}`}
          fill="none"
          stroke={fg}
          strokeOpacity={strokeOpacity}
          strokeWidth={strokeWidth}
        />
        <path
          d={`M ${outerNodeX + 102} ${cy + 6} L ${outerNodeX + 107} ${cy - 2} L ${outerNodeX + 112} ${cy + 6}`}
          fill="none"
          stroke={fg}
          strokeOpacity={strokeOpacity}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={outerNodeX}
          cy={cy}
          r={20}
          fill={bg}
          stroke={fg}
          strokeOpacity={Math.min(1, strokeOpacity + 0.18)}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={innerNodeX}
          cy={cy}
          r={7}
          fill={bg}
          stroke={fg}
          strokeOpacity={Math.min(1, strokeOpacity + 0.18)}
          strokeWidth={strokeWidth}
        />
      </g>
    );
  };

  return (
    <g>
      {renderSide(false)}
      {renderSide(true)}
    </g>
  );
}

function renderCircleCrosshairs(config, rng) {
  const { foregroundColor: fg, strokeOpacity, strokeWidth, density } = config;
  const r = 118;
  const cols = Math.max(5, Math.round(5 + density * 4));
  const step = CANVAS_WIDTH / (cols + 1);
  const shift = randRange(rng, -24, 24);
  const elements = [];

  for (let i = 0; i <= cols + 1; i++) {
    const cx = i * step + shift;
    elements.push(
      <g key={`col-${i}`}>
        <circle cx={cx} cy={-16} r={r} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        <circle cx={cx} cy={CANVAS_HEIGHT + 16} r={r} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        <line x1={cx} y1={0} x2={cx} y2={195} stroke={fg} strokeOpacity={strokeOpacity * 0.8} strokeWidth={strokeWidth} />
        <line x1={cx} y1={CANVAS_HEIGHT - 195} x2={cx} y2={CANVAS_HEIGHT} stroke={fg} strokeOpacity={strokeOpacity * 0.8} strokeWidth={strokeWidth} />
      </g>
    );
  }

  const cy = CANVAS_HEIGHT / 2;
  const flankPairs = [
    { c1: 68, c2: 186, dir: 1 },
    { c1: CANVAS_WIDTH - 68, c2: CANVAS_WIDTH - 186, dir: -1 },
  ];

  flankPairs.forEach((fp, idx) => {
    elements.push(
      <g key={`flank-${idx}`}>
        <line x1={fp.c1} y1={0} x2={fp.c1} y2={CANVAS_HEIGHT} stroke={fg} strokeOpacity={strokeOpacity * 0.85} strokeWidth={strokeWidth} />
        <line x1={fp.c2 + fp.dir * 118} y1={0} x2={fp.c2 + fp.dir * 118} y2={CANVAS_HEIGHT} stroke={fg} strokeOpacity={strokeOpacity * 0.85} strokeWidth={strokeWidth} />
        <circle cx={fp.c1} cy={cy} r={r} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        <circle cx={fp.c2} cy={cy} r={r} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        <line x1={fp.c1 - fp.dir * 26} y1={cy} x2={fp.c1 + fp.dir * 92} y2={cy} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        <line x1={fp.c2 + fp.dir * 42} y1={cy} x2={fp.c2 + fp.dir * 184} y2={cy} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        <path d={`M ${fp.c1 + fp.dir * 86} ${cy - 4} L ${fp.c1 + fp.dir * 92} ${cy} L ${fp.c1 + fp.dir * 86} ${cy + 4}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        <path d={`M ${fp.c2 + fp.dir * 48} ${cy - 4} L ${fp.c2 + fp.dir * 42} ${cy} L ${fp.c2 + fp.dir * 48} ${cy + 4}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
      </g>
    );
  });

  return <g>{elements}</g>;
}

function renderCircuitBranches(config, rng) {
  const { foregroundColor: fg, backgroundColor: bg, strokeOpacity, strokeWidth, density } = config;
  const trackYs = [98, 248, 396, 542];
  const elements = [];

  const renderFanOut = (cx, cy, dir, key) => {
    const angles = [-44, -22, 0, 22, 44];
    const len = 76;
    return (
      <g key={key}>
        {angles.map((deg, idx) => {
          const rad = (deg * Math.PI) / 180;
          const x2 = cx + Math.cos(rad) * len * dir;
          const y2 = cy + Math.sin(rad) * len;
          return (
            <g key={`${key}-s-${idx}`}>
              <line x1={cx} y1={cy} x2={x2} y2={y2} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
              <rect x={x2 - 4} y={y2 - 4} width={8} height={8} fill={bg} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
            </g>
          );
        })}
      </g>
    );
  };

  trackYs.forEach((ty, tIdx) => {
    const isMiddle = tIdx === 1 || tIdx === 2;
    if (isMiddle) {
      elements.push(
        <line key={`tr-l-${tIdx}`} x1={0} y1={ty} x2={360} y2={ty} stroke={fg} strokeOpacity={strokeOpacity * 0.8} strokeWidth={strokeWidth} />,
        <line key={`tr-r-${tIdx}`} x1={CANVAS_WIDTH - 360} y1={ty} x2={CANVAS_WIDTH} y2={ty} stroke={fg} strokeOpacity={strokeOpacity * 0.8} strokeWidth={strokeWidth} />
      );
    } else {
      elements.push(
        <line key={`tr-${tIdx}`} x1={0} y1={ty} x2={CANVAS_WIDTH} y2={ty} stroke={fg} strokeOpacity={strokeOpacity * 0.8} strokeWidth={strokeWidth} />
      );
    }

    const nodeCount = Math.max(4, Math.round(5 + density * 6));
    const step = CANVAS_WIDTH / (nodeCount + 1);

    for (let i = 1; i <= nodeCount; i++) {
      const nx = i * step + randRange(rng, -35, 35);
      if (isMiddle && nx > 320 && nx < CANVAS_WIDTH - 320) continue;

      const kind = pick(rng, ['dot', 'dot', 'square', 'circle', 'big-square']);
      if (kind === 'dot') {
        elements.push(
          <rect key={`d-${tIdx}-${i}`} x={nx - 4} y={ty - 4} width={8} height={8} fill={fg} fillOpacity={Math.min(1, strokeOpacity + 0.25)} />
        );
      } else if (kind === 'circle') {
        elements.push(
          <circle key={`c-${tIdx}-${i}`} cx={nx} cy={ty} r={14} fill={bg} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        );
      } else {
        const s = kind === 'big-square' ? 40 : 28;
        elements.push(
          <rect key={`sq-${tIdx}-${i}`} x={nx - s / 2} y={ty - s / 2} width={s} height={s} fill={bg} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        );
      }
    }
  });

  const fanXLeft = randInt(rng, 250, 315);
  const fanXRight = CANVAS_WIDTH - randInt(rng, 130, 195);
  const fanXBottom = randInt(rng, 340, 440);

  elements.push(
    renderFanOut(fanXLeft, 248, -1, 'fan-left'),
    <circle key="fan-left-hub" cx={fanXLeft} cy={248} r={14} fill={bg} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />,
    renderFanOut(fanXRight, 248, 1, 'fan-right'),
    <circle key="fan-right-hub" cx={fanXRight} cy={248} r={14} fill={bg} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />,
    renderFanOut(fanXBottom, 542, -1, 'fan-bottom'),
    <rect key="fan-bottom-hub" x={fanXBottom - 14} y={542 - 14} width={28} height={28} fill={bg} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
  );

  return <g>{elements}</g>;
}

function renderWireframeCards(config, rng) {
  const { foregroundColor: fg, backgroundColor: bg, strokeOpacity, strokeWidth, density } = config;
  const cols = Math.max(3, Math.round(2.6 + density * 1.4));
  const gapX = 112;
  const cardW = Math.round((CANVAS_WIDTH + 180 - (cols - 1) * gapX) / cols);
  const cardH = 330;
  const offsetX = randInt(rng, -135, -75);
  const shadowShift = 15;
  const rowYs = [-292, 160, 614];

  const cards = [];
  rowYs.forEach((ry, rIdx) => {
    for (let c = 0; c < cols; c++) {
      const cx = offsetX + c * (cardW + gapX);
      cards.push(
        <g key={`card-${rIdx}-${c}`}>
          <rect x={cx + shadowShift} y={ry + shadowShift} width={cardW} height={cardH} fill="none" stroke={fg} strokeOpacity={strokeOpacity * 0.72} strokeWidth={strokeWidth} strokeDasharray="6 6" />
          <rect x={cx} y={ry} width={cardW} height={cardH} fill={bg} fillOpacity={0.25} stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
          <line x1={cx} y1={ry + 84} x2={cx + cardW} y2={ry + 84} stroke={fg} strokeOpacity={strokeOpacity * 0.85} strokeWidth={strokeWidth} />
        </g>
      );
    }
  });

  return <g>{cards}</g>;
}

function renderLiveStudio(config) {
  const {
    foregroundColor: fg,
    backgroundColor: bg,
    strokeOpacity,
    strokeWidth,
    accentColor,
    liveLabel,
    viewerCount,
    timerText,
  } = config;

  const sidebarX = 48;
  const navYStart = 58;
  const navStep = 53;

  return (
    <g>
      <path d={`M ${sidebarX - 10} ${navYStart - 10} L ${sidebarX + 10} ${navYStart + 10} M ${sidebarX + 10} ${navYStart - 10} L ${sidebarX - 10} ${navYStart + 10}`} stroke={fg} strokeWidth={2.4} strokeLinecap="round" />
      <path d={`M ${sidebarX - 9} ${navYStart + navStep + 2} L ${sidebarX} ${navYStart + navStep - 7} L ${sidebarX + 9} ${navYStart + navStep + 2} V ${navYStart + navStep + 10} H ${sidebarX - 9} Z`} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} strokeLinejoin="round" />
      <g transform={`translate(${sidebarX}, ${navYStart + navStep * 2})`}>
        <circle cx={-1} cy={-1} r={7} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} />
        <line x1={4} y1={4} x2={9} y2={9} stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} strokeLinecap="round" />
      </g>
      <path d={`M ${sidebarX - 7} ${navYStart + navStep * 3 + 6} H ${sidebarX + 7} M ${sidebarX - 6} ${navYStart + navStep * 3 + 6} C ${sidebarX - 6} ${navYStart + navStep * 3 - 8}, ${sidebarX + 6} ${navYStart + navStep * 3 - 8}, ${sidebarX + 6} ${navYStart + navStep * 3 + 6}`} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} strokeLinecap="round" />
      <circle cx={sidebarX} cy={navYStart + navStep * 4} r={8} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} />
      <g transform={`translate(${sidebarX}, ${navYStart + navStep * 5})`}>
        <circle cx={0} cy={0} r={7} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} />
        <line x1={-6} y1={6} x2={7} y2={-7} stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} />
      </g>
      <rect x={sidebarX - 7} y={navYStart + navStep * 6 - 8} width={14} height={16} rx={2} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} />
      <g transform={`translate(${sidebarX}, ${navYStart + navStep * 7})`}>
        <circle cx={0} cy={-4} r={4} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} />
        <path d="M -7 8 C -7 2, 7 2, 7 8" fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} strokeLinecap="round" />
      </g>
      <g transform={`translate(${sidebarX}, ${navYStart + navStep * 8 + 4})`}>
        <circle cx={0} cy={0} r={24} fill={fg} />
        <path d="M -6 5 L 7 -7 L 3 7 L 0 2 Z" fill={bg} />
      </g>
      <rect x={sidebarX - 7} y={navYStart + navStep * 9 + 2} width={14} height={14} rx={2} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} />
      <g transform={`translate(${sidebarX}, ${navYStart + navStep * 10 + 4})`}>
        <circle cx={0} cy={0} r={8} fill="none" stroke={fg} strokeOpacity={0.75} strokeWidth={1.7} />
        <circle cx={-3} cy={0} r={1} fill={fg} />
        <circle cx={0} cy={0} r={1} fill={fg} />
        <circle cx={3} cy={0} r={1} fill={fg} />
      </g>

      <rect x={100} y={44} width={CANVAS_WIDTH - 140} height={CANVAS_HEIGHT - 88} rx={12} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />

      <g transform={`translate(136, ${CANVAS_HEIGHT - 102})`}>
        <rect x={0} y={0} width={58} height={32} rx={6} fill={accentColor || '#EF233C'} />
        <text x={29} y={17} fill="#FFFFFF" fontSize={16} fontWeight={600} fontFamily={FONT_STACK} textAnchor="middle" dominantBaseline="central">
          {liveLabel || 'Live'}
        </text>
        <g transform="translate(86, 16)">
          <circle cx={0} cy={-4} r={3.5} fill={fg} />
          <path d="M -6 7 C -6 2, 6 2, 6 7 Z" fill={fg} />
        </g>
        <text x={100} y={17} fill={fg} fontSize={17} fontWeight={600} fontFamily={FONT_STACK} dominantBaseline="central">
          {viewerCount || '107.2K'}
        </text>
      </g>

      <g transform={`translate(${CANVAS_WIDTH - 208}, ${CANVAS_HEIGHT - 86})`}>
        <text x={0} y={1} fill={fg} fontSize={16} fontWeight={500} fontFamily={MONO_STACK} dominantBaseline="central">
          {timerText || '00:32:13'}
        </text>
        <path d="M 102 -4 H 107 L 113 -9 V 9 L 107 4 H 102 Z" fill="none" stroke={fg} strokeWidth={1.6} strokeLinejoin="round" />
        <path d="M 117 -4 C 120 -1, 120 1, 117 4" fill="none" stroke={fg} strokeWidth={1.6} strokeLinecap="round" />
        <path d="M 138 6 L 144 0 M 144 0 H 139 M 144 0 V 5 M 154 -6 L 148 0 M 148 0 H 153 M 148 0 V -5" fill="none" stroke={fg} strokeWidth={1.6} strokeLinecap="round" />
      </g>
    </g>
  );
}

function renderPlayfulBlobs(config, rng) {
  const { blobPalette, blobCount, backgroundColor: bg } = config;
  const lightBg = isLightColor(bg);
  const colors =
    blobPalette === 'monochrome' && lightBg
      ? BLOB_PALETTES.monochromeLight
      : BLOB_PALETTES[blobPalette] || BLOB_PALETTES.vibrant;
  const count = Math.max(3, Math.min(7, Number(blobCount) || 5));

  const slots = [
    { x: 315, y: 140, scale: 0.92, shape: 'clover', rot: -10 },
    { x: 1290, y: 138, scale: 1.0, shape: 'circle', rot: -18 },
    { x: 195, y: 465, scale: 1.15, shape: 'heart', rot: -16 },
    { x: 810, y: 552, scale: 0.72, shape: 'triangle', rot: 22 },
    { x: 1445, y: 450, scale: 1.18, shape: 'teardrop', rot: 14 },
    { x: 790, y: 92, scale: 0.68, shape: 'circle', rot: 12 },
    { x: 1120, y: 555, scale: 0.7, shape: 'clover', rot: 18 },
  ];

  const renderShape = (shape, fill) => {
    if (shape === 'clover') {
      return (
        <path
          d="M -36 -56 C -14 -72, 16 -64, 24 -44 C 54 -56, 78 -28, 66 2 C 80 28, 56 64, 22 58 C 2 76, -34 72, -46 46 C -76 44, -84 4, -62 -18 C -72 -44, -54 -66, -36 -56 Z"
          fill={fill}
        />
      );
    }
    if (shape === 'heart') {
      return (
        <path
          d="M -10 -78 C 44 -96, 108 -54, 102 8 C 96 64, 58 104, 10 100 C -44 96, -112 50, -112 -8 C -112 -64, -56 -96, -10 -78 Z"
          fill={fill}
        />
      );
    }
    if (shape === 'triangle') {
      return (
        <path
          d="M -52 -66 C -26 -86, 62 -32, 74 -4 C 86 24, 26 84, -8 82 C -42 80, -78 18, -76 -20 C -74 -52, -66 -56, -52 -66 Z"
          fill={fill}
        />
      );
    }
    if (shape === 'teardrop') {
      return (
        <path
          d="M 48 -98 C 98 -104, 118 -34, 114 20 C 110 86, 56 126, -8 122 C -74 118, -118 68, -112 4 C -106 -52, -16 -92, 48 -98 Z"
          fill={fill}
        />
      );
    }
    return <circle cx={0} cy={0} r={86} fill={fill} />;
  };

  return (
    <g>
      {slots.slice(0, count).map((slot, idx) => {
        const dx = randRange(rng, -28, 28);
        const dy = randRange(rng, -18, 18);
        const rot = slot.rot + randRange(rng, -18, 18);
        const sc = slot.scale * randRange(rng, 0.9, 1.08);
        const fill = colors[idx % colors.length];
        const eyeOffsetX = randRange(rng, -16, 16);
        const eyeOffsetY = randRange(rng, -10, 14);

        return (
          <g
            key={`blob-${idx}`}
            transform={`translate(${slot.x + dx}, ${slot.y + dy}) rotate(${rot}) scale(${sc})`}
          >
            {renderShape(slot.shape, fill)}
            <g transform={`translate(${eyeOffsetX}, ${eyeOffsetY})`}>
              <rect x={-26} y={-20} width={16} height={42} rx={8} fill={bg} />
              <rect x={8} y={-20} width={16} height={42} rx={8} fill={bg} />
            </g>
          </g>
        );
      })}
    </g>
  );
}

function getActivePalette(config) {
  const lightBg = isLightColor(config.backgroundColor);
  if (config.blobPalette === 'monochrome' && lightBg) {
    return BLOB_PALETTES.monochromeLight;
  }
  return BLOB_PALETTES[config.blobPalette] || BLOB_PALETTES.vibrant;
}

function renderDotMatrix(config, rng) {
  const { foregroundColor: fg, strokeOpacity, strokeWidth, density } = config;
  const spacing = Math.round(74 - density * 30); // 44..74px square cells
  const offsetX = Math.round(randRange(rng, 0, spacing));
  const offsetY = Math.round(randRange(rng, 0, spacing));
  const gridOpacity = Math.min(0.45, strokeOpacity * 0.34);
  const dotOpacity = Math.min(0.65, strokeOpacity * 0.55);

  const lines = [];
  const dots = [];

  for (let x = offsetX; x <= CANVAS_WIDTH; x += spacing) {
    lines.push(
      <line
        key={`gv-${x}`}
        x1={x}
        y1={0}
        x2={x}
        y2={CANVAS_HEIGHT}
        stroke={fg}
        strokeOpacity={gridOpacity}
        strokeWidth={Math.min(1.25, strokeWidth * 0.8)}
      />
    );
  }

  for (let y = offsetY; y <= CANVAS_HEIGHT; y += spacing) {
    lines.push(
      <line
        key={`gh-${y}`}
        x1={0}
        y1={y}
        x2={CANVAS_WIDTH}
        y2={y}
        stroke={fg}
        strokeOpacity={gridOpacity}
        strokeWidth={Math.min(1.25, strokeWidth * 0.8)}
      />
    );
    for (let x = offsetX; x <= CANVAS_WIDTH; x += spacing) {
      dots.push(
        <circle
          key={`gd-${x}-${y}`}
          cx={x}
          cy={y}
          r={1.35}
          fill={fg}
          fillOpacity={dotOpacity}
        />
      );
    }
  }

  return (
    <g>
      {lines}
      {dots}
    </g>
  );
}

function renderHorizonBars(config, rng) {
  const { foregroundColor: fg, strokeOpacity, strokeWidth, density } = config;
  const count = Math.round(36 + density * 64);
  const marginX = 56;
  const usableW = CANVAS_WIDTH - marginX * 2;
  const step = usableW / (count - 1);

  // Two seeded Gaussian wave peaks for organic minimal rhythm
  const p1 = randRange(rng, 0.14, 0.42);
  const p2 = randRange(rng, 0.58, 0.86);
  const p3 = randRange(rng, 0.22, 0.78);
  const spread = 0.085;

  const ticks = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const x = marginX + i * step;

    const waveTop =
      Math.exp(-Math.pow((t - p1) / spread, 2)) +
      0.85 * Math.exp(-Math.pow((t - p2) / spread, 2));
    const waveBot =
      0.9 * Math.exp(-Math.pow((t - p3) / (spread * 1.1), 2)) +
      0.65 * Math.exp(-Math.pow((t - (1 - p1)) / spread, 2));

    const topLen = 18 + waveTop * 96 + (i % 5 === 0 ? 12 : 0);
    const botLen = 18 + waveBot * 96 + (i % 5 === 0 ? 12 : 0);
    const topOp = Math.min(1, strokeOpacity * (0.45 + waveTop * 0.75));
    const botOp = Math.min(1, strokeOpacity * (0.45 + waveBot * 0.75));

    ticks.push(
      <line
        key={`ht-${i}`}
        x1={x}
        y1={32}
        x2={x}
        y2={32 + topLen}
        stroke={fg}
        strokeOpacity={topOp}
        strokeWidth={waveTop > 0.55 ? strokeWidth * 1.35 : strokeWidth}
      />,
      <line
        key={`hb-${i}`}
        x1={x}
        y1={CANVAS_HEIGHT - 32}
        x2={x}
        y2={CANVAS_HEIGHT - 32 - botLen}
        stroke={fg}
        strokeOpacity={botOp}
        strokeWidth={waveBot > 0.55 ? strokeWidth * 1.35 : strokeWidth}
      />
    );
  }

  return (
    <g>
      <line x1={marginX} y1={32} x2={CANVAS_WIDTH - marginX} y2={32} stroke={fg} strokeOpacity={strokeOpacity * 0.35} strokeWidth={1} />
      <line x1={marginX} y1={CANVAS_HEIGHT - 32} x2={CANVAS_WIDTH - marginX} y2={CANVAS_HEIGHT - 32} stroke={fg} strokeOpacity={strokeOpacity * 0.35} strokeWidth={1} />
      {ticks}
    </g>
  );
}

function renderCornerBrackets(config, rng) {
  const { foregroundColor: fg, strokeOpacity, strokeWidth, seed } = config;
  const outerPad = 48;
  const innerPad = 76;
  const arm = randInt(rng, 52, 92);
  const innerArm = Math.round(arm * 0.42);
  const edition = `ED.${String((seed % 99) + 1).padStart(2, '0')}`;
  const showSideRule = chance(rng, 0.5);

  return (
    <g>
      {/* Outer architectural L-brackets */}
      <path d={`M ${outerPad} ${outerPad + arm} V ${outerPad} H ${outerPad + arm}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth * 1.2} />
      <path d={`M ${CANVAS_WIDTH - outerPad - arm} ${outerPad} H ${CANVAS_WIDTH - outerPad} V ${outerPad + arm}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth * 1.2} />
      <path d={`M ${outerPad} ${CANVAS_HEIGHT - outerPad - arm} V ${CANVAS_HEIGHT - outerPad} H ${outerPad + arm}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth * 1.2} />
      <path d={`M ${CANVAS_WIDTH - outerPad - arm} ${CANVAS_HEIGHT - outerPad} H ${CANVAS_WIDTH - outerPad} V ${CANVAS_HEIGHT - outerPad - arm}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth * 1.2} />

      {/* Subtle inner echo brackets */}
      <path d={`M ${innerPad} ${innerPad + innerArm} V ${innerPad} H ${innerPad + innerArm}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity * 0.42} strokeWidth={strokeWidth} />
      <path d={`M ${CANVAS_WIDTH - innerPad - innerArm} ${innerPad} H ${CANVAS_WIDTH - innerPad} V ${innerPad + innerArm}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity * 0.42} strokeWidth={strokeWidth} />
      <path d={`M ${innerPad} ${CANVAS_HEIGHT - innerPad - innerArm} V ${CANVAS_HEIGHT - innerPad} H ${innerPad + innerArm}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity * 0.42} strokeWidth={strokeWidth} />
      <path d={`M ${CANVAS_WIDTH - innerPad - innerArm} ${CANVAS_HEIGHT - innerPad} H ${CANVAS_WIDTH - innerPad} V ${CANVAS_HEIGHT - innerPad - innerArm}`} fill="none" stroke={fg} strokeOpacity={strokeOpacity * 0.42} strokeWidth={strokeWidth} />

      {/* Center edge alignment ticks */}
      <line x1={CANVAS_WIDTH / 2} y1={outerPad} x2={CANVAS_WIDTH / 2} y2={outerPad + 16} stroke={fg} strokeOpacity={strokeOpacity * 0.7} strokeWidth={strokeWidth} />
      <line x1={CANVAS_WIDTH / 2} y1={CANVAS_HEIGHT - outerPad} x2={CANVAS_WIDTH / 2} y2={CANVAS_HEIGHT - outerPad - 16} stroke={fg} strokeOpacity={strokeOpacity * 0.7} strokeWidth={strokeWidth} />
      <line x1={outerPad} y1={CANVAS_HEIGHT / 2} x2={outerPad + (showSideRule ? 48 : 16)} y2={CANVAS_HEIGHT / 2} stroke={fg} strokeOpacity={strokeOpacity * 0.7} strokeWidth={strokeWidth} />
      <line x1={CANVAS_WIDTH - outerPad} y1={CANVAS_HEIGHT / 2} x2={CANVAS_WIDTH - outerPad - (showSideRule ? 48 : 16)} y2={CANVAS_HEIGHT / 2} stroke={fg} strokeOpacity={strokeOpacity * 0.7} strokeWidth={strokeWidth} />

      {/* Minimal edition metadata */}
      <text x={innerPad} y={CANVAS_HEIGHT - outerPad - 8} fill={fg} fillOpacity={strokeOpacity * 0.65} fontSize={13} fontFamily={MONO_STACK} letterSpacing="0.08em">
        5:2 / {edition}
      </text>
      <circle cx={CANVAS_WIDTH - innerPad} cy={CANVAS_HEIGHT - outerPad - 12} r={4} fill={fg} fillOpacity={strokeOpacity * 0.75} />
    </g>
  );
}

function renderStickerChars(config, rng) {
  const { blobCount, backgroundColor: bg } = config;
  const colors = getActivePalette(config);
  const count = Math.max(3, Math.min(7, Number(blobCount) || 5));

  const slots = [
    { x: 250, y: 148, scale: 0.96, kind: 'starburst', rot: -12 },
    { x: 1360, y: 152, scale: 1.0, kind: 'pill', rot: 16 },
    { x: 185, y: 478, scale: 1.05, kind: 'flower', rot: -8 },
    { x: 815, y: 556, scale: 0.76, kind: 'crescent', rot: 12 },
    { x: 1410, y: 465, scale: 1.04, kind: 'squircle', rot: -14 },
    { x: 815, y: 92, scale: 0.72, kind: 'pill', rot: -6 },
    { x: 1125, y: 548, scale: 0.74, kind: 'starburst', rot: 22 },
  ];

  const renderChar = (kind, fill) => {
    if (kind === 'starburst') {
      const pts = [];
      const spikes = 8;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? 84 : 56;
        const a = (i * Math.PI) / spikes;
        pts.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`);
      }
      return (
        <g>
          <polygon points={pts.join(' ')} fill={fill} stroke={fill} strokeWidth={18} strokeLinejoin="round" />
          <circle cx={-18} cy={-4} r={8.5} fill={bg} />
          <path d="M 10 -4 Q 18 -13 26 -4" fill="none" stroke={bg} strokeWidth={6} strokeLinecap="round" />
        </g>
      );
    }
    if (kind === 'pill') {
      return (
        <g>
          <rect x={-86} y={-52} width={172} height={104} rx={52} fill={fill} />
          <rect x={-26} y={-18} width={14} height={32} rx={7} fill={bg} />
          <rect x={12} y={-18} width={14} height={32} rx={7} fill={bg} />
        </g>
      );
    }
    if (kind === 'flower') {
      const petals = [0, 60, 120, 180, 240, 300];
      return (
        <g>
          {petals.map((deg) => (
            <circle
              key={deg}
              cx={Math.cos((deg * Math.PI) / 180) * 44}
              cy={Math.sin((deg * Math.PI) / 180) * 44}
              r={38}
              fill={fill}
            />
          ))}
          <circle cx={0} cy={0} r={42} fill={fill} />
          <rect x={-20} y={-14} width={12} height={28} rx={6} fill={bg} />
          <rect x={8} y={-14} width={12} height={28} rx={6} fill={bg} />
        </g>
      );
    }
    if (kind === 'crescent') {
      return (
        <g>
          <path d="M -76 28 A 76 76 0 0 1 76 28 Z" fill={fill} />
          <circle cx={-20} cy={-10} r={8} fill={bg} />
          <circle cx={20} cy={-10} r={8} fill={bg} />
        </g>
      );
    }
    return (
      <g>
        <rect x={-72} y={-72} width={144} height={144} rx={40} fill={fill} />
        <rect x={-24} y={-20} width={15} height={38} rx={7.5} fill={bg} />
        <rect x={9} y={-20} width={15} height={38} rx={7.5} fill={bg} />
      </g>
    );
  };

  return (
    <g>
      {slots.slice(0, count).map((slot, idx) => {
        const dx = randRange(rng, -26, 26);
        const dy = randRange(rng, -16, 16);
        const rot = slot.rot + randRange(rng, -16, 16);
        const sc = slot.scale * randRange(rng, 0.9, 1.08);
        const fill = colors[idx % colors.length];

        return (
          <g
            key={`st-${idx}`}
            transform={`translate(${slot.x + dx}, ${slot.y + dy}) rotate(${rot}) scale(${sc})`}
          >
            {renderChar(slot.kind, fill)}
          </g>
        );
      })}
    </g>
  );
}

function renderPixelSprites(config, rng) {
  const { blobCount, backgroundColor: bg } = config;
  const colors = getActivePalette(config);
  const count = Math.max(3, Math.min(7, Number(blobCount) || 6));

  const slots = [
    { x: 220, y: 145, px: 18 },
    { x: 1380, y: 148, px: 18 },
    { x: 175, y: 470, px: 20 },
    { x: 1425, y: 465, px: 20 },
    { x: 815, y: 92, px: 14 },
    { x: 815, y: 558, px: 14 },
    { x: 470, y: 550, px: 14 },
  ];

  // Procedurally build symmetrical 7x5 arcade critters
  const renderCritter = (slot, idx) => {
    const fill = colors[idx % colors.length];
    const px = slot.px;
    const cols = 7;
    const rows = 5;
    const rects = [];
    const halfCols = 4;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < halfCols; c++) {
        // Core body is denser, outer corners sparser for authentic invader silhouette
        const prob = r === 1 || r === 2 ? 0.82 : r === 0 ? 0.45 : 0.62;
        const filled = (r === 2 && c >= 1) || chance(rng, prob);
        if (!filled) continue;

        const positions = c === 3 ? [3] : [c, cols - 1 - c];
        positions.forEach((col) => {
          const isEye = r === 1 && (col === 2 || col === 4);
          rects.push(
            <rect
              key={`p-${idx}-${r}-${col}`}
              x={(col - cols / 2) * px}
              y={(r - rows / 2) * px}
              width={px - 1}
              height={px - 1}
              rx={2}
              fill={isEye ? bg : fill}
            />
          );
        });
      }
    }

    const dx = randRange(rng, -24, 24);
    const dy = randRange(rng, -14, 14);
    const rot = randRange(rng, -10, 10);

    return (
      <g key={`cr-${idx}`} transform={`translate(${slot.x + dx}, ${slot.y + dy}) rotate(${rot})`}>
        {rects}
      </g>
    );
  };

  return <g>{slots.slice(0, count).map((slot, idx) => renderCritter(slot, idx))}</g>;
}

function renderConfettiGeo(config, rng) {
  const { blobCount, density } = config;
  const colors = getActivePalette(config);
  const count = Math.max(6, Math.round(blobCount * 2.2 + density * 6));

  // Safe perimeter regions (left flank, right flank, top strip, bottom strip)
  const regions = [
    () => ({ x: randRange(rng, 60, 310), y: randRange(rng, 70, CANVAS_HEIGHT - 70) }),
    () => ({ x: randRange(rng, CANVAS_WIDTH - 310, CANVAS_WIDTH - 60), y: randRange(rng, 70, CANVAS_HEIGHT - 70) }),
    () => ({ x: randRange(rng, 260, CANVAS_WIDTH - 260), y: randRange(rng, 44, 118) }),
    () => ({ x: randRange(rng, 260, CANVAS_WIDTH - 260), y: randRange(rng, CANVAS_HEIGHT - 118, CANVAS_HEIGHT - 44) }),
  ];

  const shapes = [];
  for (let i = 0; i < count; i++) {
    const pos = regions[i % regions.length]();
    const fill = colors[i % colors.length];
    const rot = randRange(rng, 0, 360);
    const kind = pick(rng, ['semicircle', 'ring', 'pill', 'quarter', 'dot', 'star']);
    const sc = randRange(rng, 0.72, 1.15);

    let el = null;
    if (kind === 'semicircle') {
      el = <path d="M -38 0 A 38 38 0 0 1 38 0 Z" fill={fill} />;
    } else if (kind === 'ring') {
      el = <circle cx={0} cy={0} r={28} fill="none" stroke={fill} strokeWidth={13} />;
    } else if (kind === 'pill') {
      el = <rect x={-42} y={-15} width={84} height={30} rx={15} fill={fill} />;
    } else if (kind === 'quarter') {
      el = <path d="M 0 0 L 46 0 A 46 46 0 0 1 0 46 Z" fill={fill} />;
    } else if (kind === 'star') {
      el = (
        <path
          d="M 0 -28 Q 4 -4 28 0 Q 4 4 0 28 Q -4 4 -28 0 Q -4 -4 0 -28 Z"
          fill={fill}
        />
      );
    } else {
      el = <circle cx={0} cy={0} r={16} fill={fill} />;
    }

    shapes.push(
      <g key={`cg-${i}`} transform={`translate(${pos.x}, ${pos.y}) rotate(${rot}) scale(${sc})`}>
        {el}
      </g>
    );
  }

  return <g>{shapes}</g>;
}

function renderEditorialRule(config, rng) {
  const { foregroundColor: fg, strokeOpacity, strokeWidth, density } = config;
  const cols = Math.max(4, Math.round(4 + density * 4));
  const marginX = 64;
  const topY = 72;
  const botY = CANVAS_HEIGHT - 72;
  const usableW = CANVAS_WIDTH - marginX * 2;
  const colW = usableW / cols;
  const activeCol = randInt(rng, 0, cols - 1);

  const lines = [];
  for (let i = 0; i <= cols; i++) {
    const x = marginX + i * colW;
    const isOuter = i === 0 || i === cols;
    lines.push(
      <g key={`sw-col-${i}`}>
        <line
          x1={x}
          y1={topY}
          x2={x}
          y2={isOuter ? botY : topY + 64}
          stroke={fg}
          strokeOpacity={strokeOpacity * (isOuter ? 0.65 : 0.45)}
          strokeWidth={strokeWidth}
        />
        {!isOuter && (
          <line
            x1={x}
            y1={botY - 64}
            x2={x}
            y2={botY}
            stroke={fg}
            strokeOpacity={strokeOpacity * 0.45}
            strokeWidth={strokeWidth}
          />
        )}
        {i < cols && (
          <text
            x={x + 12}
            y={topY - 16}
            fill={fg}
            fillOpacity={i === activeCol ? Math.min(1, strokeOpacity + 0.35) : strokeOpacity * 0.55}
            fontSize={12}
            fontFamily={MONO_STACK}
          >
            {String(i + 1).padStart(2, '0')}
          </text>
        )}
      </g>
    );
  }

  return (
    <g>
      <line x1={marginX} y1={topY} x2={CANVAS_WIDTH - marginX} y2={topY} stroke={fg} strokeOpacity={strokeOpacity * 0.75} strokeWidth={strokeWidth} />
      <line x1={marginX} y1={botY} x2={CANVAS_WIDTH - marginX} y2={botY} stroke={fg} strokeOpacity={strokeOpacity * 0.75} strokeWidth={strokeWidth} />
      {lines}
      {/* Active column accent bar */}
      <rect
        x={marginX + activeCol * colW}
        y={topY - 2}
        width={colW}
        height={4}
        fill={fg}
        fillOpacity={Math.min(1, strokeOpacity + 0.3)}
      />
      <rect
        x={marginX + ((activeCol + 2) % cols) * colW}
        y={botY - 2}
        width={colW}
        height={4}
        fill={fg}
        fillOpacity={Math.min(1, strokeOpacity + 0.3)}
      />
    </g>
  );
}

function renderWaveformMinimal(config, rng) {
  const { foregroundColor: fg, backgroundColor: bg, strokeOpacity, strokeWidth, density } = config;
  const waveCount = Math.max(3, Math.round(3 + density * 4));
  const samples = 96;
  const stepX = CANVAS_WIDTH / samples;
  const bands = [
    { key: 'top', baseY: 112 },
    { key: 'bot', baseY: CANVAS_HEIGHT - 112 },
  ];

  const elements = [];
  bands.forEach((band, bIdx) => {
    const phaseBase = randRange(rng, 0, Math.PI * 2);
    const freqBase = randRange(rng, 0.0045, 0.0085);

    for (let w = 0; w < waveCount; w++) {
      const freq = freqBase * (1 + w * 0.14);
      const amp = 24 + w * 9 + randRange(rng, -4, 4);
      const phase = phaseBase + w * 0.65;
      const pts = [];

      for (let s = 0; s <= samples; s++) {
        const x = s * stepX;
        const env = Math.sin((s / samples) * Math.PI);
        const y = band.baseY + Math.sin(x * freq + phase) * amp * (0.45 + 0.55 * env);
        pts.push(`${s === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
      }

      elements.push(
        <path
          key={`wf-${bIdx}-${w}`}
          d={pts.join(' ')}
          fill="none"
          stroke={fg}
          strokeOpacity={strokeOpacity * (0.38 + (w / waveCount) * 0.58)}
          strokeWidth={strokeWidth}
        />
      );
    }

    // Subtle phase nodes on the horizon
    for (let n = 0; n < 3; n++) {
      const nx = randRange(rng, 160, CANVAS_WIDTH - 160);
      elements.push(
        <circle
          key={`wn-${bIdx}-${n}`}
          cx={nx}
          cy={band.baseY}
          r={6}
          fill={bg}
          stroke={fg}
          strokeOpacity={Math.min(1, strokeOpacity + 0.25)}
          strokeWidth={strokeWidth}
        />
      );
    }
  });

  return <g>{elements}</g>;
}

function renderIsometricWire(config, rng) {
  const { foregroundColor: fg, strokeOpacity, strokeWidth, density } = config;
  const countPerSide = Math.max(2, Math.round(2 + density * 3));

  const drawCube = (cx, cy, size, key, op) => {
    const dx = size * 0.866;
    const dy = size * 0.5;
    // Top diamond
    const top = `M ${cx} ${cy - size} L ${cx + dx} ${cy - dy} L ${cx} ${cy} L ${cx - dx} ${cy - dy} Z`;
    // Outer hexagon silhouette
    const leftEdge = `M ${cx - dx} ${cy - dy} V ${cy + dy} L ${cx} ${cy + size} V ${cy}`;
    const rightEdge = `M ${cx + dx} ${cy - dy} V ${cy + dy} L ${cx} ${cy + size}`;
    // Hidden dashed back edges
    const back = `M ${cx} ${cy - size} V ${cy} M ${cx - dx} ${cy + dy} L ${cx} ${cy} L ${cx + dx} ${cy + dy}`;

    return (
      <g key={key}>
        <path d={back} fill="none" stroke={fg} strokeOpacity={op * 0.35} strokeWidth={strokeWidth} strokeDasharray="4 5" />
        <path d={top} fill="none" stroke={fg} strokeOpacity={op} strokeWidth={strokeWidth} />
        <path d={leftEdge} fill="none" stroke={fg} strokeOpacity={op} strokeWidth={strokeWidth} />
        <path d={rightEdge} fill="none" stroke={fg} strokeOpacity={op} strokeWidth={strokeWidth} />
        <circle cx={cx} cy={cy} r={3} fill={fg} fillOpacity={op} />
      </g>
    );
  };

  const cubes = [];
  for (let i = 0; i < countPerSide; i++) {
    const size = randRange(rng, 54, 108);
    const lx = randRange(rng, 70, 290);
    const ly = randRange(rng, 95, CANVAS_HEIGHT - 95);
    const op = strokeOpacity * randRange(rng, 0.55, 1.0);
    cubes.push(drawCube(lx, ly, size, `iso-l-${i}`, op));
    cubes.push(drawCube(CANVAS_WIDTH - lx, CANVAS_HEIGHT - ly, size, `iso-r-${i}`, op));
  }

  return <g>{cubes}</g>;
}

function renderFloatingEyes(config, rng) {
  const { blobCount } = config;
  const colors = getActivePalette(config);
  const count = Math.max(3, Math.min(7, Number(blobCount) || 5));

  const slots = [
    { x: 245, y: 148, w: 170, h: 120, rx: 60 },
    { x: 1375, y: 152, w: 150, h: 150, rx: 75 },
    { x: 190, y: 472, w: 186, h: 132, rx: 46 },
    { x: 815, y: 556, w: 162, h: 96, rx: 48 },
    { x: 1415, y: 468, w: 180, h: 138, rx: 64 },
    { x: 815, y: 90, w: 146, h: 92, rx: 46 },
    { x: 1120, y: 552, w: 142, h: 102, rx: 51 },
  ];

  return (
    <g>
      {slots.slice(0, count).map((slot, idx) => {
        const cx = slot.x + randRange(rng, -24, 24);
        const cy = slot.y + randRange(rng, -14, 14);
        const rot = randRange(rng, -14, 14);
        const fill = colors[idx % colors.length];

        // Pupils gaze smoothly toward the centered title!
        const angle = Math.atan2(CANVAS_HEIGHT / 2 - cy, CANVAS_WIDTH / 2 - cx);
        const lookX = Math.cos(angle) * 7.5;
        const lookY = Math.sin(angle) * 7.5;

        return (
          <g key={`eye-${idx}`} transform={`translate(${cx}, ${cy}) rotate(${rot})`}>
            <rect x={-slot.w / 2} y={-slot.h / 2} width={slot.w} height={slot.h} rx={slot.rx} fill={fill} />
            {/* Left eye */}
            <circle cx={-24} cy={0} r={22} fill="#FFFFFF" />
            <circle cx={-24 + lookX} cy={lookY} r={10.5} fill="#09090B" />
            {/* Right eye */}
            <circle cx={24} cy={0} r={22} fill="#FFFFFF" />
            <circle cx={24 + lookX} cy={lookY} r={10.5} fill="#09090B" />
          </g>
        );
      })}
    </g>
  );
}

function renderRetroBadges(config, rng) {
  const { blobCount, backgroundColor: bg } = config;
  const colors = getActivePalette(config);
  const count = Math.max(3, Math.min(7, Number(blobCount) || 5));

  const slots = [
    { x: 240, y: 146, kind: 'bubble', rot: -10, sc: 0.96 },
    { x: 1365, y: 148, kind: 'bolt', rot: 12, sc: 1.0 },
    { x: 195, y: 472, kind: 'seal', rot: -14, sc: 1.0 },
    { x: 815, y: 558, kind: 'play', rot: 4, sc: 0.86 },
    { x: 1410, y: 468, kind: 'cursor', rot: -12, sc: 1.02 },
    { x: 815, y: 92, kind: 'bolt', rot: -18, sc: 0.78 },
    { x: 1120, y: 552, kind: 'bubble', rot: 14, sc: 0.78 },
  ];

  const renderBadge = (kind, fill) => {
    if (kind === 'bubble') {
      return (
        <g>
          <rect x={-78} y={-48} width={156} height={92} rx={36} fill={fill} />
          <path d="M -34 38 L -54 68 L -8 42 Z" fill={fill} />
          <circle cx={-28} cy={-2} r={8.5} fill={bg} />
          <circle cx={0} cy={-2} r={8.5} fill={bg} />
          <circle cx={28} cy={-2} r={8.5} fill={bg} />
        </g>
      );
    }
    if (kind === 'bolt') {
      return (
        <path
          d="M 10 -78 L -46 6 H 2 L -14 78 L 48 -10 H 0 Z"
          fill={fill}
          stroke={fill}
          strokeWidth={10}
          strokeLinejoin="round"
        />
      );
    }
    if (kind === 'seal') {
      const pts = [];
      const teeth = 12;
      for (let i = 0; i < teeth * 2; i++) {
        const r = i % 2 === 0 ? 78 : 62;
        const a = (i * Math.PI) / teeth;
        pts.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`);
      }
      return (
        <g>
          <polygon points={pts.join(' ')} fill={fill} stroke={fill} strokeWidth={10} strokeLinejoin="round" />
          <circle cx={0} cy={0} r={34} fill="none" stroke={bg} strokeWidth={5} strokeDasharray="6 6" />
          <path d="M -14 2 L -3 13 L 17 -11" fill="none" stroke={bg} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    }
    if (kind === 'play') {
      return (
        <g>
          <rect x={-76} y={-44} width={152} height={88} rx={44} fill={fill} />
          <path d="M -12 -20 L 24 0 L -12 20 Z" fill={bg} stroke={bg} strokeWidth={4} strokeLinejoin="round" />
        </g>
      );
    }
    // Cursor arrow
    return (
      <path
        d="M -42 -66 L 54 -12 L 10 8 L 36 52 L 12 66 L -14 22 L -46 48 Z"
        fill={fill}
        stroke={fill}
        strokeWidth={10}
        strokeLinejoin="round"
      />
    );
  };

  return (
    <g>
      {slots.slice(0, count).map((slot, idx) => {
        const dx = randRange(rng, -24, 24);
        const dy = randRange(rng, -14, 14);
        const rot = slot.rot + randRange(rng, -14, 14);
        const sc = slot.sc * randRange(rng, 0.9, 1.08);
        const fill = colors[idx % colors.length];
        return (
          <g key={`rb-${idx}`} transform={`translate(${slot.x + dx}, ${slot.y + dy}) rotate(${rot}) scale(${sc})`}>
            {renderBadge(slot.kind, fill)}
          </g>
        );
      })}
    </g>
  );
}

function renderSquigglePop(config, rng) {
  const { blobCount, density } = config;
  const colors = getActivePalette(config);
  const count = Math.max(5, Math.round(blobCount * 1.6 + density * 4));

  const regions = [
    () => ({ x: randRange(rng, 70, 290), y: randRange(rng, 80, CANVAS_HEIGHT - 80) }),
    () => ({ x: randRange(rng, CANVAS_WIDTH - 290, CANVAS_WIDTH - 70), y: randRange(rng, 80, CANVAS_HEIGHT - 80) }),
    () => ({ x: randRange(rng, 310, CANVAS_WIDTH - 310), y: randRange(rng, 48, 114) }),
    () => ({ x: randRange(rng, 310, CANVAS_WIDTH - 310), y: randRange(rng, CANVAS_HEIGHT - 114, CANVAS_HEIGHT - 48) }),
  ];

  const items = [];
  for (let i = 0; i < count; i++) {
    const pos = regions[i % regions.length]();
    const color = colors[i % colors.length];
    const rot = randRange(rng, -45, 45);
    const sc = randRange(rng, 0.78, 1.12);
    const kind = pick(rng, ['wave', 'zigzag', 'arc', 'loop', 'dots']);

    let el = null;
    if (kind === 'wave') {
      el = (
        <path
          d="M -64 0 Q -48 -28 -32 0 T 0 0 T 32 0 T 64 0"
          fill="none"
          stroke={color}
          strokeWidth={14}
          strokeLinecap="round"
        />
      );
    } else if (kind === 'zigzag') {
      el = (
        <path
          d="M -56 12 L -32 -14 L -8 12 L 16 -14 L 40 12 L 58 -10"
          fill="none"
          stroke={color}
          strokeWidth={13}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    } else if (kind === 'arc') {
      el = (
        <path
          d="M -46 18 A 48 48 0 0 1 46 18"
          fill="none"
          stroke={color}
          strokeWidth={16}
          strokeLinecap="round"
        />
      );
    } else if (kind === 'loop') {
      el = (
        <path
          d="M -54 14 C -24 -40, 24 -40, 12 4 C 0 36, -24 10, 4 -10 C 26 -24, 48 -14, 58 8"
          fill="none"
          stroke={color}
          strokeWidth={13}
          strokeLinecap="round"
        />
      );
    } else {
      el = (
        <g>
          <circle cx={-26} cy={0} r={9} fill={color} />
          <circle cx={0} cy={-12} r={11} fill={color} />
          <circle cx={26} cy={4} r={8} fill={color} />
        </g>
      );
    }

    items.push(
      <g key={`sqp-${i}`} transform={`translate(${pos.x}, ${pos.y}) rotate(${rot}) scale(${sc})`}>
        {el}
      </g>
    );
  }

  return <g>{items}</g>;
}

function renderAsciiArt(config, rng, mini, customAsciiImage) {
  const {
    backgroundColor: bg,
    density = 0.65,
    asciiScene = 'meadow',
    asciiBlur = 18,
    asciiWash = 0.24,
    asciiRamp = 'classic',
    seed = 0,
  } = config;

  const isLight = isLightColor(bg);
  const ramp = ASCII_RAMPS[asciiRamp] || ASCII_RAMPS.classic;

  // Grid resolution driven by density (coarser in mini thumbnails for snappy UI)
  const fullCols = Math.max(46, Math.min(96, Math.round(48 + density * 44)));
  const cols = mini ? Math.max(28, Math.round(fullCols * 0.5)) : fullCols;
  const rows = Math.max(12, Math.round(cols * (CANVAS_HEIGHT / CANVAS_WIDTH) * 0.62));

  const grid = customAsciiImage
    ? resampleAsciiGrid(customAsciiImage, cols, rows)
    : generateProceduralAsciiGrid(asciiScene, cols, rows, rng);

  const cellW = CANVAS_WIDTH / cols;
  const cellH = CANVAS_HEIGHT / rows;
  const fontSize = Math.min(cellH * 0.96, cellW * 1.48);

  // Unique deterministic filter/clip IDs so multiple SVGs on the page (6-Up / Style Strip) don't collide
  const uid = `ascii-${seed}-${asciiScene}-${mini ? 'm' : 'f'}-${customAsciiImage ? 'u' : 'p'}`;
  const blurFilterId = `${uid}-blur`;
  const clipId = `${uid}-clip`;
  const blurStdDev = Math.max(0, Number(asciiBlur) || 0) * (mini ? 0.6 : 1);

  // Underpainting blocks: downsample procedural grid to a smooth painterly mosaic before blurring
  const underCols = mini ? 14 : 24;
  const underRows = mini ? 6 : 10;
  const underRects = [];
  if (!customAsciiImage) {
    const uCellW = CANVAS_WIDTH / underCols;
    const uCellH = CANVAS_HEIGHT / underRows;
    for (let ur = 0; ur < underRows; ur++) {
      const sr = Math.min(rows - 1, Math.floor(((ur + 0.5) / underRows) * rows));
      for (let uc = 0; uc < underCols; uc++) {
        const sc = Math.min(cols - 1, Math.floor(((uc + 0.5) / underCols) * cols));
        const [r, g, b] = grid.cells[sr * cols + sc];
        underRects.push(
          <rect
            key={`u-${ur}-${uc}`}
            x={uc * uCellW - 1}
            y={ur * uCellH - 1}
            width={uCellW + 2}
            height={uCellH + 2}
            fill={`rgb(${r},${g},${b})`}
          />
        );
      }
    }
  }

  // Build one <text> per row with crisp colored <tspan> glyphs
  const textRows = [];
  for (let r = 0; r < rows; r++) {
    const cy = (r + 0.5) * cellH;
    const spans = [];
    for (let c = 0; c < cols; c++) {
      const rgb = grid.cells[r * cols + c];
      const { ch, color } = mapCellToGlyph(rgb, ramp, isLight);
      if (ch === ' ') continue;
      const cx = (c + 0.5) * cellW;
      spans.push(
        <tspan key={c} x={cx.toFixed(1)} fill={color}>
          {ch}
        </tspan>
      );
    }
    if (spans.length > 0) {
      textRows.push(
        <text
          key={`row-${r}`}
          y={cy.toFixed(1)}
          fontFamily={MONO_STACK}
          fontSize={fontSize.toFixed(2)}
          fontWeight={600}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {spans}
        </text>
      );
    }
  }

  const effectiveWash = isLight
    ? Math.max(0, Math.min(0.7, Number(asciiWash)))
    : Math.max(0.28, Math.min(0.75, Number(asciiWash) + 0.24));

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} />
        </clipPath>
        {blurStdDev > 0 && (
          <filter id={blurFilterId} x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation={blurStdDev} />
          </filter>
        )}
      </defs>

      {/* Layer 1: Soft-blurred painting underlayer */}
      <g clipPath={`url(#${clipId})`}>
        <g filter={blurStdDev > 0 ? `url(#${blurFilterId})` : undefined}>
          {customAsciiImage ? (
            <image
              href={customAsciiImage.underpaintingUrl}
              x={-24}
              y={-24}
              width={CANVAS_WIDTH + 48}
              height={CANVAS_HEIGHT + 48}
              preserveAspectRatio="xMidYMid slice"
            />
          ) : (
            underRects
          )}
        </g>

        {/* Subtle surface wash to keep glyphs & title airy and legible */}
        {effectiveWash > 0 && (
          <rect
            x={0}
            y={0}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            fill={bg}
            fillOpacity={effectiveWash}
          />
        )}

        {/* Layer 2: Luminance-mapped colored ASCII character grid */}
        <g>{textRows}</g>
      </g>
    </g>
  );
}

const CoverCanvas = React.forwardRef(function CoverCanvas(
  { config, mini = false, onTitleClick, customAsciiImage = null },
  ref
) {
  const templateLayer = useMemo(() => {
    const rng = mulberry32(config.seed);
    switch (config.template) {
      case 'timeline-clipping':
        return renderTimelineClipping(config, rng);
      case 'orbital-circles':
        return renderOrbitalCircles(config, rng);
      case 'node-graph':
        return renderNodeGraph(config, rng);
      case 'orbital-ellipses':
        return renderOrbitalEllipses(config, rng);
      case 'circle-crosshairs':
        return renderCircleCrosshairs(config, rng);
      case 'circuit-branches':
        return renderCircuitBranches(config, rng);
      case 'wireframe-cards':
        return renderWireframeCards(config, rng);
      case 'live-studio':
        return renderLiveStudio(config);
      case 'playful-blobs':
        return renderPlayfulBlobs(config, rng);
      case 'dot-matrix':
        return renderDotMatrix(config, rng);
      case 'horizon-bars':
        return renderHorizonBars(config, rng);
      case 'corner-brackets':
        return renderCornerBrackets(config, rng);
      case 'sticker-chars':
        return renderStickerChars(config, rng);
      case 'pixel-sprites':
        return renderPixelSprites(config, rng);
      case 'confetti-geo':
        return renderConfettiGeo(config, rng);
      case 'editorial-rule':
        return renderEditorialRule(config, rng);
      case 'waveform-minimal':
        return renderWaveformMinimal(config, rng);
      case 'isometric-wire':
        return renderIsometricWire(config, rng);
      case 'floating-eyes':
        return renderFloatingEyes(config, rng);
      case 'retro-badges':
        return renderRetroBadges(config, rng);
      case 'squiggle-pop':
        return renderSquigglePop(config, rng);
      case 'ascii-art':
        return renderAsciiArt(config, rng, mini, customAsciiImage);
      default:
        return renderTimelineClipping(config, rng);
    }
  }, [config, mini, customAsciiImage]);

  const typo = useMemo(() => layoutTypography(config.title, config), [config]);

  const titleBox = useMemo(
    () =>
      estimateTitleBox(
        typo.lines,
        typo.fontSize,
        config.lineHeight,
        typo.letterSpacing,
        typo.safe.centerX
      ),
    [typo, config.lineHeight]
  );

  const needsKnockout =
    config.showTitle !== false &&
    config.knockoutPadding &&
    ['orbital-circles', 'wireframe-cards', 'circle-crosshairs', 'node-graph', 'ascii-art'].includes(
      config.template
    );

  const isAsciiTemplate = config.template === 'ascii-art';

  const totalTextHeight = typo.lines.length * typo.fontSize * config.lineHeight;
  const firstLineY =
    CANVAS_HEIGHT / 2 - totalTextHeight / 2 + (typo.fontSize * config.lineHeight) / 2;

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}
      style={{ width: '100%', height: 'auto', display: 'block', userSelect: 'none' }}
      aria-label={mini ? undefined : `Generated cover: ${config.title}`}
    >
      <rect x={0} y={0} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} fill={config.backgroundColor} />

      {templateLayer}

      {needsKnockout && (
        <rect
          x={titleBox.x}
          y={titleBox.y}
          width={titleBox.width}
          height={titleBox.height}
          rx={isAsciiTemplate ? 18 : 8}
          fill={config.backgroundColor}
          fillOpacity={isAsciiTemplate ? 0.78 : 1}
        />
      )}

      {config.showTitle !== false && (
        <g
          onClick={onTitleClick}
          style={onTitleClick ? { cursor: 'text' } : undefined}
        >
          {typo.lines.map((line, idx) => (
            <text
              key={`line-${idx}`}
              x={typo.safe.centerX}
              y={firstLineY + idx * typo.fontSize * config.lineHeight}
              fill={config.foregroundColor}
              fontSize={typo.fontSize}
              fontWeight={500}
              fontFamily={FONT_STACK}
              letterSpacing={`${typo.letterSpacing.toFixed(2)}px`}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {line}
            </text>
          ))}
        </g>
      )}
    </svg>
  );
});

export default CoverCanvas;
