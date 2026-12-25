import React, { useState, useRef, useEffect } from 'react';
import CoverCanvas from './components/CoverCanvas';
import {
  TEMPLATES,
  DEFAULT_CONFIG,
  PUBLIC_BLOB_PALETTES,
  FUN_TEMPLATE_IDS,
} from './templates/coverTemplates';
import { hashString } from './utils/prng';
import { exportPng, exportSvg, CANVAS_WIDTH, CANVAS_HEIGHT } from './utils/exportCover';
import { ASCII_SCENES, sampleImageFileToAscii, reframeAsciiImage } from './utils/asciiArt';
import './App.css';

const VARIATION_OFFSETS = [0, 17, 43, 79, 113, 157];

function normalizeHex(raw) {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  return null;
}

function HexColorInput({ label, value, onChange }) {
  const [draft, setDraft] = useState(value.toUpperCase());

  useEffect(() => {
    setDraft(value.toUpperCase());
  }, [value]);

  const handleTextChange = (e) => {
    const next = e.target.value.toUpperCase();
    setDraft(next);
    const valid = normalizeHex(next);
    if (valid) {
      onChange(valid);
    }
  };

  const handleBlur = () => {
    const valid = normalizeHex(draft);
    if (valid) {
      onChange(valid);
      setDraft(valid);
    } else {
      setDraft(value.toUpperCase());
    }
  };

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <div className="color-picker-wrap">
        <input
          type="color"
          value={normalizeHex(value) || '#000000'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          aria-label={`${label} color picker`}
        />
        <input
          type="text"
          className="hex-text-input"
          value={draft}
          onChange={handleTextChange}
          onBlur={handleBlur}
          maxLength={7}
          spellCheck={false}
          aria-label={`${label} hex code`}
          placeholder="#000000"
        />
      </div>
    </label>
  );
}

