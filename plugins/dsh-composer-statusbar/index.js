/**
 * Host half of @local/dsh-composer-statusbar.
 *
 * The browser half draws the composer readout; the money segment needs a price
 * fold that knows *when* each message was billed, so this half registers one
 * client-visible projection:
 *
 *   composerCost  = { totals, last, estimation }
 *
 * Every `assistant/message` carrying `usage` is priced with its model's peak
 * rate; a message billed outside the peak windows costs half (谷价 = 峰价 ×
 * `peakRate`). Because the fold runs per event and uses `event.time`, a session
 * that spans both windows keeps the split honest instead of repricing the whole
 * total at whatever time the page happens to render.
 *
 * Configuration (all optional, read from the bundle row's `config`):
 *
 *   prices:      { "<model>": { cacheHit, cacheMiss, output } }  元 / 百万 token
 *   peakMode:    "auto" | "peak" | "off-peak"                     default auto
 *   peakWindows: [[9, 12], [14, 18]]                              Beijing hours
 *   peakRate:    0.5                                              valley multiplier
 *   defaultModel: "deepseek-flash"                                unknown source model
 */

/** Peak unit prices in 元 per million tokens; valley bills `peakRate` of them. */
const DEFAULT_PRICES = {
  'deepseek-flash': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
  'deepseek-v4-pro': { cacheHit: 0.3, cacheMiss: 9, output: 27 },
  'deepseek-v4-flash': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
  'deepseek-v4-flash-vision-exp': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
};
const DEFAULT_MODEL = 'deepseek-flash';
/** Peak windows in Beijing time: weekdays 09:00–12:00 and 14:00–18:00. */
const DEFAULT_PEAK_WINDOWS = [[9, 12], [14, 18]];
const DEFAULT_PEAK_RATE = 0.5;
const PEAK_MODES = ['auto', 'peak', 'off-peak'];
/** State fold or view shape changes bump this so old checkpoints are dropped. */
const STATE_VERSION = 1;
/** Beijing is UTC+8 with no DST, so a fixed offset is exact. */
const BEIJING_OFFSET_MS = 288e5;

export const inject = ['sessionProjections'];

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isCount = (value) => isNumber(value) && Number.isInteger(value) && value >= 0;

/** A schema-like object: the registry only ever calls `parse`. */
const validator = (check, message) => ({
  parse(value) {
    if (!check(value)) throw new Error(message);
    return value;
  },
});

const totalsSchema = validator(
  (value) =>
    value !== null &&
    typeof value === 'object' &&
    isCount(value.input) &&
    isCount(value.cacheRead) &&
    isCount(value.output) &&
    isNumber(value.cost) &&
    value.cost >= 0 &&
    isNumber(value.peakCost) &&
    value.peakCost >= 0 &&
    isNumber(value.valleyCost) &&
    value.valleyCost >= 0 &&
    isCount(value.messages),
  'composerCost totals are malformed',
);

const lastSchema = validator(
  (value) =>
    value === null ||
    (typeof value === 'object' &&
      isNumber(value.cost) &&
      typeof value.peak === 'boolean' &&
      typeof value.model === 'string' &&
      isNumber(value.time)),
  'composerCost last entry is malformed',
);

const stateSchema = {
  parse(value) {
    if (value === null || typeof value !== 'object') throw new Error('composerCost state is malformed');
    const state = {
      totals: totalsSchema.parse(value.totals),
      last: lastSchema.parse(value.last ?? null),
      seen: {},
    };
    if (value.seen !== null && typeof value.seen === 'object') {
      for (const key of Object.keys(value.seen)) if (value.seen[key] === true) state.seen[key] = true;
    }
    return state;
  },
};

const estimationSchema = validator(
  (value) =>
    value !== null &&
    typeof value === 'object' &&
    PEAK_MODES.includes(value.peakMode) &&
    isNumber(value.peakRate) &&
    value.peakRate > 0 &&
    value.peakRate <= 1 &&
    typeof value.defaultModel === 'string' &&
    Array.isArray(value.peakWindows) &&
    value.peakWindows.every(
      (window) => Array.isArray(window) && window.length === 2 && isNumber(window[0]) && isNumber(window[1]),
    ) &&
    value.prices !== null &&
    typeof value.prices === 'object',
  'composerCost estimation is malformed',
);

const viewSchema = {
  /** Validate in place and hand the same object back: publishing allocates nothing. */
  parse(value) {
    if (value === null || typeof value !== 'object') throw new Error('composerCost view is malformed');
    totalsSchema.parse(value.totals);
    lastSchema.parse(value.last ?? null);
    estimationSchema.parse(value.estimation);
    return value;
  },
};

const emptyTotals = () => ({ input: 0, cacheRead: 0, output: 0, cost: 0, peakCost: 0, valleyCost: 0, messages: 0 });

/** Is one instant inside a peak window? Weekends are always off-peak. */
export function isPeakHour(time, windows = DEFAULT_PEAK_WINDOWS) {
  const ms = typeof time === 'number' ? time : Date.now();
  const beijing = new Date(ms + BEIJING_OFFSET_MS);
  const day = beijing.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = beijing.getUTCHours();
  return windows.some((window) => hour >= window[0] && hour < window[1]);
}

