/**
 * Browser half of @local/dsh-composer-statusbar.
 *
 * Claims the three shipped `conversation.composer.dock` cells (activity, usage,
 * cost-total) and renders one block in the first of them:
 *
 *   [██████░░░░░░░░░░░░░░░░░░░░░░░░░]  10k/1.0M 1.0%
 *   deepseek-flash · max · 缓存 0.0% · ≈¥0.02 峰 · Desktop     ctx 1.0% (10k/1.0m)
 *
 * Data comes only from Slot standard props (projections + snapshots); every
 * segment is dropped when its source is absent, so the block still renders in
 * sessions without cost tracking. The money segment reads this bundle's own
 * Host-side `composerCost` fold (peak / off-peak priced per message) and falls
 * back to the separate cost plugin's `cost` projection when that one is loaded.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-composer-statusbar',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = '@local/dsh-composer-statusbar';

    const EN = {
      'bar.aria': '{percent} of the context window used',
      'segments.cache': 'cache {percent}',
      'segments.peak': 'peak',
      'segments.valley': 'off-peak',
      'meta.context': 'ctx {percent} ({used}/{limit})',
      'cost.title':
        'total {total} | peak {peak} · off-peak {valley} | input {input} (cache hit {cache}) · output {output} | peak rate per M: input {miss}, cache {hit}, output {out}; off-peak {rate}% of that',
    };
    const ZH = {
      'bar.aria': '上下文已用 {percent}',
      'segments.cache': '缓存 {percent}',
      'segments.peak': '峰',
      'segments.valley': '谷',
      'meta.context': 'ctx {percent} ({used}/{limit})',
      'cost.title':
        '累计 {total}｜峰段 {peak} · 谷段 {valley}｜输入 {input}（缓存命中 {cache}）· 输出 {output}｜峰价每百万：输入 {miss}、缓存 {hit}、输出 {out}，谷价按 {rate} 折',
    };

    const CSS = `
      .dcsb-root{display:flex;flex-direction:column;gap:3px;flex:1 1 auto;min-width:0;padding:2px 0 1px;text-align:left;
        width:calc(var(--dsh-composer-card-max-width, 952px) - var(--dsh-composer-dock-inset, 8px) * 2);
        max-width:calc(100vw - 160px)}
      .dcsb-bar{position:relative;box-sizing:border-box;flex:none;width:100%;height:14px;overflow:hidden;background:var(--dcsb-track,#2e3440)}
      .dcsb-fill{position:absolute;left:0;top:0;bottom:0;background:var(--dcsb-fill,#5a7cff);transition:width .28s ease}
      .dcsb-label{position:absolute;top:0;right:6px;bottom:0;display:flex;align-items:center;font-family:var(--dcsb-mono,ui-monospace,SFMono-Regular,"Cascadia Mono",Consolas,Menlo,monospace);font-size:12px;line-height:1;letter-spacing:.01em;font-variant-numeric:tabular-nums;color:var(--dcsb-label-color,var(--dsw-alias-label-tertiary,#8d95a6));white-space:nowrap;pointer-events:none}
      .dcsb-meta{display:flex;align-items:baseline;justify-content:space-between;gap:16px;min-width:0;font-family:var(--dcsb-mono,ui-monospace,SFMono-Regular,"Cascadia Mono",Consolas,Menlo,monospace);font-size:13px;line-height:20px;letter-spacing:.01em;font-variant-numeric:tabular-nums;color:var(--dcsb-meta-color,var(--dsw-alias-label-secondary,#aab2c2))}
      .dcsb-left{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .dcsb-right{flex:none;white-space:nowrap;color:var(--dcsb-meta-strong,var(--dsw-alias-label-secondary,#aab2c2))}
      /* The readout replaces the shipped token/cache pills. They keep rendering
         in the tree (other features read them) but stay out of this row; the
         attribute differs between 0.2.2-rc.1 and later builds. */
      [data-composer-stats]{display:none}
      [data-composer-stat]{display:none}
      /* The ring gauge and the cost plugin's own total bar repeat readings this
         row already carries. */
      [data-slot="conversation.composer.dock"] + span{display:none}
      [data-slot="conversation.composer.dock"] > span{display:none}
    `;

    /** Format a token count the way the reference readout does: 10k / 1.0M. */
    function compact(value, lower) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '';
      if (value < 1e3) return String(Math.round(value));
      if (value < 1e6) {
        const k = value / 1e3;
        const text = k >= 100 ? String(Math.round(k)) : (k.toFixed(1).replace(/\.0$/, ''));
        return text + 'k';
      }
      const m = value / 1e6;
      const text = m >= 100 ? String(Math.round(m)) : m.toFixed(1);
      return text + (lower ? 'm' : 'M');
    }

    /** One-decimal percentage, clamped to 0..100. */
    function percent(pct) {
      if (typeof pct !== 'number' || !Number.isFinite(pct)) return '';
      const bounded = Math.min(100, Math.max(0, pct));
      return bounded.toFixed(1) + '%';
    }

    /** Context occupancy from the token-meter projection (same rule as ContextMeter). */
    function occupancy(pressure) {
      if (pressure === undefined || pressure === null) return null;
      const usedTokens = pressure.projectedTokens ?? pressure.pressureTokens;
      if (typeof usedTokens !== 'number' || typeof pressure.contextWindow !== 'number' || pressure.contextWindow <= 0) return null;
      return {
        usedTokens,
        contextWindow: pressure.contextWindow,
        percent: Math.min(100, usedTokens / pressure.contextWindow * 100),
      };
    }

    /** Cache hit share of the prompt-side buckets, or null when nothing was billed. */
    function cacheHit(usage) {
      if (usage === undefined || usage === null) return null;
      const read = usage.cacheReadTokens || 0;
      const denominator = (usage.uncachedInputTokens || 0) + read + (usage.cacheWriteTokens || 0);
      if (denominator <= 0) return null;
      return read / denominator * 100;
    }

    /** Peak windows in Beijing time used when the Host sends none: weekdays 09–12, 14–18. */
    const DEFAULT_PEAK_WINDOWS = [[9, 12], [14, 18]];

    /** Peak/off-peak pricing in effect for the live estimate. */
    function peakNow(estimation) {
      const mode = estimation && estimation.peakMode;
      if (mode === 'peak') return true;
      if (mode === 'off-peak' || mode === 'valley') return false;
      if (mode !== 'auto') return null;
      const windows =
        estimation && Array.isArray(estimation.peakWindows) && estimation.peakWindows.length > 0
          ? estimation.peakWindows
          : DEFAULT_PEAK_WINDOWS;
      const bj = new Date(Date.now() + 288e5);
      const day = bj.getUTCDay();
      if (day === 0 || day === 6) return false;
      const hour = bj.getUTCHours();
      return windows.some((window) => Array.isArray(window) && hour >= window[0] && hour < window[1]);
    }

    /** One unit price without trailing zeros: 0.04 → ¥0.04, 8 → ¥8. */
    function unitPrice(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '';
      return '¥' + Number(value.toFixed(3));
    }

    /** Hover text for the money segment: peak/off-peak split, token buckets, unit prices. */
    function costDetail(view, model, t, translate) {
      const totals = view && view.totals;
      const estimation = (view && view.estimation) || {};
      if (!totals) return '';
      const prices = estimation.prices || {};
      const price = prices[model] || prices[estimation.defaultModel] || {};
      const rate = typeof estimation.peakRate === 'number' && estimation.peakRate > 0 ? estimation.peakRate : 0.5;
      return translate(
        'cost.title',
        {
          total: money(totals.cost),
          peak: money(totals.peakCost ?? 0),
          valley: money(totals.valleyCost ?? 0),
          input: compact(totals.input, false),
          cache: compact(totals.cacheRead, false),
          output: compact(totals.output, false),
          miss: unitPrice(price.cacheMiss),
          hit: unitPrice(price.cacheHit),
          out: unitPrice(price.output),
          rate: String(Number((rate * 10).toFixed(1))),
        },
        '',
      );
    }

    /** Last path segment of a workspace path. */
    function basename(path) {
      if (typeof path !== 'string' || path === '') return '';
      const parts = path.split(/[\\/]+/).filter(Boolean);
      return parts.length === 0 ? '' : parts[parts.length - 1];
    }

    /** Money as the readout shows it: two fixed decimals. */
    function money(amount) {
      if (typeof amount !== 'number' || !Number.isFinite(amount)) return '';
      if (amount > 0 && amount < 0.01) return '¥' + amount.toFixed(4);
      return '¥' + amount.toFixed(2);
    }

    function StatusBlock(props) {
      const { useProjection, useWorkspaces, useSessions, sessionId, t } = props;
      const translate = (key, params, fallback) => {
        if (typeof t !== 'function') return fallback;
        let text;
        try {
          text = t(key, params);
        } catch (error) {
          return fallback;
        }
        if (typeof text !== 'string' || text === key || text === '') return fallback;
        return text;
      };

      const pressure = useProjection('contextPressure');
      const usage = useProjection('tokenUsage');
      // This bundle's own peak/off-peak fold; the separate cost plugin stays a fallback.
      const ownCost = useProjection('composerCost');
      const hostedCost = useProjection('cost');
      const cost = ownCost ?? hostedCost;
      const selection = useProjection('modelSelection');
      const cwd = useSessions((snapshot) => (sessionId === undefined ? undefined : snapshot?.byId?.[sessionId]?.cwd));
      const workspaces = useWorkspaces((snapshot) => snapshot);

      const context = occupancy(pressure);
      if (context === null) return null;

      const usedText = compact(context.usedTokens, false);
      const limitText = compact(context.contextWindow, false);
      const usedLower = compact(context.usedTokens, true);
      const limitLower = compact(context.contextWindow, true);
      const percentText = percent(context.percent);

      const segments = [];
      const chosen = (selection && (selection.next ?? selection.lastUsed)) || null;
      if (chosen && typeof chosen.model === 'string' && chosen.model !== '') segments.push(chosen.model);
      if (chosen && typeof chosen.reasoningEffort === 'string' && chosen.reasoningEffort !== '') segments.push(chosen.reasoningEffort);

      const hit = cacheHit(usage);
      if (hit !== null) {
        const hitText = hit.toFixed(1);
        segments.push(translate('segments.cache', { percent: hitText + '%' }, '缓存 ' + hitText + '%'));
      }

      const total = cost && cost.totals ? cost.totals.cost : undefined;
      if (typeof total === 'number' && Number.isFinite(total)) {
        const peak = peakNow(cost.estimation);
        const badge = peak === null ? '' : ' ' + translate(peak ? 'segments.peak' : 'segments.valley', {}, peak ? '峰' : '谷');
        segments.push('≈' + money(total) + badge);
      }

      const items = (workspaces && Array.isArray(workspaces.items)) ? workspaces.items : [];
      const workspace = sessionId === undefined ? undefined : items.find((item) => Array.isArray(item?.sessionIds) && item.sessionIds.includes(sessionId));
      const workspaceLabel = (workspace && typeof workspace.title === 'string' && workspace.title !== '' ? workspace.title : basename(cwd));
      if (workspaceLabel) segments.push(workspaceLabel);

      const left = segments.join(' · ');
      const costText = costDetail(cost, chosen && typeof chosen.model === 'string' ? chosen.model : undefined, t, translate);
      const right = translate(
        'meta.context',
        { percent: percentText, used: usedLower, limit: limitLower },
        'ctx ' + percentText + ' (' + usedLower + '/' + limitLower + ')',
      );
      return h(
        React.Fragment,
        null,
        h('style', { key: 'css', 'data-plugin-css': NS }, CSS),
        h(
          'div',
          { key: 'root', className: 'dcsb-root' },
          h(
            'div',
            {
              className: 'dcsb-bar',
              role: 'progressbar',
              'aria-label': translate('bar.aria', { percent: percentText }, '上下文已用 ' + percentText),
              'aria-valuemin': 0,
              'aria-valuemax': 100,
              'aria-valuenow': Math.round(context.percent * 10) / 10,
            },
            h('div', { className: 'dcsb-fill', style: { width: Math.min(100, Math.max(0, context.percent)) + '%' } }),
            h('span', { className: 'dcsb-label' }, usedText + '/' + limitText + ' ' + percentText),
          ),
          h(
            'div',
            { className: 'dcsb-meta' },
            h('span', { className: 'dcsb-left', title: costText === '' ? undefined : costText }, left),
            h('span', { className: 'dcsb-right' }, right),
          ),
        ),
      );
    }

    /**
     * Keeps a failed projection read from blanking the composer dock: the block
     * renders a one-line notice instead, and the rest of the page keeps working.
     */
    class Guard extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false };
      }

      static getDerivedStateFromError() {
        return { failed: true };
      }

      componentDidCatch(error) {
        console.warn('[composer-statusbar] 状态栏渲染失败', error);
      }

      render() {
        if (this.state.failed) {
          return h(
            'div',
            {
              className: 'dcsb-meta',
              style: { color: 'var(--dsw-alias-label-tertiary, #8d95a6)' },
              role: 'status',
            },
            '状态栏数据不可用',
          );
        }
        return this.props.children;
      }
    }

    const GuardedBlock = (props) => h(Guard, null, h(StatusBlock, props));

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const disposers = [];
          try {
            const locale = typeof ctx.get === 'function' ? ctx.get('locale') : undefined;
            if (locale && typeof locale.register === 'function') {
              for (const [id, dict] of [['en', EN], ['zh', ZH]]) {
                const off = locale.register(NS, id, dict);
                if (typeof off === 'function') disposers.push(off);
              }
            }
          } catch (error) {
            console.warn('[composer-statusbar] 文案注册失败，改用内置文字', error);
          }
          return () => {
            for (const off of disposers) off();
          };
        }, 'composer-statusbar: locale');

        ctx.slots.inject('conversation.composer.dock', function* () {
          yield ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'statusbar', order: 0, locale: NS },
            GuardedBlock,
          );
        });
      },
    };
  },
});
