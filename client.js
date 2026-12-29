window.__ModuleLoader__.load({
  id: '@rgdsgz/dsh-memory',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState, useRef } = React

    const API_PREFIX = '/api/rgdsgz/dsh-memory'
    const MAX_IMPORT_BYTES = 32 * 1024 * 1024
    const MEMORY_TYPES = ['project', 'reference', 'feedback']
    const DEFAULT_MEMORY_CYCLE_DAYS = 14
    const DEFAULT_REVIEW_BACK = 0.25
    const MEMORY_CYCLE_OPTIONS = [7, 14, 28]
    const REVIEW_BACK_OPTIONS = [1 / 8, 1 / 4, 1 / 3]
    const DEFAULT_TIMEOUT_MS = 20000
    const normalizeReviewBack = value => {
      const numeric = Number(value)
      return REVIEW_BACK_OPTIONS.find(option => Math.abs(option - numeric) < 1e-9) ?? DEFAULT_REVIEW_BACK
    }

    const styles = {
      page: { maxWidth: 1000, width: '100%', padding: '8px 4px 32px', boxSizing: 'border-box' },
      title: { margin: '0 0 6px', fontSize: 22, fontWeight: 650 },
      subtitle: { margin: '0 0 12px', fontSize: 14, lineHeight: 1.55, opacity: 0.86 },
      note: { margin: '0 0 8px', fontSize: 12.5, lineHeight: 1.55, opacity: 0.72 },
      warn: { margin: '8px 0', fontSize: 12.5, lineHeight: 1.5, opacity: 0.9 },
      card: { border: '1px solid rgba(128,128,128,0.32)', borderRadius: 10, padding: 16, marginTop: 16 },
      heading: { margin: '0 0 6px', fontSize: 15.5, fontWeight: 600 },
      subheading: { margin: '10px 0 4px', fontSize: 13.5, fontWeight: 600 },
      hint: { display: 'block', margin: '4px 0 0', fontSize: 12, lineHeight: 1.5, opacity: 0.68 },
      checkRow: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13 },
      actions: { display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap', alignItems: 'center' },
      button: {
        padding: '7px 12px', color: 'inherit', background: 'rgba(128,128,128,0.14)',
        border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7, font: 'inherit',
        fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap',
      },
      danger: { borderColor: 'rgba(220,76,76,0.65)' },
      notice: { marginTop: 14, fontSize: 12.5, lineHeight: 1.5, overflowWrap: 'anywhere' },
      error: { marginTop: 14, fontSize: 12.5, lineHeight: 1.5, opacity: 0.92, overflowWrap: 'anywhere' },
      row: { display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' },
      field: { display: 'flex', flexDirection: 'column', gap: 4, marginTop: 10, flex: '1 1 220px', minWidth: 0 },
      labelText: { fontSize: 12.5, fontWeight: 600, opacity: 0.88 },
      input: {
        padding: '7px 9px', color: 'inherit', background: 'rgba(128,128,128,0.08)',
        border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7, font: 'inherit',
        fontSize: 13, boxSizing: 'border-box', width: '100%', minWidth: 0,
      },
      textarea: {
        padding: '7px 9px', color: 'inherit', background: 'rgba(128,128,128,0.08)',
        border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7, font: 'inherit',
        fontSize: 13, boxSizing: 'border-box', width: '100%', minHeight: 130,
        resize: 'vertical', lineHeight: 1.5,
      },
      split: { display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'flex-start', marginTop: 6 },
      column: { flex: '1 1 300px', minWidth: 0 },
      columnWide: { flex: '1 1 360px', minWidth: 0 },
      searchForm: { display: 'flex', gap: 8, alignItems: 'center', flex: '1 1 280px', marginTop: 10, flexWrap: 'wrap' },
      listHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 12 },
      batchBar: {
        marginTop: 8, padding: '8px 10px', border: '1px dashed rgba(128,128,128,0.4)',
        borderRadius: 8, background: 'rgba(128,128,128,0.06)',
      },
      batchButtons: { display: 'flex', flexWrap: 'wrap', gap: 6 },
      item: {
        display: 'flex', alignItems: 'flex-start', gap: 9, padding: '8px 10px',
        border: '1px solid rgba(128,128,128,0.28)', borderRadius: 8, marginTop: 8,
      },
      itemActive: { background: 'rgba(80,140,255,0.12)', borderColor: 'rgba(80,140,255,0.55)' },
      itemMain: {
        flex: 1, minWidth: 0, textAlign: 'left', color: 'inherit', background: 'transparent',
        border: 'none', padding: 0, cursor: 'pointer', font: 'inherit',
      },
      itemTitleRow: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
      itemTitle: { fontSize: 13.5, fontWeight: 600, overflowWrap: 'anywhere' },
      itemDesc: { fontSize: 12.5, lineHeight: 1.45, opacity: 0.78, marginTop: 4, overflowWrap: 'anywhere' },
      metaLine: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 11.5, opacity: 0.68, marginTop: 5 },
      badge: {
        fontSize: 11, lineHeight: 1.4, padding: '0 6px', border: '1px solid rgba(128,128,128,0.4)',
        borderRadius: 999, opacity: 0.9, whiteSpace: 'nowrap',
      },
      dashboardButtonActive: { borderColor: 'rgba(80,140,255,0.75)', background: 'rgba(80,140,255,0.18)' },
      summaryGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginTop: 12 },
      summaryCard: { border: '1px solid rgba(128,128,128,0.28)', borderRadius: 8, padding: '10px 12px', background: 'rgba(128,128,128,0.05)' },
      summaryValue: { fontSize: 22, fontWeight: 650, lineHeight: 1.2 },
      summaryLabel: { fontSize: 11.5, opacity: 0.7, marginTop: 3 },
      chart: { display: 'block', width: '100%', height: 'auto', marginTop: 10, border: '1px solid rgba(128,128,128,0.25)', borderRadius: 8, background: 'rgba(128,128,128,0.04)' },
      memRow: { borderTop: '1px solid rgba(128,128,128,0.18)', padding: '8px 0', marginTop: 2 },
      memRowHead: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
      meter: { height: 7, borderRadius: 999, background: 'rgba(128,128,128,0.22)', overflow: 'hidden', marginTop: 6 },
      meterFill: { height: '100%', borderRadius: 999 },
    }

    // Native select popups are painted by the browser outside the page surface.
    // Give both the control and its options an opaque DSH theme background so
    // inherited light text in dark mode never lands on the platform's white menu.
    const selectStyle = {
      ...styles.input,
      color: 'var(--dsw-alias-label-primary, CanvasText)',
      background: 'var(--dsw-alias-bg-layer-3, Canvas)',
    }
    const optionStyle = {
      color: 'var(--dsw-alias-label-primary, CanvasText)',
      background: 'var(--dsw-alias-bg-layer-3, Canvas)',
    }

    // Dashboard-only presentation. Everything is scoped under .dshm-dash so
    // the rest of the settings page keeps its plain, compact DSH look.
    const DASHBOARD_CSS = `
      @keyframes dshmAurora { 0%, 100% { transform: translate3d(-8%, -6%, 0) scale(1); } 50% { transform: translate3d(7%, 5%, 0) scale(1.16); } }
      @keyframes dshmFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
      @keyframes dshmPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .42; transform: scale(.76); } }
      @keyframes dshmDraw { from { stroke-dashoffset: 1400; } to { stroke-dashoffset: 0; } }
      @keyframes dshmShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
      @keyframes dshmRise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes dshmSpin { to { transform: rotate(360deg); } }
      .dshm-dash { position: relative; margin-top: 16px; color: inherit; font-variant-numeric: tabular-nums; }
      .dshm-dash * { box-sizing: border-box; }
      .dshm-dash-hero { position: relative; overflow: hidden; isolation: isolate; border: 1px solid rgba(129,140,248,.35); border-radius: 18px; padding: 22px 22px 18px; background: linear-gradient(135deg, rgba(76,61,180,.34), rgba(18,27,53,.55) 42%, rgba(11,56,73,.42) 100%); box-shadow: 0 18px 50px rgba(0,0,0,.22), inset 0 1px 0 rgba(255,255,255,.10); animation: dshmRise .45s ease-out both; }
      .dshm-dash-hero::before, .dshm-dash-hero::after { content: ''; position: absolute; z-index: -1; width: 320px; height: 320px; border-radius: 999px; filter: blur(16px); pointer-events: none; opacity: .55; }
      .dshm-dash-hero::before { top: -190px; left: -70px; background: radial-gradient(circle, #8b5cf6 0%, rgba(139,92,246,0) 68%); animation: dshmAurora 9s ease-in-out infinite; }
      .dshm-dash-hero::after { right: -90px; bottom: -230px; background: radial-gradient(circle, #06b6d4 0%, rgba(6,182,212,0) 68%); animation: dshmAurora 11s ease-in-out -3s infinite reverse; }
      .dshm-dash-hero-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
      .dshm-dash-kicker { display: inline-flex; align-items: center; gap: 7px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: rgba(224,231,255,.72); }
      .dshm-dash-live { width: 8px; height: 8px; border-radius: 999px; background: #34d399; box-shadow: 0 0 0 4px rgba(52,211,153,.16), 0 0 16px rgba(52,211,153,.9); animation: dshmPulse 2.2s ease-in-out infinite; }
      .dshm-dash-title { margin: 8px 0 4px; font-size: 24px; line-height: 1.2; font-weight: 750; letter-spacing: -.01em; background: linear-gradient(110deg, #f5f3ff 5%, #c4b5fd 38%, #67e8f9 72%, #6ee7b7 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
      .dshm-dash-sub { margin: 0; max-width: 680px; font-size: 13px; line-height: 1.6; color: rgba(226,232,240,.72); }
      .dshm-dash-refresh { display: inline-flex; align-items: center; gap: 7px; padding: 8px 13px; border-radius: 999px; border: 1px solid rgba(165,180,252,.45); background: rgba(129,140,248,.16); color: #eef2ff; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
      .dshm-dash-refresh:hover:not(:disabled) { transform: translateY(-1px); border-color: rgba(103,232,249,.7); box-shadow: 0 8px 24px rgba(56,189,248,.18); }
      .dshm-dash-refresh:disabled { opacity: .62; cursor: progress; }
      .dshm-dash-refresh-icon { display: inline-block; font-size: 14px; line-height: 1; }
      .dshm-dash-refresh.is-loading .dshm-dash-refresh-icon { animation: dshmSpin .8s linear infinite; }
      .dshm-dash-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 18px; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(148,163,184,.26); background: rgba(15,23,42,.28); }
      .dshm-dash-workspace-label { font-size: 12px; font-weight: 650; color: rgba(226,232,240,.82); white-space: nowrap; }
      .dshm-dash-select { width: auto !important; min-width: 220px; max-width: 100%; flex: 1 1 260px; padding: 8px 11px !important; border-radius: 10px !important; border: 1px solid rgba(148,163,184,.42) !important; background: var(--dsw-alias-bg-layer-3, Canvas) !important; color: var(--dsw-alias-label-primary, CanvasText) !important; font: inherit; font-size: 13px; outline: none; transition: border-color .2s ease, box-shadow .2s ease; }
      .dshm-dash-select:focus { border-color: rgba(103,232,249,.8) !important; box-shadow: 0 0 0 3px rgba(34,211,238,.13); }
      .dshm-dash-meta { margin-left: auto; font-size: 11.5px; line-height: 1.55; color: rgba(203,213,225,.70); text-align: right; }
      .dshm-dash-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
      .dshm-dash-stat { position: relative; overflow: hidden; border-radius: 13px; padding: 13px 14px; border: 1px solid rgba(148,163,184,.22); background: linear-gradient(145deg, rgba(99,102,241,.16), rgba(15,23,42,.30)); animation: dshmRise .5s ease-out both; transition: transform .2s ease, border-color .2s ease; }
      .dshm-dash-stat:nth-child(2) { animation-delay: .05s; }
      .dshm-dash-stat:nth-child(3) { animation-delay: .1s; }
      .dshm-dash-stat:nth-child(4) { animation-delay: .15s; }
      .dshm-dash-stat:hover { transform: translateY(-2px); border-color: rgba(165,180,252,.5); }
      .dshm-dash-stat::after { content: ''; position: absolute; right: -22px; top: -26px; width: 86px; height: 86px; border-radius: 999px; background: radial-gradient(circle, var(--dshm-accent, #7c8cff), transparent 68%); opacity: .32; pointer-events: none; }
      .dshm-dash-stat--violet { --dshm-accent: #8b5cf6; }
      .dshm-dash-stat--cyan { --dshm-accent: #22d3ee; }
      .dshm-dash-stat--emerald { --dshm-accent: #34d399; }
      .dshm-dash-stat--amber { --dshm-accent: #fbbf24; }
      .dshm-dash-stat-value { position: relative; z-index: 1; font-size: 24px; line-height: 1.15; font-weight: 760; color: #f8fafc; }
      .dshm-dash-stat-label { position: relative; z-index: 1; margin-top: 4px; font-size: 11.5px; color: rgba(203,213,225,.72); }
      .dshm-dash-grid { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(260px, .8fr); gap: 14px; margin-top: 14px; align-items: start; }
      @media (max-width: 820px) { .dshm-dash-grid { grid-template-columns: 1fr; } .dshm-dash-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .dshm-dash-panel { border-radius: 16px; border: 1px solid rgba(148,163,184,.24); background: linear-gradient(160deg, rgba(30,41,59,.52), rgba(2,6,23,.42)); box-shadow: 0 12px 34px rgba(0,0,0,.16), inset 0 1px 0 rgba(255,255,255,.05); padding: 16px; animation: dshmRise .55s ease-out both; }
      .dshm-dash-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
      .dshm-dash-panel-title { margin: 0; font-size: 14px; font-weight: 680; color: #eef2ff; }
      .dshm-dash-project { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
      .dshm-dash-project-name { font-size: 15px; font-weight: 700; color: #f1f5f9; }
      .dshm-dash-project-path { width: 100%; font-size: 11.5px; color: rgba(148,163,184,.8); overflow-wrap: anywhere; }
      .dshm-dash-chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-size: 11px; line-height: 1.6; border: 1px solid rgba(148,163,184,.3); background: rgba(148,163,184,.1); color: rgba(226,232,240,.85); white-space: nowrap; }
      .dshm-dash-chip--pinned { border-color: rgba(251,191,36,.45); background: rgba(251,191,36,.12); color: #fde68a; }
      .dshm-dash-chart-wrap { position: relative; margin-top: 6px; }
      .dshm-dash-chart { display: block; width: 100%; height: auto; overflow: visible; cursor: crosshair; margin-top: 4px; border-radius: 12px; background: radial-gradient(circle at 18% 8%, rgba(99,102,241,.12), transparent 46%), linear-gradient(180deg, rgba(15,23,42,.18), rgba(2,6,23,.6)); }
      .dshm-dash-curve-line { fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1400; stroke-dashoffset: 0; animation: dshmDraw 1.8s cubic-bezier(.2,.8,.2,1) both; }
      .dshm-dash-dot { transition: r .2s ease; animation: dshmFloat 4.5s ease-in-out infinite; }
      .dshm-dash-note { margin: 8px 0 0; font-size: 11.5px; line-height: 1.55; color: rgba(148,163,184,.86); }
      .dshm-dash-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 10px; font-size: 11.5px; color: rgba(203,213,225,.8); }
      .dshm-dash-legend-item { display: inline-flex; align-items: center; gap: 6px; }
      .dshm-dash-legend-dot { width: 8px; height: 8px; border-radius: 999px; box-shadow: 0 0 8px currentColor; }
      .dshm-dash-list-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
      .dshm-dash-memory { position: relative; overflow: hidden; margin-top: 8px; padding: 11px 12px 10px 15px; border-radius: 12px; border: 1px solid rgba(148,163,184,.2); background: linear-gradient(120deg, rgba(30,41,59,.46), rgba(15,23,42,.34)); transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease; animation: dshmRise .45s ease-out both; }
      .dshm-dash-memory::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--dshm-accent, #7c8cff); box-shadow: 0 0 16px var(--dshm-accent, #7c8cff); }
      .dshm-dash-memory:hover { transform: translateX(2px); border-color: rgba(165,180,252,.48); box-shadow: 0 8px 22px rgba(15,23,42,.24); }
      .dshm-dash-memory-title-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .dshm-dash-memory-title { font-size: 13.5px; font-weight: 660; color: #f1f5f9; overflow-wrap: anywhere; }
      .dshm-dash-memory-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; font-size: 11.5px; color: rgba(148,163,184,.86); }
      .dshm-dash-meter { position: relative; height: 8px; margin-top: 8px; border-radius: 999px; background: rgba(71,85,105,.45); overflow: hidden; }
      .dshm-dash-meter-fill { position: relative; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--dshm-accent, #7c8cff), #67e8f9); box-shadow: 0 0 12px var(--dshm-accent, #7c8cff); transition: width .6s ease; overflow: hidden; }
      .dshm-dash-meter-fill::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 20%, rgba(255,255,255,.32) 50%, transparent 80%); background-size: 200% 100%; animation: dshmShimmer 2.6s linear infinite; }
      .dshm-dash-weight { font-weight: 700; color: #f8fafc; }
      .dshm-dash-empty { margin-top: 14px; padding: 28px 18px; text-align: center; border-radius: 16px; border: 1px dashed rgba(148,163,184,.35); background: rgba(30,41,59,.24); color: rgba(203,213,225,.78); font-size: 13px; }
      .dshm-dash-empty-icon { display: block; margin-bottom: 8px; font-size: 26px; opacity: .8; }
      .dshm-dash-tip { position: absolute; z-index: 3; pointer-events: none; min-width: 128px; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(165,180,252,.45); background: rgba(10,15,32,.92); box-shadow: 0 8px 24px rgba(0,0,0,.3); color: #eef2ff; font-size: 11.5px; line-height: 1.55; white-space: nowrap; }
      .dshm-dash-tip-time { color: #a5b4fc; }
      .dshm-dash-tip-weight { color: #67e8f9; font-weight: 700; }
      .dshm-dash-hover-line { stroke: rgba(165,180,252,.55); stroke-width: 1; stroke-dasharray: 3 3; pointer-events: none; }
      .dshm-dash-hover-dot { pointer-events: none; filter: drop-shadow(0 0 6px rgba(103,232,249,.9)); }
      @media (prefers-reduced-motion: reduce) { .dshm-dash, .dshm-dash * { animation: none !important; transition: none !important; } }
    `

    const NS = 'dsh-memory'
    const ENTRY_ID = 'dsh-memory'

    const dictionaries = {
      en: {
        nav: 'Memory',
        title: 'Workspace memory',
        subtitle: 'A local, persistent memory shared by sessions in the same DSH workspace. It never reads other agents\' memory files.',
        localNote: 'Memory is stored on this computer under DSH_HOME/storages/dsh-memory. It is only sent to a model or API when you explicitly enable semantic search.',
        boundaryNote: 'Only sessions created after this plugin was first installed can use memory. Sessions created earlier are intentionally ignored.',
        modelHeading: 'Memory model',
        modelNote: 'Automatic summaries use the current session’s model through DSH’s own LLM service. No API key needs to be configured here; manual saves do not call a model. Semantic search is off by default and configured below.',
        autoLabel: 'Automatically summarize new conversation',
        autoHint: 'Runs after each turn using the current session model. Changes apply to the next turn.',
        retentionHeading: 'Memory cycle and review',
        retentionHint: 'Memories start decaying from the moment they are written. The selected cycle is the full forgetting horizon: weight starts at 1 and reaches 0 at the end of the cycle, when the memory is archived automatically. Reviewing a memory moves its point back along the curve by the chosen fraction of the cycle. Pinned memories are never forgotten. Archived memories are hidden from assistant tools and the automatic memory index; they stay here for you to inspect, edit, restore, export or delete.',
        retentionCycleLabel: 'Memory cycle',
        retentionCycle7: '7 days',
        retentionCycle14: '14 days (default)',
        retentionCycle28: '28 days',
        retentionReviewLabel: 'Review rollback per hit',
        retentionReviewEighth: '1/8 of the cycle',
        retentionReviewQuarter: '1/4 of the cycle (default)',
        retentionReviewThird: '1/3 of the cycle',
        retentionReviewHint: 'A successful review moves the memory back along its curve by this fraction of the selected cycle. Reviews are memory_search hits returned to the assistant, memory_read calls, and memory_save updates; automatic prompt injection and settings-page browsing do not count.',
        embeddingHeading: 'Semantic search',
        embeddingNote: 'Off by default: when disabled, search only uses local keyword matching. When enabled, choose either the model currently selected in each session (through DSH, synced live) or a custom OpenAI-compatible embeddings API. With semantic search on, the query and candidate memory excerpts are sent to the selected model or API; with it off, nothing is sent.',
        semanticEnabledLabel: 'Enable semantic search',
        semanticEnabledHint: 'Default off. Save settings to apply changes; keyword search always remains available.',
        semanticModeLabel: 'Semantic search source',
        semanticModeSession: 'Current session model (synced live)',
        semanticModeCustom: 'Custom API model and endpoint',
        semanticSessionHint: 'Every memory search uses the model currently selected in that session through DSH. If you switch models mid-session, the next search immediately uses the new model without saving settings again. The query and candidate memory excerpts are sent to that model.',
        semanticCustomHint: 'Calls an OpenAI-compatible embeddings endpoint. Only the query and memory excerpts are sent there; the API key is stored in the DSH profile and never shown again.',
        wsSessionModelEnabled: 'Semantic search is on for conversations: memory_search uses the current session model (synced live). Search on this settings page still uses keywords.',
        wsEmbeddingIncomplete: 'Semantic search is on, but the custom API is not ready: {reason}',
        embBaseUrlLabel: 'Base URL',
        embBaseUrlHint: 'For example https://api.openai.com/v1. Requests are sent to {baseUrl}/embeddings.',
        embModelLabel: 'Embedding model',
        embModelHint: 'For example text-embedding-3-small.',
        embTimeoutLabel: 'Timeout (ms)',
        embTimeoutHint: '1000–120000 ms per request.',
        embKeyLabel: 'API key',
        embKeyPlaceholderNew: 'Enter an API key (optional)',
        embKeyPlaceholderConfigured: 'A key is saved; leave blank to keep it',
        embKeyHint: 'A saved key is never shown again. It is stored in the DSH profile configuration.',
        embClearKey: 'Clear saved API key',
        save: 'Save settings',
        saved: 'Settings saved.',
        saveFailed: 'The settings were not saved.',
        loadingSettings: 'Loading settings…',
        unavailable: 'These settings are unavailable in the current profile.',
        readOnly: 'These settings are read-only in this window.',
        errTimeout: 'The semantic-search timeout must be between 1000 and 120000 ms.',
        errBaseUrl: 'The custom embedding API address must start with http:// or https://.',
        errModel: 'Enter an embedding model for the custom API.',

        memoryHeading: 'Browse workspace memories',
        memoryNote: 'Pick a workspace to browse, search, edit, archive, export and import its memories. Only workspaces known to this DSH profile and workspaces that already have memory stored locally are listed.',
        refresh: 'Refresh',
        loadingWorkspaces: 'Loading workspaces…',
        workspacesLabel: 'Workspace',
        noWorkspaces: 'No DSH workspace is available yet. Create or open a workspace first.',
        selectWorkspace: 'Select a workspace',
        wsCounts: '{active} active · {archived} archived · {pinned} pinned',
        detachedBadge: 'Not open in this profile',
        wsEmbeddingReady: 'Semantic search ready (custom API): {model}',
        wsEmbeddingDisabled: 'Semantic search is off; keyword search is used.',
        stateLabel: 'State',
        stateAll: 'All',
        stateActive: 'Active',
        stateArchived: 'Archived',
        typeLabel: 'Type',
        typeAll: 'All types',
        typeProject: 'Project',
        typeReference: 'Reference',
        typeFeedback: 'Feedback',
        searchPlaceholder: 'Search this workspace…',
        searchButton: 'Search',
        clearSearch: 'Clear',
        semanticToggle: 'Use semantic search (custom API)',
        listHeading: 'Memories ({total})',
        listLoading: 'Loading memories…',
        listEmpty: 'No memories in this workspace yet.',
        listNoResult: 'No memories match the current search and filters.',
        selectAll: 'Select all in list',
        selectedCount: '{count} selected',
        batchHint: '{count} selected — check memories in the list to act on them together.',
        batchGroupLabel: 'Batch memory actions',
        batchArchive: 'Archive selected ({count})',
        batchRestore: 'Restore selected ({count})',
        batchPin: 'Pin selected ({count})',
        batchUnpin: 'Unpin selected ({count})',
        batchExport: 'Save selected to file ({count})',
        batchDelete: 'Delete selected ({count})',
        confirmDeleteBatch: 'Delete the {count} selected memories permanently? They will disappear from assistant search and cannot be recalled again. This cannot be undone.',
        batchDeleted: 'Deleted memories: {count}. They are no longer available to assistant search.',
        batchArchived: 'Archived memories: {count}. They are hidden from assistant search; restore them here anytime.',
        batchRestored: 'Restored memories: {count}.',
        batchPinned: 'Pinned memories: {count}.',
        batchUnpinned: 'Unpinned memories: {count}.',
        batchFailed: 'Completed {ok}; {failed} failed: {reason}',
        pinnedBadge: 'Pinned',
        archivedBadge: 'Archived',
        newMemory: 'New memory',
        closeEditor: 'Close',
        detailHeadingNew: 'New memory',
        detailHeading: 'Memory details',
        titleField: 'Title',
        descriptionField: 'Description',
        descriptionHint: 'Optional; derived from the content when left blank.',
        typeField: 'Type',
        tagsField: 'Tags',
        tagsHint: 'Separate tags with commas.',
        contentField: 'Content',
        contentHint: 'Markdown is supported.',
        pinnedField: 'Pin this memory',
        pinnedHint: 'Pinned memories are never archived automatically.',
        editArchivedNote: 'This memory is archived and hidden from assistant search. Saving edits restores it to the active tier.',
        saveMemory: 'Save memory',
        saving: 'Saving…',
        working: 'Working…',
        deleteMemory: 'Delete',
        archiveMemory: 'Archive',
        restoreMemory: 'Restore',
        confirmDelete: 'Delete this memory permanently? It will disappear from assistant search and cannot be recalled again. This cannot be undone.',
        memorySaved: 'Memory saved.',
        memoryCreated: 'Memory created.',
        memoryDeleted: 'Memory deleted. It is no longer available to assistant search.',
        memoryArchived: 'Memory archived. It is now hidden from assistant search; restore it here anytime.',
        memoryRestored: 'Memory restored.',
        editorEmpty: 'Select a memory from the list, or create a new one.',
        detailLoading: 'Loading memory…',

        transferHeading: 'Copy memories to another machine',
        transferNote: 'Exports are plain JSON files containing the full text of the selected memories. Keep them private. On another machine with this plugin, open the same settings page, choose a workspace and import the file.',
        exportTitle: 'Export selected memories',
        exportPathLabel: 'Save to (file or folder path)',
        exportPathHint: 'Leave blank to use the timestamped default under DSH_HOME/storages/dsh-memory/exports. Relative paths resolve against your home folder.',
        exportPathPlaceholder: 'Default: {path}',
        exportSelected: 'Export selected ({count})',
        exporting: 'Exporting…',
        exportedNotice: 'Exported {count} memory(ies) to: {path}',
        importTitle: 'Import an export file',
        importNote: 'Conflicts (same id or same title) are skipped or overwritten as you choose. Imported active memories start at full forgetting weight; imported archived memories stay archived.',
        importFileLabel: 'Export file (.json)',
        importFileNote: 'Choose a file exported by dsh-memory. Nothing is uploaded.',
        conflictLabel: 'On conflicts',
        conflictSkip: 'Keep existing memories (skip)',
        conflictOverwrite: 'Overwrite existing memories',
        importButton: 'Import into this workspace',
        importing: 'Importing…',
        importNotice: 'Import finished: {imported} added, {updated} updated, {skipped} skipped, {archived} archived.',
        noFileSelected: 'Choose an export file first.',
        importFileReadFailed: 'The selected file could not be read.',
        errFileTooBig: 'The selected file is larger than 32 MB.',
        dashboardOpen: 'Memory dashboard',
        dashboardBack: 'Back to settings',
        dashboardTitle: 'Memory dashboard',
        dashboardSubtitle: 'Choose a workspace first, then inspect its active memories and forgetting curve. Each dot is one active memory; pinned memories stay at 100% weight. The dashboard is read-only and never counts as a review.',
        dashboardWorkspaceLabel: 'Workspace',
        dashboardWorkspaceSelect: 'Select a workspace…',
        dashboardEmptyPrompt: 'Select a workspace above to view its forgetting curve and active memories.',
        dashboardSummaryArchived: 'Archived',
        dashboardNoWorkspaces: 'No DSH workspace is available yet.',
        dashboardLive: 'Live curve',
        dashboardHoverTime: 'Time {time}',
        dashboardHoverWeight: 'Weight {percent}%',
        dashboardLoading: 'Loading dashboard…',
        dashboardRefresh: 'Refresh',
        dashboardUpdated: 'Updated {time}',
        dashboardSummaryProjects: 'Projects with memory',
        dashboardSummaryActive: 'Active memories',
        dashboardSummaryPinned: 'Pinned',
        dashboardSummaryAverage: 'Average decaying weight',
        dashboardCounts: 'Active {active} · Archived {archived} · Pinned {pinned} · Average decaying weight {avg}',
        dashboardNoProjects: 'No workspaces with memory data yet.',
        dashboardNoMemories: 'No active memories in this project.',
        dashboardCurveHeading: 'Forgetting curve',
        dashboardCurveNote: 'Weight descends from 100% at write time to 0 at the end of the cycle; each colored dot marks one memory.',
        dashboardCurveStart: 'write',
        dashboardCurveEnd: 'cycle end',
        dashboardListHeading: 'Active memories ({count})',
        dashboardPinned: 'Pinned · never forgotten',
        dashboardRemaining: '{remaining} left',
        dashboardWeight: 'Weight {percent}%',
        dashboardArchivedNote: '{count} archived memories are not plotted on the curve.',
        dashboardCycleLegend: 'Cycle {days} days · review rollback {fraction}',
        dashboardVerificationLegend: 'Temporary verification cycle {seconds} seconds · review rollback {fraction}',
        retentionVerificationActive: 'Temporary verification is active: the effective forgetting cycle is {seconds} seconds (configured in the plugin profile; 0 disables it).',
        dashboardLoadFailed: 'Could not load the dashboard.',
        unitDay: 'd',
        unitHour: 'h',
        unitMinute: 'm',
        unitSecond: 's',
      },
      zh: {
        nav: '记忆',
        title: '工作区记忆',
        subtitle: '同一 DSH 工作区内的会话共享的本地持久记忆。不会读取其他 agent 的记忆文件。',
        localNote: '记忆保存在这台电脑的 DSH_HOME/storages/dsh-memory 下。只有你明确开启语义检索后，相关记忆文本和搜索词才会发送给所选模型或接口。',
        boundaryNote: '只有首次安装本插件之后创建的会话才能使用记忆；更早创建的会话会被明确忽略。',
        modelHeading: '记忆模型',
        modelNote: '自动摘要通过 DSH 的模型服务使用当前会话的模型，这里不需要填写 API Key；手动保存不调用模型。语义检索默认关闭，可在下方按需开启。',
        autoLabel: '自动总结新对话',
        autoHint: '每轮对话结束后用当前会话的模型自动总结，修改在下一轮生效。',
        retentionHeading: '记忆周期与复习',
        retentionHint: '记忆从写入那一刻开始衰减。所选周期就是完整遗忘期限：权重从 1 开始，到周期结束时降为 0，记忆会自动移入归档区。复习会把该记忆在曲线上的位置往回移动所选周期的一个比例。固定记忆永不被自动遗忘。归档记忆不会提供给助手的记忆工具，也不会进入自动记忆索引；它们仍保留在设置页中，供你查看、编辑、恢复、导出或删除。',
        retentionCycleLabel: '记忆周期',
        retentionCycle7: '7 天',
        retentionCycle14: '14 天（默认）',
        retentionCycle28: '28 天',
        retentionReviewLabel: '每次复习的回拨幅度',
        retentionReviewEighth: '1/8 个周期',
        retentionReviewQuarter: '1/4 个周期（默认）',
        retentionReviewThird: '1/3 个周期',
        retentionReviewHint: '成功复习会把记忆沿曲线往回移动所选周期的一个比例。计入复习的操作是：memory_search 最终返回给助手的命中、成功 memory_read，以及 memory_save 更新；系统提示自动注入和设置页浏览搜索不计入复习。',
        embeddingHeading: '语义检索',
        embeddingNote: '默认关闭；关闭时只使用本地关键词检索。开启后可选择“当前会话模型”（通过 DSH 调用并实时同步模型切换）或“自定义 API 模型与接口”（OpenAI 兼容的 Embeddings 服务）。开启后，搜索词和候选记忆片段会发送给所选模型或接口；关闭后不会发送。',
        semanticEnabledLabel: '启用语义检索',
        semanticEnabledHint: '默认关闭。修改后需保存设置生效；关键词检索始终可用。',
        semanticModeLabel: '语义检索来源',
        semanticModeSession: '当前会话模型（实时同步）',
        semanticModeCustom: '自定义 API 模型与接口',
        semanticSessionHint: '每次记忆检索都会通过 DSH 读取该会话当前选中的模型；会话中途更换模型后，下一次搜索立即使用新模型，无需重新保存设置。搜索词和候选记忆片段会发送给该模型。',
        semanticCustomHint: '调用 OpenAI 兼容的 Embeddings 接口，只会把搜索词和记忆片段发送到该接口；API Key 保存在 DSH 配置中且不会回显。',
        wsSessionModelEnabled: '语义检索已对对话开启：memory_search 使用当前会话模型（实时同步）。本设置页的浏览搜索仍使用关键词。',
        wsEmbeddingIncomplete: '语义检索已开启，但自定义 API 尚未配置完整：{reason}',
        embBaseUrlLabel: '接口地址（Base URL）',
        embBaseUrlHint: '例如 https://api.openai.com/v1，请求会发往 {baseUrl}/embeddings。',
        embModelLabel: 'Embedding 模型',
        embModelHint: '例如 text-embedding-3-small。',
        embTimeoutLabel: '超时时间（毫秒）',
        embTimeoutHint: '每次请求 1000–120000 毫秒。',
        embKeyLabel: 'API Key',
        embKeyPlaceholderNew: '输入 API Key（可选）',
        embKeyPlaceholderConfigured: '已保存 Key，留空表示保持不变',
        embKeyHint: '已保存的 Key 不会回显，仅保存在 DSH 的配置文件中。',
        embClearKey: '清除已保存的 API Key',
        save: '保存设置',
        saved: '设置已保存。',
        saveFailed: '设置未能保存。',
        loadingSettings: '正在读取设置…',
        unavailable: '当前配置中无法使用这些设置。',
        readOnly: '当前窗口中的设置为只读。',
        errTimeout: '语义检索超时时间必须在 1000 到 120000 毫秒之间。',
        errBaseUrl: '自定义 Embedding 接口地址必须以 http:// 或 https:// 开头。',
        errModel: '请填写自定义 API 使用的 Embedding 模型。',

        memoryHeading: '浏览工作区记忆',
        memoryNote: '选择一个工作区来浏览、搜索、编辑、归档、导出和导入它的记忆。这里只显示当前 DSH 配置已知的工作区，以及本机已有记忆数据的工作区。',
        refresh: '刷新',
        loadingWorkspaces: '正在读取工作区…',
        workspacesLabel: '工作区',
        noWorkspaces: '还没有可用的 DSH 工作区，请先创建或打开一个工作区。',
        selectWorkspace: '请选择工作区',
        wsCounts: '活跃 {active} · 已归档 {archived} · 固定 {pinned}',
        detachedBadge: '当前配置未打开',
        wsEmbeddingReady: '语义检索已就绪（自定义 API）：{model}',
        wsEmbeddingDisabled: '语义检索未启用，当前使用关键词检索。',
        stateLabel: '状态',
        stateAll: '全部',
        stateActive: '活跃',
        stateArchived: '已归档',
        typeLabel: '类型',
        typeAll: '全部类型',
        typeProject: '项目',
        typeReference: '参考',
        typeFeedback: '反馈',
        searchPlaceholder: '搜索此工作区的记忆…',
        searchButton: '搜索',
        clearSearch: '清除',
        semanticToggle: '使用语义检索（自定义 API）',
        listHeading: '记忆列表（{total}）',
        listLoading: '正在读取记忆…',
        listEmpty: '这个工作区还没有记忆。',
        listNoResult: '没有符合当前搜索和筛选条件的记忆。',
        selectAll: '全选当前列表',
        selectedCount: '已选 {count} 条',
        batchHint: '已选 {count} 条——勾选列表中的记忆即可批量操作。',
        batchGroupLabel: '批量记忆操作',
        batchArchive: '归档所选（{count}）',
        batchRestore: '恢复所选（{count}）',
        batchPin: '固定所选（{count}）',
        batchUnpin: '取消固定所选（{count}）',
        batchExport: '保存所选到文件（{count}）',
        batchDelete: '删除所选（{count}）',
        confirmDeleteBatch: '确定永久删除所选的 {count} 条记忆吗？删除后助手将无法再检索或回忆它们，此操作无法撤销。',
        batchDeleted: '已删除 {count} 条记忆，助手将无法再检索或回忆它们。',
        batchArchived: '已归档 {count} 条记忆。助手已无法检索到它们；可在此处随时恢复或删除。',
        batchRestored: '已恢复 {count} 条记忆。',
        batchPinned: '已固定 {count} 条记忆。',
        batchUnpinned: '已取消固定 {count} 条记忆。',
        batchFailed: '已完成 {ok} 条，{failed} 条失败：{reason}',
        pinnedBadge: '已固定',
        archivedBadge: '已归档',
        newMemory: '新建记忆',
        closeEditor: '关闭',
        detailHeadingNew: '新建记忆',
        detailHeading: '记忆详情',
        titleField: '标题',
        descriptionField: '描述',
        descriptionHint: '可选；留空时根据正文自动生成。',
        typeField: '类型',
        tagsField: '标签',
        tagsHint: '多个标签用逗号分隔。',
        contentField: '正文',
        contentHint: '支持 Markdown。',
        pinnedField: '固定这条记忆',
        pinnedHint: '固定的记忆不会被自动归档。',
        editArchivedNote: '这条记忆已归档，不会提供给助手的记忆检索。保存修改会把它恢复到活跃区。',
        saveMemory: '保存记忆',
        saving: '正在保存…',
        working: '处理中…',
        deleteMemory: '删除',
        archiveMemory: '归档',
        restoreMemory: '恢复',
        confirmDelete: '确定永久删除这条记忆吗？删除后助手将无法再检索或回忆它，此操作无法撤销。',
        memorySaved: '记忆已保存。',
        memoryCreated: '记忆已创建。',
        memoryDeleted: '记忆已删除，助手将无法再检索或回忆它。',
        memoryArchived: '记忆已归档。助手已无法检索到它；可在此处随时恢复或删除。',
        memoryRestored: '记忆已恢复。',
        editorEmpty: '从左侧列表选择一条记忆，或新建一条。',
        detailLoading: '正在读取记忆…',

        transferHeading: '把记忆复制到另一台机器',
        transferNote: '导出文件是纯 JSON，包含所选记忆的完整正文，请妥善保管。在另一台装有本插件的机器上打开同一设置页面，选择工作区后导入该文件即可。',
        exportTitle: '导出所选记忆',
        exportPathLabel: '导出到（文件或文件夹路径）',
        exportPathHint: '留空则使用 DSH_HOME/storages/dsh-memory/exports 下带时间戳的默认路径；相对路径相对于用户主目录解析。',
        exportPathPlaceholder: '默认：{path}',
        exportSelected: '导出所选（{count}）',
        exporting: '正在导出…',
        exportedNotice: '已导出 {count} 条记忆到：{path}',
        importTitle: '导入导出文件',
        importNote: '遇到冲突（相同 ID 或相同标题）时按你的选择跳过或覆盖。导入的活跃记忆从满权重开始计时；导入的归档记忆保持归档。',
        importFileLabel: '导出文件（.json）',
        importFileNote: '选择由 dsh-memory 导出的文件，文件内容不会上传到网络。',
        conflictLabel: '冲突处理',
        conflictSkip: '保留现有记忆（跳过）',
        conflictOverwrite: '覆盖现有记忆',
        importButton: '导入到当前工作区',
        importing: '正在导入…',
        importNotice: '导入完成：新增 {imported} 条，更新 {updated} 条，跳过 {skipped} 条，归档 {archived} 条。',
        noFileSelected: '请先选择导出文件。',
        importFileReadFailed: '读取所选文件失败。',
        errFileTooBig: '所选文件超过 32 MB。',
        dashboardOpen: '记忆仪表盘',
        dashboardBack: '返回设置',
        dashboardTitle: '记忆仪表盘',
        dashboardSubtitle: '先选择一个工作区，再查看该工作区的活跃记忆与遗忘曲线。每个点代表一条活跃记忆；固定记忆始终保持 100% 权重。仪表盘只读，不会算作复习。',
        dashboardWorkspaceLabel: '工作区',
        dashboardWorkspaceSelect: '请选择工作区…',
        dashboardEmptyPrompt: '先在上方选择一个工作区，再查看它的遗忘曲线和活跃记忆。',
        dashboardSummaryArchived: '已归档',
        dashboardNoWorkspaces: '暂无可选的 DSH 工作区。',
        dashboardLive: '实时曲线',
        dashboardHoverTime: '时间坐标：{time}',
        dashboardHoverWeight: '权重坐标：{percent}%',
        dashboardLoading: '正在加载仪表盘…',
        dashboardRefresh: '刷新仪表盘',
        dashboardUpdated: '更新于 {time}',
        dashboardSummaryProjects: '有记忆的项目',
        dashboardSummaryActive: '活跃记忆',
        dashboardSummaryPinned: '固定记忆',
        dashboardSummaryAverage: '衰减记忆平均权重',
        dashboardCounts: '活跃 {active} · 已归档 {archived} · 固定 {pinned} · 衰减记忆平均权重 {avg}',
        dashboardNoProjects: '还没有包含记忆数据的工作区。',
        dashboardNoMemories: '这个项目暂无活跃记忆。',
        dashboardCurveHeading: '遗忘曲线',
        dashboardCurveNote: '权重从写入时的 100% 随周期下降到周期结束的 0%；彩色圆点代表各条记忆。',
        dashboardCurveStart: '写入',
        dashboardCurveEnd: '周期结束',
        dashboardListHeading: '活跃记忆（{count}）',
        dashboardPinned: '已固定 · 永不遗忘',
        dashboardRemaining: '剩余 {remaining}',
        dashboardWeight: '权重 {percent}%',
        dashboardArchivedNote: '已归档 {count} 条记忆，不在曲线上显示。',
        dashboardCycleLegend: '周期 {days} 天 · 每次复习回拨 {fraction} 个周期',
        dashboardVerificationLegend: '临时验证周期 {seconds} 秒 · 每次复习回拨 {fraction} 个周期',
        retentionVerificationActive: '当前启用了临时验证：实际遗忘周期为 {seconds} 秒（在插件配置中设置；设为 0 可关闭）。',
        dashboardLoadFailed: '无法加载仪表盘。',
        unitDay: '天',
        unitHour: '小时',
        unitMinute: '分',
        unitSecond: '秒',
      },
    }

    async function requestJson(path, { method = 'GET', body } = {}) {
      const init = {
        method,
        credentials: 'same-origin',
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }
      let response
      try {
        response = await fetch(API_PREFIX + path, init)
      } catch (caught) {
        const error = new Error(caught?.message || 'network request failed')
        error.code = 'NETWORK_ERROR'
        throw error
      }
      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }
      if (!response.ok || !data || data.ok === false) {
        const error = new Error(data?.error?.message || `HTTP ${response.status}`)
        error.code = data?.error?.code || 'HTTP_ERROR'
        error.status = response.status
        throw error
      }
      return data
    }

    function emptyDraft() {
      return { title: '', description: '', type: 'project', tags: '', content: '', pinned: false }
    }

    function draftFromMemory(memory) {
      return {
        title: memory.title || '',
        description: memory.description || '',
        type: memory.type || 'project',
        tags: Array.isArray(memory.tags) ? memory.tags.join(', ') : '',
        content: memory.content || '',
        pinned: memory.pinned === true,
      }
    }

    function parseTags(text) {
      return String(text || '')
        .split(/[,，\n]/)
        .map(tag => tag.trim())
        .filter(Boolean)
    }

    function formatTime(value) {
      const ms = Date.parse(value)
      if (!Number.isFinite(ms)) return value || ''
      return new Date(ms).toLocaleString()
    }

    function formatBytes(value) {
      if (!Number.isFinite(value)) return ''
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
      return `${(value / (1024 * 1024)).toFixed(1)} MB`
    }

    function readFileText(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(reader.error || new Error('read failed'))
        reader.readAsText(file)
      })
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries))
        const t = ctx.locale.bind(NS)
        const form = ctx.configForms.get(ENTRY_ID)

        function tf(key, vars) {
          const template = String(t(key))
          return template.replace(/\{(\w+)\}/g, (match, name) => (
            vars && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : match
          ))
        }

        function MemorySettings() {
          const [snapshot, setSnapshot] = useState(() => (form && typeof form.getSnapshot === 'function')
            ? (form.getSnapshot() || { status: 'unavailable' })
            : { status: 'unavailable' })
          const [settings, setSettings] = useState({
            autoSummarize: true,
            memoryCycleDays: DEFAULT_MEMORY_CYCLE_DAYS,
            reviewBackFraction: DEFAULT_REVIEW_BACK,
            semanticSearchEnabled: false,
            semanticSearchMode: 'session-model',
            embeddingProvider: 'none',
            embeddingBaseUrl: '',
            embeddingModel: '',
            embeddingTimeoutMs: DEFAULT_TIMEOUT_MS,
          })
          const [apiKey, setApiKey] = useState('')
          const [apiKeyConfigured, setApiKeyConfigured] = useState(false)
          const [clearApiKey, setClearApiKey] = useState(false)
          const [saving, setSaving] = useState(false)
          const [settingsNotice, setSettingsNotice] = useState('')
          const [settingsError, setSettingsError] = useState('')

          const [workspaces, setWorkspaces] = useState([])
          const [workspaceId, setWorkspaceId] = useState('')
          const [wsLoading, setWsLoading] = useState(true)
          const [wsError, setWsError] = useState('')
          const [apiMeta, setApiMeta] = useState({ retention: {}, embedding: null, semantic: null })
          const [view, setView] = useState('settings')
          const [dashboard, setDashboard] = useState(null)
          const [dashboardLoading, setDashboardLoading] = useState(false)
          const [dashboardError, setDashboardError] = useState('')
          const [dashboardTick, setDashboardTick] = useState(0)
          const [dashboardWorkspaceId, setDashboardWorkspaceId] = useState('')
          const [curveHover, setCurveHover] = useState(null)

          const [stateFilter, setStateFilter] = useState('all')
          const [typeFilter, setTypeFilter] = useState('all')
          const [queryInput, setQueryInput] = useState('')
          const [query, setQuery] = useState('')
          const [semantic, setSemantic] = useState(true)
          const [requestTick, setRequestTick] = useState(0)
          const [listMemories, setListMemories] = useState([])
          const [listInfo, setListInfo] = useState({ mode: 'list', total: 0, semantic: null, stats: null })
          const [listLoading, setListLoading] = useState(false)
          const [listLoaded, setListLoaded] = useState(false)
          const [listError, setListError] = useState('')
          const [selected, setSelected] = useState(() => new Set())

          const [detail, setDetail] = useState(null)
          const [isNew, setIsNew] = useState(false)
          const [draft, setDraft] = useState(emptyDraft)
          const [detailLoading, setDetailLoading] = useState(false)
          const [pendingDetailId, setPendingDetailId] = useState('')
          const [busyAction, setBusyAction] = useState('')

          const [exportPath, setExportPath] = useState('')
          const [importFile, setImportFile] = useState(null)
          const [importConflict, setImportConflict] = useState('skip')

          const workspaceRef = useRef(workspaceId)
          workspaceRef.current = workspaceId
          const wsLoadSeqRef = useRef(0)
          const detailRequestRef = useRef(0)
          const fileInputRef = useRef(null)

          useEffect(() => {
            if (!form || typeof form.subscribe !== 'function') return undefined
            return form.subscribe(() => setSnapshot(form.getSnapshot() || { status: 'unavailable' }))
          }, [])

          useEffect(() => {
            if (snapshot.status !== 'ready' || !snapshot.value) return
            const value = snapshot.value
            const cycle = Number(value.memoryCycleDays)
            const timeout = Number(value.embeddingTimeoutMs)
            setSettings({
              autoSummarize: value.autoSummarize !== false,
              memoryCycleDays: MEMORY_CYCLE_OPTIONS.includes(cycle) ? cycle : DEFAULT_MEMORY_CYCLE_DAYS,
              reviewBackFraction: normalizeReviewBack(value.reviewBackFraction),
              semanticSearchEnabled: value.semanticSearchEnabled === true,
              semanticSearchMode: value.semanticSearchMode === 'custom-api' ? 'custom-api' : 'session-model',
              embeddingProvider: value.embeddingProvider === 'openai-compatible' ? 'openai-compatible' : 'none',
              embeddingBaseUrl: String(value.embeddingBaseUrl ?? ''),
              embeddingModel: String(value.embeddingModel ?? ''),
              embeddingTimeoutMs: Number.isFinite(timeout) && timeout >= 1000 ? Math.trunc(timeout) : DEFAULT_TIMEOUT_MS,
            })
            // Secret fields are usually redacted when read back. Only a truthy
            // value proves a key exists; clearing it is handled after a save.
            if (value.embeddingApiKey) setApiKeyConfigured(true)
            setApiKey('')
            setClearApiKey(false)
          }, [snapshot.status, snapshot.revision])

          async function loadWorkspaces(preferredId) {
            const seq = ++wsLoadSeqRef.current
            setWsLoading(true)
            setWsError('')
            try {
              const data = await requestJson('/workspaces')
              if (seq !== wsLoadSeqRef.current) return
              const list = Array.isArray(data.workspaces) ? data.workspaces : []
              setWorkspaces(list)
              setDashboardWorkspaceId(previous => (previous && list.some(item => item.id === previous) ? previous : ''))
              setApiMeta({ retention: data.retention || {}, embedding: data.embedding || null, semantic: data.semantic || null })
              setWorkspaceId(previous => {
                // Keep the user's current selection if it still exists; a
                // refresh started in another workspace must not switch back.
                if (previous && list.some(item => item.id === previous)) return previous
                const wanted = preferredId !== undefined && preferredId !== null ? preferredId : previous
                if (wanted && list.some(item => item.id === wanted)) return wanted
                return list[0]?.id || ''
              })
            } catch (caught) {
              if (seq !== wsLoadSeqRef.current) return
              setWsError(caught?.message || t('saveFailed'))
            } finally {
              if (seq === wsLoadSeqRef.current) setWsLoading(false)
            }
          }

          useEffect(() => {
            void loadWorkspaces()
          }, [])

          useEffect(() => {
            if (view !== 'dashboard' || !dashboardWorkspaceId) {
              setDashboard(null)
              setDashboardLoading(false)
              setDashboardError('')
              return undefined
            }
            let cancelled = false
            setDashboardLoading(true)
            setDashboardError('')
            requestJson(`/dashboard?workspaceId=${encodeURIComponent(dashboardWorkspaceId)}`)
              .then(data => {
                if (cancelled) return
                setDashboard(data)
              })
              .catch(caught => {
                if (cancelled) return
                setDashboardError(caught?.message || t('dashboardLoadFailed'))
              })
              .finally(() => {
                if (!cancelled) setDashboardLoading(false)
              })
            return () => { cancelled = true }
          }, [view, dashboardTick, dashboardWorkspaceId])

          useEffect(() => {
            if (view !== 'dashboard' || !dashboardWorkspaceId) return undefined
            const timer = window.setInterval(() => setDashboardTick(value => value + 1), 15000)
            return () => window.clearInterval(timer)
          }, [view, dashboardWorkspaceId])

          // Switching workspaces resets per-workspace UI state.
          useEffect(() => {
            detailRequestRef.current += 1
            setDetail(null)
            setIsNew(false)
            setDraft(emptyDraft())
            setDetailLoading(false)
            setPendingDetailId('')
            setListMemories([])
            setListInfo({ mode: 'list', total: 0, semantic: null, stats: null })
            setListLoaded(false)
            setListLoading(false)
            setListError('')
            setSelected(new Set())
            setActionNotice('')
            setActionError('')
            setBatchNotice('')
            setBatchError('')
            setQueryInput('')
            setQuery('')
            setStateFilter('all')
            setTypeFilter('all')
            setExportPath('')
            setImportFile(null)
            setBusyAction('')
          }, [workspaceId])

          useEffect(() => {
            if (!workspaceId) {
              setListMemories([])
              setListInfo({ mode: 'list', total: 0, semantic: null, stats: null })
              setListLoading(false)
              setListLoaded(false)
              return undefined
            }
            let cancelled = false
            setListLoading(true)
            setListError('')
            const params = new URLSearchParams({ workspaceId, state: stateFilter })
            if (typeFilter !== 'all') params.set('type', typeFilter)
            if (query) {
              params.set('query', query)
              params.set('limit', '30')
              if (!semantic) params.set('semantic', '0')
            }
            requestJson(`/memories?${params.toString()}`)
              .then(data => {
                if (cancelled) return
                const memories = Array.isArray(data.memories) ? data.memories : []
                setListMemories(memories)
                setListInfo({
                  mode: data.mode || 'list',
                  total: Number.isFinite(data.total) ? data.total : memories.length,
                  semantic: data.semantic || null,
                  stats: data.stats || null,
                })
                const ids = new Set(memories.map(memory => memory.id))
                setSelected(previous => {
                  const next = new Set([...previous].filter(id => ids.has(id)))
                  return next.size === previous.size ? previous : next
                })
                setListLoaded(true)
              })
              .catch(caught => {
                if (cancelled) return
                setListError(caught?.message || t('listNoResult'))
                setListLoaded(true)
              })
              .finally(() => {
                if (!cancelled) setListLoading(false)
              })
            return () => { cancelled = true }
          }, [workspaceId, stateFilter, typeFilter, query, semantic, requestTick])

          const [actionNotice, setActionNotice] = useState('')
          const [actionError, setActionError] = useState('')
          const [batchNotice, setBatchNotice] = useState('')
          const [batchError, setBatchError] = useState('')

          function clearActionMessages() {
            setActionNotice('')
            setActionError('')
            setBatchNotice('')
            setBatchError('')
          }

          async function refreshMemoryData() {
            if (!workspaceId) return
            setRequestTick(value => value + 1)
            await loadWorkspaces(workspaceId)
          }

          const workspace = workspaces.find(item => item.id === workspaceId) || null
          const semanticMeta = apiMeta.semantic || null
          const semanticCustomReady = Boolean(semanticMeta && semanticMeta.enabled && semanticMeta.mode === 'custom-api' && semanticMeta.configured)

          async function saveSettings() {
            if (saving) return
            setSettingsNotice('')
            setSettingsError('')
            const cycle = MEMORY_CYCLE_OPTIONS.includes(Number(settings.memoryCycleDays))
              ? Number(settings.memoryCycleDays)
              : DEFAULT_MEMORY_CYCLE_DAYS
            const reviewBack = normalizeReviewBack(settings.reviewBackFraction)
            const timeout = Number(settings.embeddingTimeoutMs)
            if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 120000) {
              setSettingsError(t('errTimeout'))
              return
            }
            const baseUrl = String(settings.embeddingBaseUrl || '').trim()
            const semanticEnabled = Boolean(settings.semanticSearchEnabled)
            const semanticMode = settings.semanticSearchMode === 'custom-api' ? 'custom-api' : 'session-model'
            const customActive = semanticEnabled && semanticMode === 'custom-api'
            if (customActive && baseUrl && !/^https?:\/\//i.test(baseUrl)) {
              setSettingsError(t('errBaseUrl'))
              return
            }
            if (customActive && !String(settings.embeddingModel || '').trim()) {
              setSettingsError(t('errModel'))
              return
            }
            const provider = semanticMode === 'custom-api' || settings.embeddingProvider === 'openai-compatible'
              ? 'openai-compatible'
              : 'none'
            const changes = [
              { op: 'set', path: ['autoSummarize'], value: Boolean(settings.autoSummarize) },
              { op: 'set', path: ['memoryCycleDays'], value: cycle },
              { op: 'set', path: ['reviewBackFraction'], value: reviewBack },
              { op: 'set', path: ['semanticSearchEnabled'], value: semanticEnabled },
              { op: 'set', path: ['semanticSearchMode'], value: semanticMode },
              { op: 'set', path: ['embeddingProvider'], value: provider },
              { op: 'set', path: ['embeddingBaseUrl'], value: baseUrl },
              { op: 'set', path: ['embeddingModel'], value: String(settings.embeddingModel || '').trim() },
              { op: 'set', path: ['embeddingTimeoutMs'], value: timeout },
            ]
            const typedKey = apiKey.trim()
            const clearing = clearApiKey
            if (clearing) changes.push({ op: 'set', path: ['embeddingApiKey'], value: '' })
            else if (typedKey) changes.push({ op: 'set', path: ['embeddingApiKey'], value: typedKey })
            setSaving(true)
            try {
              const ok = await form.mutate(changes)
              if (ok) {
                setSettingsNotice(t('saved'))
                setApiKey('')
                setClearApiKey(false)
                if (clearing) setApiKeyConfigured(false)
                else if (typedKey) setApiKeyConfigured(true)
                await loadWorkspaces(workspaceId || undefined)
              } else {
                setSettingsError(t('saveFailed'))
              }
            } catch (caught) {
              setSettingsError(caught?.message || t('saveFailed'))
            } finally {
              setSaving(false)
            }
          }

          async function openMemory(id) {
            if (!workspaceId || busyAction) return
            const wsId = workspaceId
            const requestId = ++detailRequestRef.current
            clearActionMessages()
            setDetailLoading(true)
            setPendingDetailId(id)
            setIsNew(false)
            try {
              const params = new URLSearchParams({ workspaceId: wsId, id })
              const data = await requestJson(`/memory?${params.toString()}`)
              if (workspaceRef.current !== wsId || requestId !== detailRequestRef.current) return
              setDetail(data.memory)
              setDraft(draftFromMemory(data.memory))
              setPendingDetailId('')
            } catch (caught) {
              if (workspaceRef.current === wsId && requestId === detailRequestRef.current) {
                setActionError(caught?.message || String(caught))
                setPendingDetailId('')
              }
            } finally {
              if (workspaceRef.current === wsId && requestId === detailRequestRef.current) setDetailLoading(false)
            }
          }

          function startNew() {
            detailRequestRef.current += 1
            clearActionMessages()
            setDetail(null)
            setIsNew(true)
            setDraft(emptyDraft())
            setDetailLoading(false)
            setPendingDetailId('')
          }

          function closeEditor() {
            detailRequestRef.current += 1
            setDetail(null)
            setIsNew(false)
            setDraft(emptyDraft())
            setDetailLoading(false)
            setPendingDetailId('')
          }

          function setDraftField(key, value) {
            setDraft(previous => ({ ...previous, [key]: value }))
          }

          async function saveMemory() {
            if (!workspaceId || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            setBusyAction('save')
            const wasNew = isNew
            try {
              const payload = {
                title: draft.title,
                description: draft.description,
                type: draft.type,
                tags: parseTags(draft.tags),
                content: draft.content,
                pinned: Boolean(draft.pinned),
              }
              const data = wasNew
                ? await requestJson('/memory', { method: 'POST', body: { workspaceId: wsId, ...payload } })
                : await requestJson('/memory/update', {
                  method: 'POST',
                  body: { workspaceId: wsId, id: detail.id, patch: payload },
                })
              if (workspaceRef.current !== wsId) return
              setDetail(data.memory)
              setDraft(draftFromMemory(data.memory))
              setIsNew(false)
              setActionNotice(wasNew ? t('memoryCreated') : t('memorySaved'))
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function deleteMemory() {
            if (!workspaceId || !detail || busyAction) return
            const wsId = workspaceId
            let confirmed = false
            try {
              confirmed = window.confirm(t('confirmDelete'))
            } catch {
              confirmed = false
            }
            if (!confirmed) return
            clearActionMessages()
            setBusyAction('delete')
            const deletedId = detail.id
            try {
              await requestJson('/memory/delete', {
                method: 'POST',
                body: { workspaceId: wsId, id: deletedId, state: 'any' },
              })
              if (workspaceRef.current !== wsId) return
              setSelected(previous => {
                const next = new Set(previous)
                next.delete(deletedId)
                return next
              })
              closeEditor()
              setActionNotice(t('memoryDeleted'))
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function archiveMemory() {
            if (!workspaceId || !detail || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            setBusyAction('archive')
            try {
              const data = await requestJson('/memory/archive', {
                method: 'POST',
                body: { workspaceId: wsId, id: detail.id },
              })
              if (workspaceRef.current !== wsId) return
              setDetail(data.memory)
              setDraft(draftFromMemory(data.memory))
              setActionNotice(t('memoryArchived'))
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function restoreMemory() {
            if (!workspaceId || !detail || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            setBusyAction('restore')
            try {
              const data = await requestJson('/memory/restore', {
                method: 'POST',
                body: { workspaceId: wsId, id: detail.id },
              })
              if (workspaceRef.current !== wsId) return
              setDetail(data.memory)
              setDraft(draftFromMemory(data.memory))
              setActionNotice(t('memoryRestored'))
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          function toggleSelected(id) {
            setSelected(previous => {
              const next = new Set(previous)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })
          }

          function toggleSelectAll() {
            const ids = listMemories.map(memory => memory.id)
            setSelected(previous => {
              const allSelected = ids.length > 0 && ids.every(id => previous.has(id))
              const next = new Set(previous)
              if (allSelected) for (const id of ids) next.delete(id)
              else for (const id of ids) next.add(id)
              return next
            })
          }

          function applySearch() {
            setQuery(queryInput.trim())
            setRequestTick(value => value + 1)
          }

          function clearSearch() {
            setQueryInput('')
            setQuery('')
            setRequestTick(value => value + 1)
          }

          async function exportSelected() {
            if (!workspaceId || selected.size === 0 || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            setBusyAction('export')
            try {
              const data = await requestJson('/export', {
                method: 'POST',
                body: {
                  workspaceId: wsId,
                  ids: [...selected],
                  path: exportPath.trim() || undefined,
                },
              })
              if (workspaceRef.current !== wsId) return
              setActionNotice(tf('exportedNotice', { count: data.count, path: data.path }))
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function onImportFileChange(event) {
            const file = event.target.files && event.target.files[0]
            clearActionMessages()
            if (!file) {
              setImportFile(null)
              return
            }
            if (file.size > MAX_IMPORT_BYTES) {
              setImportFile(null)
              setActionError(t('errFileTooBig'))
              try { event.target.value = '' } catch {}
              return
            }
            try {
              const text = await readFileText(file)
              setImportFile({ name: file.name, size: file.size, text })
            } catch {
              setImportFile(null)
              setActionError(t('importFileReadFailed'))
              try { event.target.value = '' } catch {}
            }
          }

          async function importMemories() {
            if (!workspaceId || busyAction) return
            const wsId = workspaceId
            clearActionMessages()
            if (!importFile) {
              setActionError(t('noFileSelected'))
              return
            }
            setBusyAction('import')
            try {
              const data = await requestJson('/import', {
                method: 'POST',
                body: {
                  workspaceId: wsId,
                  bundleText: importFile.text,
                  conflict: importConflict,
                },
              })
              if (workspaceRef.current !== wsId) return
              setActionNotice(tf('importNotice', {
                imported: data.imported || 0,
                updated: data.updated || 0,
                skipped: data.skipped || 0,
                archived: data.archived || 0,
              }))
              setImportFile(null)
              try { if (fileInputRef.current) fileInputRef.current.value = '' } catch {}
              await refreshMemoryData()
            } catch (caught) {
              if (workspaceRef.current === wsId) setActionError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          async function runBatch(action) {
            if (!workspaceId || selected.size === 0 || busyAction) return
            const wsId = workspaceId
            const chosen = listMemories.filter(memory => selected.has(memory.id))
            const applicable = {
              archive: memory => memory.state !== 'archived',
              restore: memory => memory.state === 'archived',
              pin: memory => memory.pinned !== true,
              unpin: memory => memory.pinned === true,
              delete: () => true,
            }[action]
            if (!applicable) return
            const ids = chosen.filter(applicable).map(memory => memory.id)
            if (ids.length === 0) return
            if (action === 'delete') {
              let confirmed = false
              try {
                confirmed = window.confirm(tf('confirmDeleteBatch', { count: ids.length }))
              } catch {
                confirmed = false
              }
              if (!confirmed) return
            }
            clearActionMessages()
            setBusyAction(`batch:${action}`)
            try {
              const data = await requestJson('/memories/batch', {
                method: 'POST',
                body: { workspaceId: wsId, action, ids },
              })
              if (workspaceRef.current !== wsId) return
              const succeeded = Array.isArray(data.succeeded) ? data.succeeded : []
              const failed = Array.isArray(data.failed) ? data.failed : []
              const doneIds = new Set(succeeded)
              if (succeeded.length > 0) {
                setSelected(previous => {
                  const next = new Set([...previous].filter(id => !doneIds.has(id)))
                  return next.size === previous.size ? previous : next
                })
                const noticeKeys = {
                  delete: 'batchDeleted',
                  archive: 'batchArchived',
                  restore: 'batchRestored',
                  pin: 'batchPinned',
                  unpin: 'batchUnpinned',
                }
                setBatchNotice(tf(noticeKeys[action], { count: succeeded.length }))
                const updated = Array.isArray(data.updated) ? data.updated : []
                const updatedById = new Map(updated.map(item => [item.id, item]))
                const currentId = detail && detail.id
                if (action === 'delete') {
                  if (currentId && doneIds.has(currentId)) closeEditor()
                } else if (currentId && updatedById.has(currentId)) {
                  const patch = updatedById.get(currentId)
                  setDetail(previous => (previous && previous.id === patch.id ? { ...previous, ...patch } : previous))
                  if (action === 'pin' || action === 'unpin') {
                    setDraft(previous => ({ ...previous, pinned: patch.pinned === true }))
                  }
                }
                await refreshMemoryData()
                if (workspaceRef.current !== wsId) return
              }
              if (failed.length > 0) {
                const first = failed[0] || {}
                const reason = first.message || first.code || ''
                setBatchError(tf('batchFailed', { ok: succeeded.length, failed: failed.length, reason }))
              }
            } catch (caught) {
              if (workspaceRef.current === wsId) setBatchError(caught?.message || String(caught))
            } finally {
              if (workspaceRef.current === wsId) setBusyAction('')
            }
          }

          const s = styles
          const settingsReady = snapshot.status === 'ready'
          const settingsDisabled = saving || !settingsReady || snapshot.writable === false
          const customApiFields = settings.semanticSearchEnabled && settings.semanticSearchMode === 'custom-api'

          function typeLabel(type) {
            if (type === 'reference') return t('typeReference')
            if (type === 'feedback') return t('typeFeedback')
            return t('typeProject')
          }

          function workspaceLabel(item) {
            const name = item.title || item.path || item.id
            return item.title && item.path ? `${name} — ${item.path}` : name
          }

          function renderEditor() {
            if (!isNew && !detail) {
              return h('div', { style: s.note }, detailLoading ? t('detailLoading') : t('editorEmpty'))
            }
            const archived = !isNew && detail && detail.state === 'archived'
            const disabled = busyAction !== '' || detailLoading
            const busyLabel = key => (busyAction ? t('working') : t(key))
            return h('div', { style: s.columnWide },
              detailLoading && h('div', { style: s.note }, t('detailLoading')),
              h('div', { style: s.listHeader },
                h('h4', { style: s.subheading }, isNew ? t('detailHeadingNew') : t('detailHeading')),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                  !isNew && detail && h('span', { style: { ...s.badge, ...(archived ? {} : {}) } }, typeLabel(detail.type)),
                  isNew && h('button', {
                    type: 'button',
                    style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                    disabled,
                    onClick: closeEditor,
                  }, t('closeEditor')),
                ),
              ),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('titleField')),
                h('input', {
                  type: 'text',
                  value: draft.title,
                  disabled,
                  onChange: event => setDraftField('title', event.target.value),
                  style: s.input,
                }),
              ),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('descriptionField')),
                h('input', {
                  type: 'text',
                  value: draft.description,
                  disabled,
                  onChange: event => setDraftField('description', event.target.value),
                  style: s.input,
                }),
              ),
              h('div', { style: s.hint }, t('descriptionHint')),
              h('div', { style: s.row },
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('typeField')),
                  h('select', {
                    value: draft.type,
                    disabled,
                    onChange: event => setDraftField('type', event.target.value),
                    style: selectStyle,
                  },
                    MEMORY_TYPES.map(type => h('option', { key: type, value: type, style: optionStyle }, typeLabel(type))),
                  ),
                ),
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('tagsField')),
                  h('input', {
                    type: 'text',
                    value: draft.tags,
                    disabled,
                    onChange: event => setDraftField('tags', event.target.value),
                    style: s.input,
                  }),
                ),
              ),
              h('div', { style: s.hint }, t('tagsHint')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('contentField')),
                h('textarea', {
                  rows: 12,
                  value: draft.content,
                  disabled,
                  onChange: event => setDraftField('content', event.target.value),
                  style: s.textarea,
                }),
              ),
              h('div', { style: s.hint }, t('contentHint')),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'checkbox',
                  checked: Boolean(draft.pinned),
                  disabled,
                  onChange: event => setDraftField('pinned', event.target.checked),
                }),
                h('span', {}, t('pinnedField')),
              ),
              h('div', { style: s.hint }, t('pinnedHint')),
              archived && h('div', { style: s.warn }, t('editArchivedNote')),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                  disabled,
                  onClick: saveMemory,
                }, busyAction === 'save' ? t('saving') : t('saveMemory')),
                !isNew && detail && (archived
                  ? h('button', {
                    type: 'button',
                    style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                    disabled,
                    onClick: restoreMemory,
                  }, busyLabel('restoreMemory'))
                  : h('button', {
                    type: 'button',
                    style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                    disabled,
                    onClick: archiveMemory,
                  }, busyLabel('archiveMemory'))),
                !isNew && detail && h('button', {
                  type: 'button',
                  style: { ...s.button, ...s.danger, opacity: disabled ? 0.55 : 1 },
                  disabled,
                  onClick: deleteMemory,
                }, busyLabel('deleteMemory')),
              ),
            )
          }

          function renderMemoryBrowser() {
            const allSelected = listMemories.length > 0 && listMemories.every(memory => selected.has(memory.id))
            const batchDisabled = busyAction !== '' || selected.size === 0
            const selectedMemories = listMemories.filter(memory => selected.has(memory.id))
            const applicable = {
              archive: selectedMemories.filter(memory => memory.state !== 'archived'),
              restore: selectedMemories.filter(memory => memory.state === 'archived'),
              pin: selectedMemories.filter(memory => memory.pinned !== true),
              unpin: selectedMemories.filter(memory => memory.pinned === true),
            }
            const batchMessage = batchError || batchNotice
            const batchBar = workspace && (listMemories.length > 0 || batchMessage) && h('div', {
              style: s.batchBar,
              role: 'group',
              'aria-label': t('batchGroupLabel'),
            },
              listMemories.length > 0 && h('span', { style: { ...s.hint, marginTop: 0, marginBottom: 6 } }, tf('batchHint', { count: selected.size })),
              listMemories.length > 0 && h('div', { style: s.batchButtons },
                [['archive', 'batchArchive'], ['restore', 'batchRestore'], ['pin', 'batchPin'], ['unpin', 'batchUnpin']].map(([action, key]) => {
                  const count = applicable[action].length
                  const disabled = busyAction !== '' || count === 0
                  return h('button', {
                    key: action,
                    type: 'button',
                    style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                    disabled,
                    onClick: () => { void runBatch(action) },
                  }, busyAction === `batch:${action}` ? t('working') : tf(key, { count }))
                }),
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: batchDisabled ? 0.55 : 1 },
                  disabled: batchDisabled,
                  onClick: exportSelected,
                }, busyAction === 'export' ? t('exporting') : tf('batchExport', { count: selected.size })),
                h('button', {
                  type: 'button',
                  style: { ...s.button, ...s.danger, opacity: batchDisabled ? 0.55 : 1 },
                  disabled: batchDisabled,
                  onClick: () => { void runBatch('delete') },
                }, busyAction === 'batch:delete' ? t('working') : tf('batchDelete', { count: selected.size })),
              ),
              batchMessage && h('div', {
                role: batchError ? 'alert' : 'status',
                style: batchError
                  ? { ...s.error, marginTop: 8, padding: '8px 4px' }
                  : { ...s.notice, marginTop: 8, padding: '8px 4px' },
              }, batchMessage),
            )
            const listHeading = h('div', { style: s.listHeader },
              h('h4', { style: s.subheading }, tf('listHeading', { total: listLoaded ? listInfo.total : 0 })),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                h('span', { style: s.hint }, listLoading && listLoaded ? `${tf('selectedCount', { count: selected.size })} · ${t('listLoading')}` : tf('selectedCount', { count: selected.size })),
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: workspaceId && busyAction === '' ? 1 : 0.55 },
                  disabled: !workspaceId || busyAction !== '',
                  onClick: startNew,
                }, t('newMemory')),
              ),
            )
            let listBody
            if (!workspaceId) {
              listBody = h('div', { style: s.note }, workspaces.length === 0 ? t('noWorkspaces') : t('selectWorkspace'))
            } else if (listLoading && !listLoaded) {
              listBody = h('div', { style: s.note }, t('listLoading'))
            } else if (listError) {
              listBody = h('div', { style: s.error }, listError)
            } else if (listMemories.length === 0) {
              listBody = h('div', { style: s.note }, query ? t('listNoResult') : t('listEmpty'))
            } else {
              listBody = h('div', null,
                h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12.5 } },
                  h('input', {
                    type: 'checkbox',
                    checked: allSelected,
                    disabled: busyAction !== '',
                    ref: element => { if (element) element.indeterminate = selected.size > 0 && !allSelected },
                    onChange: toggleSelectAll,
                  }),
                  h('span', {}, t('selectAll')),
                ),
                listMemories.map(memory => {
                  const isCurrent = !isNew && Boolean(detail && detail.id === memory.id)
                  const active = pendingDetailId === memory.id || (isCurrent && pendingDetailId === '')
                  const itemStyle = active
                    ? { ...s.item, ...s.itemActive }
                    : isCurrent ? { ...s.item, opacity: 0.6 } : s.item
                  return h('div', { key: memory.id, style: itemStyle },
                    h('input', {
                      type: 'checkbox',
                      checked: selected.has(memory.id),
                      disabled: busyAction !== '',
                      'aria-label': memory.title,
                      onChange: () => toggleSelected(memory.id),
                      style: { marginTop: 2 },
                    }),
                    h('button', {
                      type: 'button',
                      style: { ...s.itemMain, opacity: busyAction !== '' ? 0.6 : 1 },
                      disabled: busyAction !== '',
                      onClick: () => openMemory(memory.id),
                    },
                      h('div', { style: s.itemTitleRow },
                        h('span', { style: s.itemTitle }, memory.title),
                        memory.pinned === true && h('span', { style: s.badge }, t('pinnedBadge')),
                        memory.state === 'archived' && h('span', { style: s.badge }, t('archivedBadge')),
                        h('span', { style: s.badge }, typeLabel(memory.type)),
                      ),
                      h('div', { style: s.itemDesc }, memory.snippet || memory.description || ''),
                      h('div', { style: s.metaLine }, formatTime(memory.updatedAt)),
                    ),
                  )
                }),
              )
            }

            return h('div', { style: s.card },
              h('h3', { style: s.heading }, t('memoryHeading')),
              h('p', { style: s.hint }, t('memoryNote')),
              wsError && h('div', { style: s.error }, wsError),
              h('div', { style: s.row },
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('workspacesLabel')),
                  workspaces.length === 0
                    ? h('div', { style: s.hint }, wsLoading ? t('loadingWorkspaces') : t('noWorkspaces'))
                    : h('select', {
                      value: workspaceId,
                      disabled: wsLoading || busyAction !== '',
                      onChange: event => setWorkspaceId(event.target.value),
                      style: selectStyle,
                    }, workspaces.map(item => h('option', { key: item.id, value: item.id, style: optionStyle }, workspaceLabel(item)))),
                ),
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: wsLoading ? 0.55 : 1 },
                  disabled: wsLoading,
                  onClick: () => { void refreshMemoryData() },
                }, t('refresh')),
              ),
              workspace && h('div', { style: s.metaLine },
                h('span', {}, tf('wsCounts', {
                  active: workspace.activeCount,
                  archived: workspace.archivedCount,
                  pinned: workspace.pinnedCount,
                })),
                workspace.detached === true && h('span', { style: s.badge }, t('detachedBadge')),
              ),
              workspace && h('div', { style: s.hint },
                semanticCustomReady
                  ? tf('wsEmbeddingReady', { model: semanticMeta.model || semanticMeta.provider })
                  : semanticMeta && semanticMeta.enabled && semanticMeta.mode === 'session-model'
                    ? t('wsSessionModelEnabled')
                    : semanticMeta && semanticMeta.enabled && semanticMeta.mode === 'custom-api'
                      ? tf('wsEmbeddingIncomplete', { reason: semanticMeta.reason || t('wsEmbeddingDisabled') })
                      : t('wsEmbeddingDisabled')),
              workspace && h('div', { style: s.row },
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('stateLabel')),
                  h('select', {
                    value: stateFilter,
                    disabled: busyAction !== '',
                    onChange: event => setStateFilter(event.target.value),
                    style: selectStyle,
                  },
                    h('option', { value: 'all', style: optionStyle }, t('stateAll')),
                    h('option', { value: 'active', style: optionStyle }, t('stateActive')),
                    h('option', { value: 'archived', style: optionStyle }, t('stateArchived')),
                  ),
                ),
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('typeLabel')),
                  h('select', {
                    value: typeFilter,
                    disabled: busyAction !== '',
                    onChange: event => setTypeFilter(event.target.value),
                    style: selectStyle,
                  },
                    h('option', { value: 'all', style: optionStyle }, t('typeAll')),
                    MEMORY_TYPES.map(type => h('option', { key: type, value: type, style: optionStyle }, typeLabel(type))),
                  ),
                ),
              ),
              workspace && h('form', {
                style: s.searchForm,
                onSubmit: event => { event.preventDefault(); applySearch() },
              },
                h('input', {
                  type: 'search',
                  value: queryInput,
                  placeholder: t('searchPlaceholder'),
                  disabled: busyAction !== '',
                  onChange: event => setQueryInput(event.target.value),
                  style: { ...s.input, flex: '1 1 180px', width: 'auto' },
                }),
                h('button', {
                  type: 'submit',
                  style: { ...s.button, opacity: busyAction !== '' ? 0.55 : 1 },
                  disabled: busyAction !== '',
                }, t('searchButton')),
                (query || queryInput) && h('button', {
                  type: 'button',
                  style: s.button,
                  disabled: busyAction !== '',
                  onClick: clearSearch,
                }, t('clearSearch')),
              ),
              workspace && h('label', { style: { ...s.checkRow, opacity: semanticCustomReady ? 1 : 0.6 } },
                h('input', {
                  type: 'checkbox',
                  checked: semantic && semanticCustomReady,
                  disabled: !semanticCustomReady || busyAction !== '',
                  onChange: event => setSemantic(event.target.checked),
                }),
                h('span', {}, t('semanticToggle')),
              ),
              workspace && h('div', { style: s.split },
                h('div', { style: s.column },
                  listHeading,
                  batchBar,
                  listBody,
                ),
                renderEditor(),
              ),
            )
          }

          function renderTransfer() {
            const disabled = !workspace || busyAction !== ''
            const defaultPath = workspace && workspace.defaultExportPath ? workspace.defaultExportPath : ''
            return h('div', { style: s.card },
              h('h3', { style: s.heading }, t('transferHeading')),
              h('p', { style: s.hint }, t('transferNote')),
              h('h4', { style: { ...s.subheading, marginTop: 14 } }, t('exportTitle')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('exportPathLabel')),
                h('input', {
                  type: 'text',
                  value: exportPath,
                  placeholder: defaultPath ? tf('exportPathPlaceholder', { path: defaultPath }) : '',
                  disabled,
                  onChange: event => setExportPath(event.target.value),
                  style: s.input,
                }),
              ),
              h('div', { style: s.hint }, t('exportPathHint')),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: disabled || selected.size === 0 ? 0.55 : 1 },
                  disabled: disabled || selected.size === 0,
                  onClick: exportSelected,
                }, busyAction === 'export' ? t('exporting') : tf('exportSelected', { count: selected.size })),
              ),
              h('h4', { style: { ...s.subheading, marginTop: 20 } }, t('importTitle')),
              h('p', { style: s.hint }, t('importNote')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('importFileLabel')),
                h('input', {
                  ref: fileInputRef,
                  type: 'file',
                  accept: '.json,application/json',
                  disabled,
                  onChange: onImportFileChange,
                  style: { ...s.input, padding: 5 },
                }),
              ),
              h('div', { style: s.hint }, importFile
                ? `${importFile.name} (${formatBytes(importFile.size)})`
                : t('importFileNote')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('conflictLabel')),
                h('select', {
                  value: importConflict,
                  disabled,
                  onChange: event => setImportConflict(event.target.value),
                  style: selectStyle,
                },
                  h('option', { value: 'skip', style: optionStyle }, t('conflictSkip')),
                  h('option', { value: 'overwrite', style: optionStyle }, t('conflictOverwrite')),
                ),
              ),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: disabled || !importFile ? 0.55 : 1 },
                  disabled: disabled || !importFile,
                  onClick: importMemories,
                }, busyAction === 'import' ? t('importing') : t('importButton')),
              ),
            )
          }

          const DASHBOARD_TYPE_COLORS = { project: '#818cf8', reference: '#34d399', feedback: '#fbbf24', other: '#94a3b8' }

          function curveWeight(position) {
            const x = Math.min(1, Math.max(0, Number(position) || 0))
            if (x <= 0) return 1
            if (x >= 1) return 0
            const residual = Math.exp(-5)
            return Math.min(1, Math.max(0, (Math.exp(-5 * x) - residual) / (1 - residual)))
          }

          function formatDuration(ms) {
            if (!Number.isFinite(ms)) return ''
            const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
            const days = Math.floor(totalSeconds / 86400)
            const hours = Math.floor((totalSeconds % 86400) / 3600)
            const minutes = Math.floor((totalSeconds % 3600) / 60)
            const seconds = totalSeconds % 60
            if (days > 0) return `${days}${t('unitDay')} ${hours}${t('unitHour')}`
            if (hours > 0) return `${hours}${t('unitHour')} ${minutes}${t('unitMinute')}`
            if (minutes > 0) return `${minutes}${t('unitMinute')} ${seconds}${t('unitSecond')}`
            return `${seconds}${t('unitSecond')}`
          }

          function dashboardTypeName(type) {
            if (type === 'project') return t('typeProject')
            if (type === 'reference') return t('typeReference')
            if (type === 'feedback') return t('typeFeedback')
            return String(type || '')
          }

          function renderCurve(memories, cycleMs) {
            const chartWidth = 600
            const chartHeight = 282
            const plotLeft = 58
            const plotRight = 588
            const plotTop = 18
            const plotBottom = 232
            const plotWidth = plotRight - plotLeft
            const plotHeight = plotBottom - plotTop
            const points = []
            for (let index = 0; index <= 64; index += 1) {
              const position = index / 64
              const x = plotLeft + position * plotWidth
              const y = plotTop + (1 - curveWeight(position)) * plotHeight
              points.push(`${x.toFixed(2)},${y.toFixed(2)}`)
            }
            const grid = [0, 0.25, 0.5, 0.75, 1].map(weight => {
              const y = plotTop + (1 - weight) * plotHeight
              return h('line', {
                key: `grid-${weight}`,
                x1: plotLeft,
                x2: plotRight,
                y1: y,
                y2: y,
                stroke: weight === 0 ? 'rgba(148,163,184,.28)' : 'rgba(148,163,184,.13)',
                strokeWidth: 1,
                strokeDasharray: weight === 0 || weight === 1 ? undefined : '4 5',
              })
            })
            const xTicks = [0, 0.25, 0.5, 0.75, 1].map(position => {
              const x = plotLeft + position * plotWidth
              return h('text', {
                key: `xtick-${position}`,
                x,
                y: plotBottom + 20,
                textAnchor: position === 0 ? 'start' : position === 1 ? 'end' : 'middle',
                fontSize: 10.5,
                fill: '#94a3b8',
              }, formatDuration(position * cycleMs))
            })
            const handleMove = event => {
              const rect = event.currentTarget.getBoundingClientRect()
              if (!rect.width) return
              const pointerX = ((event.clientX - rect.left) / rect.width) * chartWidth
              const position = Math.min(1, Math.max(0, (pointerX - plotLeft) / plotWidth))
              setCurveHover({ position, weight: curveWeight(position) })
            }
            const hoverX = curveHover ? plotLeft + curveHover.position * plotWidth : 0
            const hoverY = curveHover ? plotTop + (1 - curveHover.weight) * plotHeight : 0
            const tipStyle = { left: `${(hoverX / chartWidth) * 100}%`, top: `${(hoverY / chartHeight) * 100}%` }
            if (curveHover) {
              const above = hoverY > 58
              const leftSide = curveHover.position > 0.56
              tipStyle.transform = `translate(${leftSide ? 'calc(-100% - 12px)' : '12px'}, ${above ? 'calc(-100% - 10px)' : '14px'})`
            }
            const areaPoints = `${plotLeft},${plotBottom} ${points.join(' ')} ${plotRight},${plotBottom}`
            return h('div', { className: 'dshm-dash-chart-wrap' },
              h('svg', {
                viewBox: `0 0 ${chartWidth} ${chartHeight}`,
                role: 'img',
                'aria-label': t('dashboardCurveHeading'),
                className: 'dshm-dash-chart',
                onMouseMove: handleMove,
                onMouseLeave: () => setCurveHover(null),
              },
                h('defs', null,
                  h('linearGradient', { id: 'dshmCurveStroke', x1: '0', y1: '0', x2: '1', y2: '0' },
                    h('stop', { offset: '0%', stopColor: '#8b5cf6' }),
                    h('stop', { offset: '55%', stopColor: '#38bdf8' }),
                    h('stop', { offset: '100%', stopColor: '#34d399' }),
                  ),
                  h('linearGradient', { id: 'dshmCurveFill', x1: '0', y1: '0', x2: '0', y2: '1' },
                    h('stop', { offset: '0%', stopColor: 'rgba(99,102,241,.34)' }),
                    h('stop', { offset: '100%', stopColor: 'rgba(56,189,248,0)' }),
                  ),
                ),
                grid,
                h('polygon', { points: areaPoints, fill: 'url(#dshmCurveFill)' }),
                h('polyline', { points: points.join(' '), className: 'dshm-dash-curve-line', stroke: 'url(#dshmCurveStroke)' }),
                [1, 0.5, 0].map(weight => h('text', {
                  key: `ylabel-${weight}`,
                  x: 4,
                  y: plotTop + (1 - weight) * plotHeight + 4,
                  fontSize: 10.5,
                  fill: '#94a3b8',
                }, `${Math.round(weight * 100)}%`)),
                xTicks,
                h('text', {
                  x: plotLeft,
                  y: plotBottom + 42,
                  fontSize: 10.5,
                  fill: '#94a3b8',
                }, t('dashboardCurveStart')),
                h('text', {
                  x: plotRight,
                  y: plotBottom + 42,
                  textAnchor: 'end',
                  fontSize: 10.5,
                  fill: '#94a3b8',
                }, t('dashboardCurveEnd')),
                memories.map((memory, index) => {
                  const cx = plotLeft + (Number(memory.position) || 0) * plotWidth
                  const cy = plotTop + (1 - (Number(memory.weight) || 0)) * plotHeight
                  const color = DASHBOARD_TYPE_COLORS[memory.type] || DASHBOARD_TYPE_COLORS.other
                  return h('g', { key: memory.id },
                    memory.pinned && h('circle', {
                      cx: cx.toFixed(2),
                      cy: cy.toFixed(2),
                      r: 11,
                      fill: 'none',
                      stroke: 'rgba(251,191,36,.45)',
                      strokeWidth: 1.2,
                    }),
                    h('circle', {
                      cx: cx.toFixed(2),
                      cy: cy.toFixed(2),
                      r: memory.pinned ? 7 : 5.5,
                      fill: color,
                      stroke: 'rgba(8,15,30,.9)',
                      strokeWidth: 1.5,
                      className: 'dshm-dash-dot',
                      style: { animationDelay: `${(index * 0.35).toFixed(2)}s` },
                    }),
                  )
                }),
                curveHover && h(React.Fragment, null,
                  h('line', { x1: hoverX, x2: hoverX, y1: plotTop, y2: plotBottom, className: 'dshm-dash-hover-line' }),
                  h('line', { x1: plotLeft, x2: hoverX, y1: hoverY, y2: hoverY, className: 'dshm-dash-hover-line' }),
                  h('circle', { cx: hoverX, cy: hoverY, r: 5.5, fill: '#ecfeff', stroke: '#22d3ee', strokeWidth: 2, className: 'dshm-dash-hover-dot' }),
                ),
              ),
              curveHover && h('div', { className: 'dshm-dash-tip', style: tipStyle },
                h('div', { className: 'dshm-dash-tip-time' }, tf('dashboardHoverTime', { time: formatDuration(curveHover.position * cycleMs) })),
                h('div', { className: 'dshm-dash-tip-weight' }, tf('dashboardHoverWeight', { percent: Math.round(curveHover.weight * 100) })),
              ),
            )
          }

          function renderDashboard() {
            const data = dashboard
            const retention = (data && data.retention) || apiMeta.retention || {}
            const cycleDays = Number(retention.memoryCycleDays) || DEFAULT_MEMORY_CYCLE_DAYS
            const verificationSeconds = Number(retention.verificationCycleSeconds) || 0
            const fraction = normalizeReviewBack(retention.reviewBackFraction)
            const fractionLabel = fraction === 1 / 8 ? t('retentionReviewEighth') : fraction === 1 / 3 ? t('retentionReviewThird') : t('retentionReviewQuarter')
            const cycleMs = Number(retention.effectiveCycleMs) || (verificationSeconds > 0 ? verificationSeconds * 1000 : cycleDays * 86400000)
            const selectedProject = data && Array.isArray(data.workspaces) && data.workspaces.length > 0 ? data.workspaces[0] : null
            const stats = (selectedProject && selectedProject.stats) || {}
            const memories = selectedProject && Array.isArray(selectedProject.memories) ? selectedProject.memories : []
            const decayingWeights = memories.filter(memory => !memory.pinned).map(memory => Number(memory.weight) || 0)
            const computedAverage = decayingWeights.length > 0
              ? decayingWeights.reduce((sum, weight) => sum + weight, 0) / decayingWeights.length
              : null
            const averageWeight = selectedProject && selectedProject.averageWeight !== null && selectedProject.averageWeight !== undefined
              ? Number(selectedProject.averageWeight)
              : computedAverage
            const totalActive = Number(stats.activeCount ?? memories.length)
            const totalPinned = Number(stats.pinnedCount ?? memories.filter(memory => memory.pinned).length)
            const archivedCount = Number(stats.archivedCount || 0)
            const summaryCard = (label, value, tone, delay) => h('div', {
              className: `dshm-dash-stat dshm-dash-stat--${tone}`,
              style: { animationDelay: `${delay}s` },
            },
              h('div', { className: 'dshm-dash-stat-value' }, value),
              h('div', { className: 'dshm-dash-stat-label' }, label),
            )
            const legendDot = (color, label) => h('span', { key: label, className: 'dshm-dash-legend-item' },
              h('span', { className: 'dshm-dash-legend-dot', style: { background: color, color } }),
              label,
            )
            return h('div', { className: 'dshm-dash' },
              h('style', null, DASHBOARD_CSS),
              h('section', { className: 'dshm-dash-hero' },
                h('div', { className: 'dshm-dash-hero-head' },
                  h('div', { style: { minWidth: 0, flex: '1 1 360px' } },
                    h('div', { className: 'dshm-dash-kicker' },
                      h('span', { className: 'dshm-dash-live' }),
                      t('dashboardLive'),
                    ),
                    h('h3', { className: 'dshm-dash-title' }, t('dashboardTitle')),
                    h('p', { className: 'dshm-dash-sub' }, t('dashboardSubtitle')),
                  ),
                  h('button', {
                    type: 'button',
                    className: `dshm-dash-refresh${dashboardLoading ? ' is-loading' : ''}`,
                    disabled: dashboardLoading || !dashboardWorkspaceId,
                    onClick: () => setDashboardTick(value => value + 1),
                  },
                    h('span', { className: 'dshm-dash-refresh-icon', 'aria-hidden': 'true' }, '↻'),
                    t('dashboardRefresh'),
                  ),
                ),
                h('div', { className: 'dshm-dash-toolbar' },
                  h('label', { className: 'dshm-dash-workspace-label', htmlFor: 'dshm-dash-workspace-select' }, t('dashboardWorkspaceLabel')),
                  h('select', {
                    id: 'dshm-dash-workspace-select',
                    className: 'dshm-dash-select',
                    value: dashboardWorkspaceId,
                    style: selectStyle,
                    onChange: event => {
                      setCurveHover(null)
                      setDashboard(null)
                      setDashboardWorkspaceId(event.target.value)
                    },
                  },
                    h('option', { value: '', style: optionStyle }, t('dashboardWorkspaceSelect')),
                    workspaces.map(item => h('option', { key: item.id, value: item.id, style: optionStyle },
                      item.title || item.path || item.id)),
                  ),
                  h('div', { className: 'dshm-dash-meta' },
                    verificationSeconds > 0
                      ? tf('dashboardVerificationLegend', { seconds: verificationSeconds, fraction: fractionLabel })
                      : tf('dashboardCycleLegend', { days: cycleDays, fraction: fractionLabel }),
                    data && data.generatedAt ? ` · ${tf('dashboardUpdated', { time: formatTime(data.generatedAt) })}` : '',
                  ),
                ),
                dashboardError && h('div', { style: s.error }, dashboardError),
              ),
              !dashboardWorkspaceId
                ? h('div', { className: 'dshm-dash-empty' },
                    h('span', { className: 'dshm-dash-empty-icon' }, '◌'),
                    workspaces.length === 0 ? t('dashboardNoWorkspaces') : t('dashboardEmptyPrompt'),
                  )
                : h(React.Fragment, null,
                    dashboardLoading && !data && h('div', { className: 'dshm-dash-empty' }, t('dashboardLoading')),
                    data && !selectedProject && h('div', { className: 'dshm-dash-empty' }, t('dashboardNoProjects')),
                    data && selectedProject && h(React.Fragment, null,
                      h('div', { className: 'dshm-dash-stats' },
                        summaryCard(t('dashboardSummaryActive'), totalActive, 'violet', 0),
                        summaryCard(t('dashboardSummaryAverage'), averageWeight === null ? '—' : `${Math.round(averageWeight * 100)}%`, 'cyan', 0.05),
                        summaryCard(t('dashboardSummaryPinned'), totalPinned, 'amber', 0.1),
                        summaryCard(t('dashboardSummaryArchived'), archivedCount, 'emerald', 0.15),
                      ),
                      h('div', { className: 'dshm-dash-grid' },
                        h('div', { className: 'dshm-dash-panel' },
                          h('div', { className: 'dshm-dash-panel-head' },
                            h('h4', { className: 'dshm-dash-panel-title' }, t('dashboardCurveHeading')),
                          ),
                          renderCurve(memories, cycleMs),
                          h('p', { className: 'dshm-dash-note' }, t('dashboardCurveNote')),
                          h('div', { className: 'dshm-dash-legend' },
                            legendDot(DASHBOARD_TYPE_COLORS.project, t('typeProject')),
                            legendDot(DASHBOARD_TYPE_COLORS.reference, t('typeReference')),
                            legendDot(DASHBOARD_TYPE_COLORS.feedback, t('typeFeedback')),
                            legendDot('#fbbf24', t('dashboardPinned')),
                          ),
                        ),
                        h('div', { className: 'dshm-dash-panel' },
                          h('div', { className: 'dshm-dash-panel-head' },
                            h('div', { className: 'dshm-dash-project' },
                              h('span', { className: 'dshm-dash-project-name' }, selectedProject.title || selectedProject.id),
                              selectedProject.detached && h('span', { className: 'dshm-dash-chip' }, t('detachedBadge')),
                            ),
                            selectedProject.path && h('span', { className: 'dshm-dash-project-path' }, selectedProject.path),
                          ),
                          h('div', { className: 'dshm-dash-list-head' },
                            h('h4', { className: 'dshm-dash-panel-title' }, tf('dashboardListHeading', { count: memories.length })),
                            h('span', { className: 'dshm-dash-chip' },
                              tf('dashboardCounts', {
                                active: totalActive,
                                archived: archivedCount,
                                pinned: totalPinned,
                                avg: averageWeight === null ? '—' : `${Math.round(averageWeight * 100)}%`,
                              }),
                            ),
                          ),
                          memories.length === 0
                            ? h('div', { className: 'dshm-dash-empty' },
                                h('span', { className: 'dshm-dash-empty-icon' }, '◌'),
                                t('dashboardNoMemories'),
                              )
                            : memories.map((memory, index) => {
                                const percent = Math.round((Number(memory.weight) || 0) * 100)
                                const color = DASHBOARD_TYPE_COLORS[memory.type] || DASHBOARD_TYPE_COLORS.other
                                return h('div', {
                                  key: memory.id,
                                  className: 'dshm-dash-memory',
                                  style: { '--dshm-accent': color, animationDelay: `${Math.min(index, 8) * 0.045}s` },
                                },
                                  h('div', { className: 'dshm-dash-memory-title-row' },
                                    h('span', { className: 'dshm-dash-memory-title' }, memory.title),
                                    h('span', { className: 'dshm-dash-chip' }, dashboardTypeName(memory.type)),
                                    memory.pinned && h('span', { className: 'dshm-dash-chip dshm-dash-chip--pinned' }, t('dashboardPinned')),
                                  ),
                                  h('div', { className: 'dshm-dash-meter' },
                                    h('div', { className: 'dshm-dash-meter-fill', style: { width: `${Math.max(percent, 0)}%` } }),
                                  ),
                                  h('div', { className: 'dshm-dash-memory-meta' },
                                    h('span', { className: 'dshm-dash-weight' }, tf('dashboardWeight', { percent })),
                                    memory.pinned
                                      ? `· ${t('dashboardPinned')}`
                                      : `· ${tf('dashboardRemaining', { remaining: formatDuration(memory.remainingMs) })}`,
                                  ),
                                )
                              }),
                          archivedCount > 0 && h('p', { className: 'dshm-dash-note' },
                            tf('dashboardArchivedNote', { count: archivedCount }),
                          ),
                        ),
                      ),
                    ),
                  ),
            )
          }

          return h('div', { style: s.page },
            h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' } },
              h('div', { style: { flex: '1 1 320px', minWidth: 0 } },
                h('h2', { style: s.title }, t('title')),
                h('p', { style: s.subtitle }, t('subtitle')),
              ),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, ...(view === 'dashboard' ? s.dashboardButtonActive : {}) },
                  onClick: () => {
                    setCurveHover(null)
                    setView(previous => previous === 'dashboard' ? 'settings' : 'dashboard')
                  },
                }, t(view === 'dashboard' ? 'dashboardBack' : 'dashboardOpen')),
              ),
            ),
            view === 'dashboard'
              ? renderDashboard()
              : h(React.Fragment, null,
            h('div', { style: s.note }, t('localNote')),
            h('div', { style: s.note }, t('boundaryNote')),

            snapshot.status === 'loading' && h('div', { style: s.note }, t('loadingSettings')),
            snapshot.status === 'unavailable' && h('div', { style: s.warn }, t('unavailable')),
            snapshot.status === 'ready' && snapshot.writable === false && h('div', { style: s.warn }, t('readOnly')),

            h('div', { style: s.card },
              h('h3', { style: s.heading }, t('modelHeading')),
              h('p', { style: s.hint }, t('modelNote')),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'checkbox',
                  checked: Boolean(settings.autoSummarize),
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, autoSummarize: event.target.checked })),
                }),
                h('span', {}, t('autoLabel')),
              ),
              h('div', { style: s.hint }, t('autoHint')),

              h('h3', { style: { ...s.heading, marginTop: 20 } }, t('retentionHeading')),
              h('p', { style: s.hint }, t('retentionHint')),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('retentionCycleLabel')),
                h('select', {
                  value: settings.memoryCycleDays,
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, memoryCycleDays: Number(event.target.value) })),
                  style: selectStyle,
                },
                  h('option', { value: 7, style: optionStyle }, t('retentionCycle7')),
                  h('option', { value: 14, style: optionStyle }, t('retentionCycle14')),
                  h('option', { value: 28, style: optionStyle }, t('retentionCycle28')),
                ),
              ),
              h('label', { style: s.field },
                h('span', { style: s.labelText }, t('retentionReviewLabel')),
                h('select', {
                  value: String(settings.reviewBackFraction),
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, reviewBackFraction: Number(event.target.value) })),
                  style: selectStyle,
                },
                  REVIEW_BACK_OPTIONS.map(option => h('option', { key: String(option), value: String(option), style: optionStyle },
                    option === 1 / 8 ? t('retentionReviewEighth') : option === 1 / 4 ? t('retentionReviewQuarter') : t('retentionReviewThird'))),
              ),
              ),
              h('div', { style: s.hint }, t('retentionReviewHint')),
              Number(apiMeta.retention?.verificationCycleSeconds) > 0 && h('div', { style: s.warn },
                tf('retentionVerificationActive', { seconds: Number(apiMeta.retention.verificationCycleSeconds) }),
              ),

              h('h3', { style: { ...s.heading, marginTop: 20 } }, t('embeddingHeading')),
              h('p', { style: s.hint }, t('embeddingNote')),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'checkbox',
                  checked: Boolean(settings.semanticSearchEnabled),
                  disabled: settingsDisabled,
                  onChange: event => setSettings(previous => ({ ...previous, semanticSearchEnabled: event.target.checked })),
                }),
                h('span', {}, t('semanticEnabledLabel')),
              ),
              h('div', { style: s.hint }, t('semanticEnabledHint')),
              settings.semanticSearchEnabled && h(React.Fragment, null,
                h('label', { style: s.field },
                  h('span', { style: s.labelText }, t('semanticModeLabel')),
                  h('select', {
                    value: settings.semanticSearchMode,
                    disabled: settingsDisabled,
                    onChange: event => setSettings(previous => ({ ...previous, semanticSearchMode: event.target.value })),
                    style: selectStyle,
                  },
                    h('option', { value: 'session-model', style: optionStyle }, t('semanticModeSession')),
                    h('option', { value: 'custom-api', style: optionStyle }, t('semanticModeCustom')),
                  ),
                ),
                h('div', { style: s.hint },
                  settings.semanticSearchMode === 'custom-api'
                    ? t('semanticCustomHint')
                    : t('semanticSessionHint')),
              ),
              customApiFields && h(React.Fragment, null,
                h('div', { style: s.row },
                  h('label', { style: s.field },
                    h('span', { style: s.labelText }, t('embBaseUrlLabel')),
                    h('input', {
                      type: 'text',
                      value: settings.embeddingBaseUrl,
                      placeholder: 'https://api.openai.com/v1',
                      disabled: settingsDisabled,
                      onChange: event => setSettings(previous => ({ ...previous, embeddingBaseUrl: event.target.value })),
                      style: s.input,
                    }),
                  ),
                  h('label', { style: s.field },
                    h('span', { style: s.labelText }, t('embModelLabel')),
                    h('input', {
                      type: 'text',
                      value: settings.embeddingModel,
                      placeholder: 'text-embedding-3-small',
                      disabled: settingsDisabled,
                      onChange: event => setSettings(previous => ({ ...previous, embeddingModel: event.target.value })),
                      style: s.input,
                    }),
                  ),
                ),
                h('div', { style: s.hint }, tf('embBaseUrlHint', {
                  baseUrl: String(settings.embeddingBaseUrl || '').trim().replace(/\/+$/, '') || 'https://api.openai.com/v1',
                })),
                h('div', { style: s.hint }, t('embModelHint')),
                h('div', { style: s.row },
                  h('label', { style: s.field },
                    h('span', { style: s.labelText }, t('embTimeoutLabel')),
                    h('input', {
                      type: 'number',
                      min: 1000,
                      max: 120000,
                      step: 1000,
                      value: settings.embeddingTimeoutMs,
                      disabled: settingsDisabled,
                      onChange: event => setSettings(previous => ({ ...previous, embeddingTimeoutMs: event.target.value })),
                      style: { ...s.input, maxWidth: 200 },
                    }),
                  ),
                  h('label', { style: s.field },
                    h('span', { style: s.labelText }, t('embKeyLabel')),
                    h('input', {
                      type: 'password',
                      value: apiKey,
                      autoComplete: 'off',
                      placeholder: apiKeyConfigured ? t('embKeyPlaceholderConfigured') : t('embKeyPlaceholderNew'),
                      disabled: settingsDisabled,
                      onChange: event => {
                        setApiKey(event.target.value)
                        if (event.target.value) setClearApiKey(false)
                      },
                      style: s.input,
                    }),
                  ),
                ),
                h('div', { style: s.hint }, t('embTimeoutHint')),
                h('div', { style: s.hint }, t('embKeyHint')),
                apiKeyConfigured && h('label', { style: s.checkRow },
                  h('input', {
                    type: 'checkbox',
                    checked: clearApiKey,
                    disabled: settingsDisabled,
                    onChange: event => {
                      const checked = event.target.checked
                      setClearApiKey(checked)
                      if (checked) setApiKey('')
                    },
                  }),
                  h('span', {}, t('embClearKey')),
                ),
              ),

              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: settingsDisabled ? 0.55 : 1 },
                  disabled: settingsDisabled,
                  onClick: saveSettings,
                }, saving ? '…' : t('save')),
              ),
            ),
            (settingsNotice || settingsError) && h('div', {
              role: 'status',
              style: settingsError ? s.error : s.notice,
            }, settingsError || settingsNotice),

            renderMemoryBrowser(),
            (actionNotice || actionError) && h('div', {
              role: 'status',
              style: actionError ? { ...s.error, marginTop: 4, padding: '8px 4px' } : { ...s.notice, marginTop: 4, padding: '8px 4px' },
            }, actionError || actionNotice),
            renderTransfer(),
              ),
          )
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-memory',
          order: 60,
          label: () => t('nav'),
        }, MemorySettings))
      },
    }
  },
})