/** Price three token buckets; a valley message bills `peakRate` of the peak rate. */
export function computeCost(input, cacheRead, output, price, peak, peakRate = DEFAULT_PEAK_RATE) {
  const rate = peak ? 1 : peakRate;
  return (input / 1e6 * price.cacheMiss + cacheRead / 1e6 * price.cacheHit + output / 1e6 * price.output) * rate;
}

/** Merge the row's config over the defaults without importing a schema library. */
function resolveConfig(config) {
  const raw = config !== null && typeof config === 'object' ? config : {};
  const prices = { ...DEFAULT_PRICES };
  if (raw.prices !== null && typeof raw.prices === 'object') {
    for (const [model, price] of Object.entries(raw.prices)) {
      if (price === null || typeof price !== 'object') continue;
      const merged = { ...(DEFAULT_PRICES[model] ?? { cacheHit: 0, cacheMiss: 0, output: 0 }) };
      for (const key of ['cacheHit', 'cacheMiss', 'output']) {
        if (isNumber(price[key]) && price[key] >= 0) merged[key] = price[key];
      }
      prices[model] = merged;
    }
  }
  const peakMode = PEAK_MODES.includes(raw.peakMode) ? raw.peakMode : 'auto';
  const peakRate = isNumber(raw.peakRate) && raw.peakRate > 0 && raw.peakRate <= 1 ? raw.peakRate : DEFAULT_PEAK_RATE;
  const defaultModel = typeof raw.defaultModel === 'string' && raw.defaultModel !== '' ? raw.defaultModel : DEFAULT_MODEL;
  let peakWindows = DEFAULT_PEAK_WINDOWS;
  if (
    Array.isArray(raw.peakWindows) &&
    raw.peakWindows.length > 0 &&
    raw.peakWindows.every((window) => Array.isArray(window) && window.length === 2 && isNumber(window[0]) && isNumber(window[1]))
  ) {
    peakWindows = raw.peakWindows.map((window) => [window[0], window[1]]);
  }
  return { prices, peakMode, peakRate, defaultModel, peakWindows };
}

/** Token buckets of one usage record (disjoint semantics: input excludes cache reads). */
function bucketsOf(usage) {
  return {
    input: isCount(usage.inputTokens) ? usage.inputTokens : 0,
    cacheRead: isCount(usage.cacheReadTokens) ? usage.cacheReadTokens : 0,
    output: isCount(usage.outputTokens) ? usage.outputTokens : 0,
  };
}

function makeProjection(config) {
  const { prices, peakMode, peakRate, defaultModel, peakWindows } = resolveConfig(config);
  const estimation = { peakMode, peakRate, defaultModel, peakWindows, prices };
  const isPeak = (time) => (peakMode === 'peak' ? true : peakMode === 'off-peak' ? false : isPeakHour(time, peakWindows));
  const warned = new Set();
  /** One cached view per state object keeps the registry's identity gate working. */
  const views = new WeakMap();

  return {
    key: 'composerCost',
    stateSchema,
    stateVersion: STATE_VERSION,
    init: () => ({ totals: emptyTotals(), last: null, seen: {} }),
    apply: (state, event) => {
      if (event.type !== 'assistant/message') return state;
      const usage = event.data?.usage;
      if (usage === undefined || usage === null) return state;
      const id = String(event.data?.message?.id ?? event.seq);
      if (state.seen[id] === true) return state;
      const source = event.data?.message?.source;
      const model = typeof source?.model === 'string' && source.model !== '' ? source.model : defaultModel;
      const price = prices[model];
      if (price === undefined && !warned.has(model)) {
        warned.add(model);
        console.warn(`[composer-statusbar] 模型 "${model}" 未配置价格，该条花费按 0 计；可在插件 config.prices 中补充。`);
      }
      const buckets = bucketsOf(usage);
      const peak = isPeak(event.time);
      const cost = price === undefined ? 0 : computeCost(buckets.input, buckets.cacheRead, buckets.output, price, peak, peakRate);
      const totals = {
        input: state.totals.input + buckets.input,
        cacheRead: state.totals.cacheRead + buckets.cacheRead,
        output: state.totals.output + buckets.output,
        cost: state.totals.cost + cost,
        peakCost: state.totals.peakCost + (peak ? cost : 0),
        valleyCost: state.totals.valleyCost + (peak ? 0 : cost),
        messages: state.totals.messages + 1,
      };
      return {
        totals,
        last: { cost, peak, model, time: event.time },
        seen: { ...state.seen, [id]: true },
      };
    },
    wire: {
      /** Lists do not need money; keep the summary lean. */
      summary: false,
      viewSchema,
      view: (state) => {
        const cached = views.get(state);
        if (cached !== undefined) return cached;
        const view = { totals: state.totals, last: state.last, estimation };
        views.set(state, view);
        return view;
      },
    },
  };
}

/** Plugin entry: register the projection and let the fiber own its cleanup. */
export function apply(ctx, config) {
  ctx.sessionProjections.register(makeProjection(config));
}