function App() {
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [seedHistory, setSeedHistory] = useState([]);
  const [viewMode, setViewMode] = useState('canvas'); // 'canvas' | 'variations'
  const [styleFilter, setStyleFilter] = useState('all'); // 'all' | 'minimal' | 'fun'
  const [variationPage, setVariationPage] = useState(0);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState('pieces'); // 'pieces' | 'type' | 'surface'
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [pinned, setPinned] = useState([]);
  const [toast, setToast] = useState('');
  const [exporting, setExporting] = useState(false);
  const [customAsciiImage, setCustomAsciiImage] = useState(null);
  const [asciiUploadError, setAsciiUploadError] = useState('');
  const [isDraggingArt, setIsDraggingArt] = useState(false);

  const svgRef = useRef(null);
  const titleInputRef = useRef(null);
  const exportMenuRef = useRef(null);
  const asciiFileInputRef = useRef(null);
  const dragStateRef = useRef(null);
  const dragRafRef = useRef(null);
  const dragMovedRef = useRef(false);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current);
    };
  }, []);

  const flashToast = (msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 2400);
  };

  const updateField = (key, value) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const setSeedWithHistory = (nextSeed) => {
    const clean = Math.max(0, Number(nextSeed) || 0);
    setSeedHistory((hist) => [...hist.slice(-19), config.seed]);
    setConfig((prev) => ({ ...prev, seed: clean }));
  };

  const handleUndoSeed = () => {
    if (seedHistory.length === 0) return;
    const prevSeed = seedHistory[seedHistory.length - 1];
    setSeedHistory((hist) => hist.slice(0, -1));
    setConfig((prev) => ({ ...prev, seed: prevSeed }));
  };

  const handleDeriveSeedFromTitle = () => {
    const derived = hashString(`${config.template}:${config.title}`) % 100000;
    setSeedWithHistory(derived);
    flashToast(`Seed #${derived} derived from title`);
  };

  const handleShuffleSeed = () => {
    const next = Math.floor(Math.random() * 99999) + 1;
    setSeedWithHistory(next);
  };

  const handleSelectStyle = (tpl) => {
    setConfig((prev) => ({ ...prev, template: tpl.id }));
  };

  const handleAsciiFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAsciiUploadError('');
    try {
      const sampled = await sampleImageFileToAscii(file);
      setCustomAsciiImage(sampled);
      setConfig((prev) => ({ ...prev, template: 'ascii-art' }));
      flashToast(
        sampled.canPanX || sampled.canPanY
          ? `Stylized "${sampled.name}" — drag canvas to reposition`
          : `Stylized "${sampled.name}"`
      );
    } catch (err) {
      setAsciiUploadError(err?.message || 'Could not load image.');
    }
  };

  const canPanArt =
    config.template === 'ascii-art' &&
    Boolean(customAsciiImage && (customAsciiImage.canPanX || customAsciiImage.canPanY));

  const handleArtPointerDown = (e) => {
    if (!canPanArt || e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragMovedRef.current = false;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: customAsciiImage.panX ?? 0.5,
      startPanY: customAsciiImage.panY ?? 0.5,
      width: rect.width,
      height: rect.height,
      srcAspect: customAsciiImage.srcAspect,
      canPanX: customAsciiImage.canPanX,
      canPanY: customAsciiImage.canPanY,
    };
    setIsDraggingArt(true);
  };

  const handleArtPointerMove = (e) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragMovedRef.current = true;
    }

    const targetAspect = CANVAS_WIDTH / CANVAS_HEIGHT;
    let nextPanX = drag.startPanX;
    let nextPanY = drag.startPanY;

    if (drag.canPanX) {
      const overflowPxX = Math.max(1, drag.width * (drag.srcAspect / targetAspect - 1));
      nextPanX = Math.max(0, Math.min(1, drag.startPanX - dx / overflowPxX));
    }
    if (drag.canPanY) {
      const overflowPxY = Math.max(1, drag.height * (targetAspect / drag.srcAspect - 1));
      nextPanY = Math.max(0, Math.min(1, drag.startPanY - dy / overflowPxY));
    }

    if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current);
    dragRafRef.current = requestAnimationFrame(() => {
      setCustomAsciiImage((prev) =>
        prev && prev.sourceCanvas ? reframeAsciiImage(prev, nextPanX, nextPanY) : prev
      );
    });
  };

  const handleArtPointerUp = (e) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    dragStateRef.current = null;
    setIsDraggingArt(false);
  };

  const handleLoadSample = () => {
    const active = TEMPLATES.find((t) => t.id === config.template) || TEMPLATES[0];
    setSeedHistory((hist) => [...hist.slice(-19), config.seed]);
    setConfig((prev) => ({
      ...prev,
      title: active.sampleTitle,
      showTitle: true,
      ...active.sampleOverrides,
    }));
    flashToast(`Loaded ${active.fullName} sample`);
  };

  const handlePinCover = (targetConfig = config) => {
    const id = `${targetConfig.template}-${targetConfig.seed}-${hashString(targetConfig.title)}`;
    setPinned((prev) => {
      if (prev.some((p) => p.id === id)) {
        flashToast('Already pinned');
        return prev;
      }
      flashToast(`Pinned Seed #${targetConfig.seed}`);
      return [{ id, config: { ...targetConfig } }, ...prev].slice(0, 12);
    });
  };

  const handleRemovePin = (id) => {
    setPinned((prev) => prev.filter((p) => p.id !== id));
  };

  const handleExportPng = async (scale) => {
    if (!svgRef.current || exporting) return;
    setExportMenuOpen(false);
    setExporting(true);
    try {
      await exportPng(svgRef.current, config.title, config.seed, scale);
      flashToast(`Exported ${CANVAS_WIDTH * scale}×${CANVAS_HEIGHT * scale} PNG`);
    } catch {
      flashToast('PNG export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    setExportMenuOpen(false);
    exportSvg(svgRef.current, config.title, config.seed);
    flashToast('Exported vector SVG');
  };

  const handleCopyRecipe = async () => {
    setExportMenuOpen(false);
    try {
      await navigator.clipboard.writeText(JSON.stringify(config, null, 2));
      flashToast('Copied deterministic JSON recipe');
    } catch {
      flashToast('Clipboard unavailable');
    }
  };

  const handleApplyImport = () => {
    try {
      const parsed = JSON.parse(importText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setImportError('Recipe must be a valid JSON object.');
        return;
      }
      setConfig((prev) => ({ ...prev, ...parsed }));
      setPasteModalOpen(false);
      setImportText('');
      setImportError('');
      flashToast('Applied JSON recipe');
    } catch {
      setImportError('Invalid JSON — check syntax and try again.');
    }
  };

  const activeTemplate = TEMPLATES.find((t) => t.id === config.template) || TEMPLATES[0];
  const visibleTemplates =
    styleFilter === 'all'
      ? TEMPLATES
      : TEMPLATES.filter((t) => t.category === styleFilter);
  const isFunTemplate = FUN_TEMPLATE_IDS.has(config.template);

  const variationSeeds = VARIATION_OFFSETS.map(
    (offset) => config.seed + variationPage * 200 + offset
  );

  return (
    <div className={`studio-shell ${customizeOpen ? 'drawer-open' : ''}`}>
      {/* Serene Minimal Header */}
      <header className="studio-header">
        <div className="header-brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
          </div>
          <span className="brand-name">Cover Studio</span>
          <span className="brand-spec">5:2 · 1630×652</span>
        </div>

        {/* Mode Switcher: 1-Up Canvas vs 6-Up Variations */}
        <div className="segmented-control" role="tablist" aria-label="Workspace view">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'canvas'}
            className={`seg-btn ${viewMode === 'canvas' ? 'active' : ''}`}
            onClick={() => setViewMode('canvas')}
            title="Single cover editor (1-Up)"
          >
            Canvas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'variations'}
            className={`seg-btn ${viewMode === 'variations' ? 'active' : ''}`}
            onClick={() => {
              setVariationPage(0);
              setViewMode('variations');
            }}
            title="Compare 6 deterministic seeds side-by-side"
          >
            Variations (6)
          </button>
        </div>

        {/* Right Actions: Customize Toggle + Unified Export Popover */}
        <div className="header-actions">
          {toast && <span className="toast-pill">{toast}</span>}

          <button
            type="button"
            className={`btn btn-secondary ${customizeOpen ? 'btn-toggled' : ''}`}
            onClick={() => setCustomizeOpen((v) => !v)}
            title="Open fine-tuning controls for pieces, typography, and colors"
          >
            Customize
          </button>

          <div className="export-dropdown" ref={exportMenuRef}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setExportMenuOpen((v) => !v)}
              disabled={exporting}
              title="Export cover as PNG, SVG, or reproducible JSON recipe"
            >
              {exporting ? 'Exporting…' : 'Export ▾'}
            </button>

            {exportMenuOpen && (
              <div className="dropdown-menu" role="menu">
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => handleExportPng(2)}
                  title="Download high-resolution 2× Retina PNG (3260×1304)"
                >
                  <span>Download PNG 2×</span>
                  <span className="item-meta">3260×1304</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => handleExportPng(1)}
                  title="Download standard 1× PNG (1630×652)"
                >
                  <span>Download PNG 1×</span>
                  <span className="item-meta">1630×652</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleExportSvg}
                  title="Download scalable vector SVG"
                >
                  <span>Download SVG</span>
                  <span className="item-meta">Vector</span>
                </button>
                <div className="dropdown-divider" />
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleCopyRecipe}
                  title="Copy JSON config to reproduce this exact cover later"
                >
                  <span>Copy JSON Recipe</span>
                  <span className="item-meta">Seed #{config.seed}</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    setImportError('');
                    setPasteModalOpen(true);
                  }}
                  title="Load a previously copied JSON recipe"
                >
                  <span>Paste JSON Recipe…</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="workspace-grid">
        <main className="stage-main">
          {viewMode === 'canvas' ? (
            /* 1-Up Hero Canvas + Attached Title & Seed Dock */
            <section className="hero-block">
              <div
                className={`canvas-frame ${canPanArt ? 'pannable' : ''} ${
                  isDraggingArt ? 'panning' : ''
                }`}
                title={canPanArt ? 'Drag to reposition artwork' : 'Click title to edit'}
                onPointerDown={handleArtPointerDown}
                onPointerMove={handleArtPointerMove}
                onPointerUp={handleArtPointerUp}
                onPointerCancel={handleArtPointerUp}
              >
                <CoverCanvas
                  ref={svgRef}
                  config={config}
                  customAsciiImage={customAsciiImage}
                  onTitleClick={() => {
                    if (!dragMovedRef.current) {
                      titleInputRef.current?.focus();
                    }
                  }}
                />
                {canPanArt && !isDraggingArt && (
                  <span className="pan-hint-pill" aria-hidden="true">
                    Drag to reposition art
                  </span>
                )}
              </div>

              {/* Direct Title + Deterministic Seed Dock (always attached to canvas) */}
              <div className="canvas-dock">
                <div className="title-input-wrap">
                  <textarea
                    ref={titleInputRef}
                    className="dock-title-input"
                    rows={1}
                    value={config.title}
                    onChange={(e) => updateField('title', e.target.value)}
                    placeholder="Type your article title… (Enter for new line)"
                    aria-label="Article title"
                  />
                </div>

                <div className="dock-controls">
                  <div className="seed-stepper">
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={handleUndoSeed}
                      disabled={seedHistory.length === 0}
                      title="Back to previous seed"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={() => setSeedWithHistory(config.seed - 1)}
                      title="Previous seed (-1)"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      className="dock-seed-input"
                      value={config.seed}
                      onChange={(e) => setSeedWithHistory(parseInt(e.target.value, 10) || 0)}
                      aria-label="Deterministic seed"
                      title="Deterministic seed number"
                    />
                    <button
                      type="button"
                      className="dock-btn"
                      onClick={() => setSeedWithHistory(config.seed + 1)}
                      title="Next seed (+1)"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    className="dock-btn"
                    onClick={handleDeriveSeedFromTitle}
                    title="Deterministically hash your title into a repeatable seed"
                  >
                    Hash Title
                  </button>
                  <button
                    type="button"
                    className="dock-btn"
                    onClick={handleShuffleSeed}
                    title="Jump to a new seed (undoable with ←)"
                  >
                    Shuffle
                  </button>
                  {config.template === 'ascii-art' && (
                    <>
                      <button
                        type="button"
                        className="dock-btn"
                        onClick={() => asciiFileInputRef.current?.click()}
                        title="Upload any painting or photo to convert into Painted ASCII"
                      >
                        {customAsciiImage ? 'Change Art' : 'Upload Art'}
                      </button>
                      {customAsciiImage && (
                        <button
                          type="button"
                          className="dock-btn"
                          onClick={() => {
                            setCustomAsciiImage(null);
                            flashToast('Switched back to procedural painting');
                          }}
                          title="Clear uploaded artwork and use procedural landscape"
                        >
                          Clear Art
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    className="dock-btn dock-btn-pin"
                    onClick={() => handlePinCover(config)}
                    title="Pin this cover to your comparison tray"
                  >
                    Pin{pinned.length > 0 ? ` (${pinned.length})` : ''}
                  </button>
                </div>
              </div>
            </section>
          ) : (
            /* 6-Up Deterministic Variations Grid (N-State Comparison) */
            <section className="variations-block">
              <div className="variations-header">
                <div>
                  <h2>{activeTemplate.fullName} — 6 Seed Variations</h2>
                  <p>Click any cover to open it on the main canvas, or pin favorites to compare.</p>
                </div>
                <div className="variations-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setVariationPage((p) => Math.max(0, p - 1))}
                    disabled={variationPage === 0}
                    title="Previous batch of 6 seeds"
                  >
                    ← Prev 6
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setVariationPage((p) => p + 1)}
                    title="Generate next 6 deterministic seeds"
                  >
                    Next 6 →
                  </button>
                </div>
              </div>

              <div className="variations-grid">
                {variationSeeds.map((vSeed) => {
                  const vConfig = { ...config, seed: vSeed };
                  const isCurrent = vSeed === config.seed;
                  return (
                    <div
                      key={vSeed}
                      className={`variation-card ${isCurrent ? 'active' : ''}`}
                    >
                      <button
                        type="button"
                        className="variation-preview-btn"
                        onClick={() => {
                          setSeedWithHistory(vSeed);
                          setViewMode('canvas');
                        }}
                        title={`Use Seed #${vSeed}`}
                      >
                        <CoverCanvas config={vConfig} customAsciiImage={customAsciiImage} mini />
                      </button>
                      <div className="variation-footer">
                        <span className="mono-seed">Seed #{vSeed}</span>
                        <button
                          type="button"
                          className="btn-tiny"
                          onClick={() => handlePinCover(vConfig)}
                          title={`Pin Seed #${vSeed}`}
                        >
                          Pin
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Unified Foundational Style Strip */}
          <section className="styles-section">
            <div className="styles-header">
              <div className="styles-heading-left">
                <span className="section-label">Styles</span>
                <div className="filter-pills" role="tablist" aria-label="Filter styles">
                  {[
                    { id: 'all', label: `All (${TEMPLATES.length})` },
                    {
                      id: 'minimal',
                      label: `Minimal (${TEMPLATES.filter((t) => t.category === 'minimal').length})`,
                    },
                    {
                      id: 'fun',
                      label: `Fun (${TEMPLATES.filter((t) => t.category === 'fun').length})`,
                    },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="tab"
                      aria-selected={styleFilter === f.id}
                      className={`filter-pill ${styleFilter === f.id ? 'active' : ''}`}
                      onClick={() => setStyleFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="active-style-hint">
                  {activeTemplate.fullName}
                </span>
              </div>
              <button
                type="button"
                className="link-btn"
                onClick={handleLoadSample}
                title={`Load the reference title & defaults for ${activeTemplate.fullName}`}
              >
                Load sample copy
              </button>
            </div>

            <div className="style-strip">
              {visibleTemplates.map((tpl) => {
                const isActive = config.template === tpl.id;
                const thumbConfig = { ...config, template: tpl.id };
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`style-tile ${isActive ? 'active' : ''}`}
                    onClick={() => handleSelectStyle(tpl)}
                    title={`${tpl.fullName}: ${tpl.description}`}
                  >
                    <div className="style-thumb">
                      <CoverCanvas config={thumbConfig} customAsciiImage={customAsciiImage} mini />
                    </div>
                    <span className="style-name">{tpl.name}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Pinned Comparison Tray (N-State Curation — only shown when user pins covers) */}
          {pinned.length > 0 && (
            <section className="pinned-section">
              <div className="styles-header">
                <span className="section-label">Pinned Covers ({pinned.length})</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setPinned([])}
                  title="Clear all pinned covers"
                >
                  Clear pins
                </button>
              </div>
              <div className="pinned-strip">
                {pinned.map((item) => (
                  <div key={item.id} className="pinned-card">
                    <button
                      type="button"
                      className="pinned-thumb-btn"
                      onClick={() => {
                        setConfig({ ...item.config });
                        setViewMode('canvas');
                        flashToast(`Restored Seed #${item.config.seed}`);
                      }}
                      title={`Restore ${item.config.template} · Seed #${item.config.seed}`}
                    >
                      <CoverCanvas config={item.config} customAsciiImage={customAsciiImage} mini />
                    </button>
                    <div className="pinned-meta">
                      <span>#{item.config.seed}</span>
                      <button
                        type="button"
                        className="pin-remove"
                        onClick={() => handleRemovePin(item.id)}
                        title="Remove pin"
                        aria-label="Remove pin"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>

        {/* Progressive-Disclosure Customize Drawer */}
        {customizeOpen && (
          <aside className="customize-drawer" aria-label="Customize cover">
            <div className="drawer-header">
              <div className="drawer-tabs" role="tablist">
                {[
                  { id: 'pieces', label: 'Pieces' },
                  { id: 'type', label: 'Type' },
                  { id: 'surface', label: 'Surface' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={inspectorTab === tab.id}
                    className={`drawer-tab ${inspectorTab === tab.id ? 'active' : ''}`}
                    onClick={() => setInspectorTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="icon-close"
                onClick={() => setCustomizeOpen(false)}
                title="Close Customize drawer"
                aria-label="Close Customize drawer"
              >
                ×
              </button>
            </div>

            <div className="drawer-body">
              {inspectorTab === 'pieces' && (
                <>
                  <div className="control-section">
                    <h3 className="group-title">Geometry & Hairlines</h3>

                    <label className="field">
                      <div className="field-row">
                        <span className="field-label">Element Density</span>
                        <span className="field-value">{Math.round(config.density * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={config.density}
                        onChange={(e) => updateField('density', Number(e.target.value))}
                      />
                    </label>

                    <label className="field">
                      <div className="field-row">
                        <span className="field-label">Line Opacity</span>
                        <span className="field-value">{Math.round(config.strokeOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={1}
                        step={0.02}
                        value={config.strokeOpacity}
                        onChange={(e) => updateField('strokeOpacity', Number(e.target.value))}
                      />
                    </label>

                    <label className="field">
                      <div className="field-row">
                        <span className="field-label">Stroke Width</span>
                        <span className="field-value">{config.strokeWidth.toFixed(2)}px</span>
                      </div>
                      <input
                        type="range"
                        min={0.75}
                        max={3}
                        step={0.1}
                        value={config.strokeWidth}
                        onChange={(e) => updateField('strokeWidth', Number(e.target.value))}
                      />
                    </label>

                    {config.template === 'node-graph' && (
                      <label className="toggle-field">
                        <input
                          type="checkbox"
                          checked={config.symmetric}
                          onChange={(e) => updateField('symmetric', e.target.checked)}
                        />
                        <span>Mirror left & right tracks</span>
                      </label>
                    )}
                  </div>

                  {config.template === 'timeline-clipping' && (
                    <div className="control-section">
                      <h3 className="group-title">Timeline Pieces</h3>
                      <div className="two-col">
                        <label className="field">
                          <span className="field-label">Top Start</span>
                          <input
                            className="text-input"
                            value={config.topStartTs}
                            onChange={(e) => updateField('topStartTs', e.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Top End</span>
                          <input
                            className="text-input"
                            value={config.topEndTs}
                            onChange={(e) => updateField('topEndTs', e.target.value)}
                          />
                        </label>
                      </div>
                      <div className="two-col">
                        <label className="field">
                          <span className="field-label">Bottom Start</span>
                          <input
                            className="text-input"
                            value={config.bottomStartTs}
                            onChange={(e) => updateField('bottomStartTs', e.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Bottom End</span>
                          <input
                            className="text-input"
                            value={config.bottomEndTs}
                            onChange={(e) => updateField('bottomEndTs', e.target.value)}
                          />
                        </label>
                      </div>
                      <label className="field">
                        <div className="field-row">
                          <span className="field-label">Bracket Span</span>
                          <span className="field-value">{config.bracketSpan} frames</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={4}
                          step={1}
                          value={config.bracketSpan}
                          onChange={(e) => updateField('bracketSpan', Number(e.target.value))}
                        />
                      </label>
                    </div>
                  )}

                  {config.template === 'orbital-circles' && (
                    <div className="control-section">
                      <h3 className="group-title">Floating Data Pills</h3>
                      <label className="toggle-field">
                        <input
                          type="checkbox"
                          checked={config.showPills}
                          onChange={(e) => updateField('showPills', e.target.checked)}
                        />
                        <span>Show data pills</span>
                      </label>
                      {config.showPills && (
                        <>
                          <div className="two-col">
                            <label className="field">
                              <span className="field-label">Top Icon</span>
                              <input
                                className="text-input"
                                maxLength={2}
                                value={config.topPillIcon}
                                onChange={(e) => updateField('topPillIcon', e.target.value)}
                              />
                            </label>
                            <label className="field">
                              <span className="field-label">Top Value</span>
                              <input
                                className="text-input"
                                value={config.topPillText}
                                onChange={(e) => updateField('topPillText', e.target.value)}
                              />
                            </label>
                          </div>
                          <div className="two-col">
                            <label className="field">
                              <span className="field-label">Bottom Icon</span>
                              <input
                                className="text-input"
                                maxLength={2}
                                value={config.bottomPillIcon}
                                onChange={(e) => updateField('bottomPillIcon', e.target.value)}
                              />
                            </label>
                            <label className="field">
                              <span className="field-label">Bottom Value</span>
                              <input
                                className="text-input"
                                value={config.bottomPillText}
                                onChange={(e) => updateField('bottomPillText', e.target.value)}
                              />
                            </label>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {config.template === 'live-studio' && (
                    <div className="control-section">
                      <h3 className="group-title">Live Studio HUD</h3>
                      <div className="two-col">
                        <label className="field">
                          <span className="field-label">Badge</span>
                          <input
                            className="text-input"
                            value={config.liveLabel}
                            onChange={(e) => updateField('liveLabel', e.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Viewers</span>
                          <input
                            className="text-input"
                            value={config.viewerCount}
                            onChange={(e) => updateField('viewerCount', e.target.value)}
                          />
                        </label>
                      </div>
                      <label className="field">
                        <span className="field-label">Timer</span>
                        <input
                          className="text-input"
                          value={config.timerText}
                          onChange={(e) => updateField('timerText', e.target.value)}
                        />
                      </label>
                    </div>
                  )}

                  {config.template === 'ascii-art' && (
                    <div className="control-section">
                      <h3 className="group-title">Painted ASCII Art</h3>

                      <div className="pill-row">
                        <button
                          type="button"
                          className="pill-choice active"
                          onClick={() => asciiFileInputRef.current?.click()}
                          title="Upload any image to stylize as blurred underpainting + colored ASCII"
                        >
                          {customAsciiImage ? 'Replace Image…' : 'Upload Art Image…'}
                        </button>
                        {customAsciiImage && (
                          <button
                            type="button"
                            className="pill-choice"
                            onClick={() => {
                              setCustomAsciiImage(null);
                              setAsciiUploadError('');
                            }}
                            title="Revert to procedural impressionist scene"
                          >
                            Clear ({customAsciiImage.name.slice(0, 14)})
                          </button>
                        )}
                        {canPanArt &&
                          (customAsciiImage.panX !== 0.5 || customAsciiImage.panY !== 0.5) && (
                            <button
                              type="button"
                              className="pill-choice"
                              onClick={() =>
                                setCustomAsciiImage((prev) =>
                                  prev && prev.sourceCanvas ? reframeAsciiImage(prev, 0.5, 0.5) : prev
                                )
                              }
                              title="Re-center uploaded artwork"
                            >
                              Reset Crop
                            </button>
                          )}
                      </div>
                      {asciiUploadError && <p className="inline-error">{asciiUploadError}</p>}

                      <span className="field-label">Procedural Scene</span>
                      <div className="pill-row">
                        {ASCII_SCENES.map((sc) => (
                          <button
                            key={sc.id}
                            type="button"
                            className={`pill-choice ${
                              !customAsciiImage && config.asciiScene === sc.id ? 'active' : ''
                            }`}
                            onClick={() => {
                              setCustomAsciiImage(null);
                              updateField('asciiScene', sc.id);
                            }}
                          >
                            {sc.label}
                          </button>
                        ))}
                      </div>

                      <span className="field-label">Character Ramp</span>
                      <div className="pill-row">
                        {[
                          { id: 'classic', label: 'Classic (.+ox#@)' },
                          { id: 'minimal', label: 'Minimal (:-=*#@)' },
                          { id: 'blocks', label: 'Blocks (·░▒▓█)' },
                        ].map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            className={`pill-choice ${config.asciiRamp === r.id ? 'active' : ''}`}
                            onClick={() => updateField('asciiRamp', r.id)}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>

                      <label className="field">
                        <div className="field-row">
                          <span className="field-label">Underpainting Blur</span>
                          <span className="field-value">{config.asciiBlur}px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={36}
                          step={2}
                          value={config.asciiBlur}
                          onChange={(e) => updateField('asciiBlur', Number(e.target.value))}
                        />
                      </label>

                      <label className="field">
                        <div className="field-row">
                          <span className="field-label">Surface Wash</span>
                          <span className="field-value">{Math.round(config.asciiWash * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={0.65}
                          step={0.02}
                          value={config.asciiWash}
                          onChange={(e) => updateField('asciiWash', Number(e.target.value))}
                        />
                      </label>
                    </div>
                  )}

                  {isFunTemplate && (
                    <div className="control-section">
                      <h3 className="group-title">Playful Elements</h3>
                      <div className="pill-row">
                        {PUBLIC_BLOB_PALETTES.map((pal) => (
                          <button
                            key={pal}
                            type="button"
                            className={`pill-choice ${config.blobPalette === pal ? 'active' : ''}`}
                            onClick={() => updateField('blobPalette', pal)}
                          >
                            {pal}
                          </button>
                        ))}
                      </div>
                      <label className="field">
                        <div className="field-row">
                          <span className="field-label">Element Count</span>
                          <span className="field-value">{config.blobCount}</span>
                        </div>
                        <input
                          type="range"
                          min={3}
                          max={7}
                          step={1}
                          value={config.blobCount}
                          onChange={(e) => updateField('blobCount', Number(e.target.value))}
                        />
                      </label>
                    </div>
                  )}
                </>
              )}

              {inspectorTab === 'type' && (
                <div className="control-section">
                  <h3 className="group-title">Typography</h3>

                  <label className="toggle-field">
                    <input
                      type="checkbox"
                      checked={config.showTitle !== false}
                      onChange={(e) => updateField('showTitle', e.target.checked)}
                    />
                    <span>Show title text</span>
                  </label>

                  <label className="toggle-field">
                    <input
                      type="checkbox"
                      checked={config.autoFit !== false}
                      onChange={(e) => updateField('autoFit', e.target.checked)}
                    />
                    <span>Auto-wrap & fit to safe zone</span>
                  </label>

                  <label className="toggle-field">
                    <input
                      type="checkbox"
                      checked={config.knockoutPadding}
                      onChange={(e) => updateField('knockoutPadding', e.target.checked)}
                    />
                    <span>Clean title safe-zone mask</span>
                  </label>

                  <label className="field">
                    <div className="field-row">
                      <span className="field-label">Max Font Size</span>
                      <span className="field-value">{config.fontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={44}
                      max={124}
                      step={2}
                      value={config.fontSize}
                      onChange={(e) => updateField('fontSize', Number(e.target.value))}
                    />
                  </label>

                  <label className="field">
                    <div className="field-row">
                      <span className="field-label">Letter Spacing</span>
                      <span className="field-value">{config.letterSpacing}px</span>
                    </div>
                    <input
                      type="range"
                      min={-5}
                      max={4}
                      step={0.2}
                      value={config.letterSpacing}
                      onChange={(e) => updateField('letterSpacing', Number(e.target.value))}
                    />
                  </label>

                  <label className="field">
                    <div className="field-row">
                      <span className="field-label">Line Height</span>
                      <span className="field-value">{config.lineHeight.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.95}
                      max={1.45}
                      step={0.02}
                      value={config.lineHeight}
                      onChange={(e) => updateField('lineHeight', Number(e.target.value))}
                    />
                  </label>
                </div>
              )}

              {inspectorTab === 'surface' && (
                <div className="control-section">
                  <h3 className="group-title">Surface & Colors</h3>
                  <div className="pill-row">
                    <button
                      type="button"
                      className={`pill-choice ${
                        config.backgroundColor === '#000000' && config.foregroundColor === '#FFFFFF'
                          ? 'active'
                          : ''
                      }`}
                      onClick={() =>
                        setConfig((p) => ({
                          ...p,
                          backgroundColor: '#000000',
                          foregroundColor: '#FFFFFF',
                        }))
                      }
                    >
                      Pitch Black
                    </button>
                    <button
                      type="button"
                      className={`pill-choice ${
                        config.backgroundColor === '#0B0D10' ? 'active' : ''
                      }`}
                      onClick={() =>
                        setConfig((p) => ({
                          ...p,
                          backgroundColor: '#0B0D10',
                          foregroundColor: '#F4F4F5',
                        }))
                      }
                    >
                      Carbon
                    </button>
                    <button
                      type="button"
                      className={`pill-choice ${
                        config.backgroundColor === '#FFFFFF' ? 'active' : ''
                      }`}
                      onClick={() =>
                        setConfig((p) => ({
                          ...p,
                          backgroundColor: '#FFFFFF',
                          foregroundColor: '#000000',
                        }))
                      }
                    >
                      Inverted Light
                    </button>
                  </div>

                  <div className="color-grid">
                    <HexColorInput
                      label="Background"
                      value={config.backgroundColor}
                      onChange={(hex) => updateField('backgroundColor', hex)}
                    />
                    <HexColorInput
                      label="Ink / Lines"
                      value={config.foregroundColor}
                      onChange={(hex) => updateField('foregroundColor', hex)}
                    />
                    {config.template === 'live-studio' && (
                      <HexColorInput
                        label="Live Accent"
                        value={config.accentColor}
                        onChange={(hex) => updateField('accentColor', hex)}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Hidden file input for Painted ASCII custom art upload */}
      <input
        ref={asciiFileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleAsciiFileChange}
        aria-label="Upload art image for Painted ASCII style"
      />

      {/* Paste Recipe Modal with Inline Validation Error */}
      {pasteModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setPasteModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Paste JSON Recipe"
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Paste Deterministic Recipe</h3>
              <button
                type="button"
                className="icon-close"
                onClick={() => setPasteModalOpen(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <textarea
              className="modal-textarea"
              rows={6}
              placeholder='{"template": "timeline-clipping", "title": "...", "seed": 101}'
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                if (importError) setImportError('');
              }}
              autoFocus
            />
            {importError && <p className="inline-error">{importError}</p>}
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPasteModalOpen(false)}
              >
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={handleApplyImport}>
                Apply Recipe
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
