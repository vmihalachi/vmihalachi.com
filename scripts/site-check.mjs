#!/usr/bin/env node
// site-check.mjs [site-dir] [--config site-check.json] [--list]
//
// Static checks on a BUILT site (its dist folder), for the rules every one of the owner's sites keeps. No
// dependencies, Node 22 or later. The canonical copy lives in agent-setup; a site keeps a byte-identical copy at
// scripts/site-check.mjs (agent-setup's check.sh compares them) and its own site-check.json next to package.json.
//
//   range-media   an @media query in range syntax (`width<=720px`): Safari before 16.4 ignores it, so iPhones on
//                 iOS 15 to 16.3 get the desktop layout. Set build.cssTarget to include safari15 and ios15.
//   font-floor    a font-size that can render under the floor (16px; 14px inside a drawing), evaluated at viewport
//                 widths 320 and 1920 with custom properties resolved to their smallest definition.
//   font-relative a font-size under 1em or 100%: it shrinks whatever it inherits.
//   font-unknown  a font-size this script cannot evaluate; allow it with the measured size in `why`.
//                 A rule whose selector is only element names (`sub,sup` in a reset) is skipped by the three font
//                 rules while no page has such an element.
//   uppercase     text-transform: uppercase.
//   tracking      letter-spacing of 0.08em or more (or 1.5px or more), in any value the stylesheets give a custom
//                 property it is set through (`letter-spacing: var(--tracking-widest)`).
//   inter         Inter as the first font family.
//   side-bar      a border of 3px or more on one side only (the coloured bar on one side of a card).
//   blink         an endless blink, pulse or ping animation (the blinking status dot).
//   eyebrow       an element whose class says eyebrow, kicker or overline.
//   heading-em    an <em> or <i> inside an h1, h2 or h3 (the one italic word in a heading).
//
// site-check.json (all keys optional):
//   {"dist": "dist", "floor": 16, "drawingFloor": 14,
//    "drawings": [{"selector": "^\\.mock ", "why": "labels drawn inside the phone mock-up"}],
//    "allow": [{"rule": "uppercase", "selector": "^\\.zine-title$", "why": "the zine's own masthead"}],
//    "off": [{"rule": "uppercase", "why": "the zine is set in capitals: the owner's design, see AGENTS.md"}]}
// `selector` is a regular expression tested against the rule's selector (for eyebrow and heading-em, against the
// tag's text). Every `allow` and `drawings` entry needs one: without it the entry would match every selector. Every
// entry needs a `why`, and an entry that matches nothing fails the check, so an exception never outlives what it
// excused.
//
// Exit code: 0 clean, 1 findings, 2 usage or configuration error.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const RULES = [
  "range-media", "font-floor", "font-relative", "font-unknown", "uppercase", "tracking", "inter", "side-bar",
  "blink", "eyebrow", "heading-em",
];
// The rules a site may turn off whole, because its own design is built on what they flag (a zine set in capitals).
// The browser-support and legibility rules can only be excused selector by selector.
export const OFFABLE = ["uppercase", "tracking", "inter", "side-bar", "blink"];
const WIDTHS = [320, 1920];
const HEIGHT = 800;
const KEYWORDS = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
const SKIP = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);
const NESTING_AT = /^@(media|supports|layer|container|scope|starting-style|document)\b/i;

/** The style rules of a stylesheet: {selector, at: [at-rule preludes], decls: [[property, value]]}. Handles nesting. */
export function parseCss(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  const stack = [{ selector: "", at: [], decls: [], skip: false }];
  let buffer = "";
  const declaration = () => {
    const frame = stack[stack.length - 1];
    const colon = buffer.indexOf(":");
    if (colon > 0 && !frame.skip) {
      frame.decls.push([buffer.slice(0, colon).trim().toLowerCase(), buffer.slice(colon + 1).trim()]);
    }
    buffer = "";
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' || char === "'") {
      let end = i + 1;
      while (end < text.length && text[end] !== char) end += text[end] === "\\" ? 2 : 1;
      buffer += text.slice(i, end + 1);
      i = end;
    } else if (char === "{") {
      const prelude = buffer.trim().replace(/\s+/g, " ");
      buffer = "";
      const parent = stack[stack.length - 1];
      if (prelude.startsWith("@")) {
        const nests = NESTING_AT.test(prelude);
        stack.push({ selector: parent.selector, at: [...parent.at, prelude], decls: [], skip: parent.skip || !nests, own: false });
      } else {
        const selector = !parent.selector ? prelude
          : prelude.includes("&") ? prelude.replaceAll("&", parent.selector) : `${parent.selector} ${prelude}`;
        stack.push({ selector, at: parent.at, decls: [], skip: parent.skip, own: true });
      }
    } else if (char === "}") {
      declaration();
      const frame = stack.length > 1 ? stack.pop() : stack[0];
      if (frame.decls.length && !frame.skip) rules.push({ selector: frame.selector, at: frame.at, decls: frame.decls });
      frame.decls = [];
    } else if (char === ";") {
      declaration();
    } else {
      buffer += char;
    }
  }
  return rules;
}

/** The at-rule preludes of a stylesheet, including the ones parseCss looks inside. */
export function atRules(css) {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/@[a-z-]+[^{};]*(?=\{)/gi)].map((m) => m[0].trim());
}

function tokenize(value) {
  const tokens = [];
  const pattern = /\s+|([+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)([a-z%]*)|(--[\w-]+|[a-z][\w-]*)|([(),*/+-])/gi;
  let last = 0;
  let spaced = true;
  for (const match of value.matchAll(pattern)) {
    if (match.index !== last) return null; // something this tokenizer doesn't know
    last = match.index + match[0].length;
    if (match[1] !== undefined) {
      const previous = tokens[tokens.length - 1];
      const signed = /^[+-]/.test(match[1]);
      // `1px -2px` never occurs in a font-size; a sign glued to a value after another value is an operator.
      if (signed && previous && (previous.type === "number" || previous.value === ")") && !spaced) {
        tokens.push({ type: "op", value: match[1][0] });
        tokens.push({ type: "number", n: Number(match[1].slice(1)), unit: match[2].toLowerCase() });
      } else {
        tokens.push({ type: "number", n: Number(match[1]), unit: match[2].toLowerCase() });
      }
    } else if (match[3] !== undefined) {
      tokens.push({ type: "ident", value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: "op", value: match[4] });
    }
    spaced = match[0].trim() === "";
  }
  return last === value.length ? tokens : null;
}

const UNKNOWN = Symbol("unknown");
const length = (px, em = 0) => ({ px, em });

function unitValue(n, unit, width) {
  switch (unit) {
    case "": return { n };
    case "px": return length(n);
    case "rem": return length(n * 16);
    case "pt": return length((n * 4) / 3);
    case "em": return length(0, n);
    case "%": return length(0, n / 100);
    case "vw": case "svw": case "lvw": case "dvw": case "vi": return length((n * width) / 100);
    case "vh": case "svh": case "lvh": case "dvh": case "vb": return length((n * HEIGHT) / 100);
    case "vmin": return length((n * Math.min(width, HEIGHT)) / 100);
    case "vmax": return length((n * Math.max(width, HEIGHT)) / 100);
    // A container can be any width, so a container unit alone has no smallest size: only a clamp() or max() bounds it.
    case "cqw": case "cqh": case "cqi": case "cqb": case "cqmin": case "cqmax": return length(0);
    default: return UNKNOWN;
  }
}

/** One scalar to compare lengths by, or UNKNOWN when they mix absolute and relative parts. */
function comparable(values) {
  if (values.some((v) => v === UNKNOWN || v.n !== undefined)) return UNKNOWN;
  if (values.every((v) => v.em === 0)) return "px";
  if (values.every((v) => v.px === 0)) return "em";
  return UNKNOWN;
}

/** `value` at one viewport width: {n} for a plain number, else {px, em}. Throws UNKNOWN. */
function evaluate(value, vars, width, seen) {
  const text = value.replace(/!important\s*$/i, "").trim();
  const keyword = text.toLowerCase();
  if (keyword in KEYWORDS) return length(KEYWORDS[keyword]);
  if (keyword === "smaller") return length(0, 0.833);
  if (keyword === "larger") return length(0, 1.2);
  const tokens = tokenize(text);
  if (!tokens || !tokens.length) throw UNKNOWN;
  let position = 0;
  const peek = () => tokens[position];
  const take = (expected) => {
    const token = tokens[position];
    if (!token || (expected && token.value !== expected)) throw UNKNOWN;
    position++;
    return token;
  };
  const args = () => {
    const list = [];
    take("(");
    if (peek()?.value !== ")") {
      list.push(sum());
      while (peek()?.value === ",") { take(","); list.push(sum()); }
    }
    take(")");
    return list;
  };
  const pick = (values, chooser) => {
    if (values.length && values.every((v) => v.n !== undefined)) return values.reduce((a, b) => (chooser(a.n, b.n) ? a : b));
    const by = comparable(values);
    if (by === UNKNOWN) throw UNKNOWN;
    return values.reduce((a, b) => (chooser(a[by], b[by]) ? a : b));
  };
  const primary = () => {
    const token = take();
    if (token.type === "number") {
      const result = unitValue(token.n, token.unit, width);
      if (result === UNKNOWN) throw UNKNOWN;
      return result;
    }
    if (token.value === "(") { position--; const [inner] = args(); return inner; }
    if (token.value === "-" || token.value === "+") {
      const inner = primary();
      const sign = token.value === "-" ? -1 : 1;
      return inner.n !== undefined ? { n: sign * inner.n } : length(sign * inner.px, sign * inner.em);
    }
    if (token.type !== "ident") throw UNKNOWN;
    const name = token.value.toLowerCase();
    if (name === "var") {
      take("(");
      const property = take();
      let fallback;
      if (peek()?.value === ",") { take(","); fallback = sum(); }
      take(")");
      if (property.type !== "ident" || seen.has(property.value)) throw UNKNOWN;
      const definitions = vars.get(property.value);
      if (!definitions?.length) { if (fallback) return fallback; throw UNKNOWN; }
      // The smallest of every value the stylesheets give the property: which one applies depends on the cascade.
      return pick(definitions.map((d) => evaluate(d, vars, width, new Set([...seen, property.value]))), (a, b) => a <= b);
    }
    if (name === "calc") { const [inner] = args(); return inner; }
    if (name === "min") return pick(args(), (a, b) => a <= b);
    if (name === "max") return pick(args(), (a, b) => a >= b);
    if (name === "clamp") {
      const [low, preferred, high] = args();
      if (!high) throw UNKNOWN;
      return pick([pick([low, preferred], (a, b) => a >= b), high], (a, b) => a <= b);
    }
    throw UNKNOWN;
  };
  const product = () => {
    let left = primary();
    while (peek()?.value === "*" || peek()?.value === "/") {
      const operator = take().value;
      const right = primary();
      if (operator === "*") {
        if (left.n !== undefined && right.n !== undefined) left = { n: left.n * right.n };
        else if (left.n !== undefined) left = length(right.px * left.n, right.em * left.n);
        else if (right.n !== undefined) left = length(left.px * right.n, left.em * right.n);
        else throw UNKNOWN;
      } else {
        if (right.n === undefined || right.n === 0) throw UNKNOWN;
        left = left.n !== undefined ? { n: left.n / right.n } : length(left.px / right.n, left.em / right.n);
      }
    }
    return left;
  };
  function sum() {
    let left = product();
    while (peek()?.value === "+" || peek()?.value === "-") {
      const sign = take().value === "-" ? -1 : 1;
      const right = product();
      if ((left.n === undefined) !== (right.n === undefined)) throw UNKNOWN;
      left = left.n !== undefined ? { n: left.n + sign * right.n }
        : length(left.px + sign * right.px, left.em + sign * right.em);
    }
    return left;
  }
  const result = sum();
  if (position !== tokens.length) throw UNKNOWN;
  return result;
}

/**
 * The smallest size `value` can take: {px} or {em} (relative to the inherited size), null for a keyword that sets
 * nothing, UNKNOWN otherwise. `vars` maps a custom property to every value the stylesheets give it.
 */
export function smallest(value, vars) {
  if (SKIP.has(value.replace(/!important\s*$/i, "").trim().toLowerCase())) return null;
  let worst = null;
  for (const width of WIDTHS) {
    let result;
    try {
      result = evaluate(value, vars, width, new Set());
    } catch (error) {
      if (error === UNKNOWN) return UNKNOWN;
      throw error;
    }
    if (result.n !== undefined || (result.px !== 0 && result.em !== 0)) return UNKNOWN;
    if (worst === null) worst = result;
    else if ((worst.em === 0) !== (result.em === 0)) return UNKNOWN;
    else if (result.px < worst.px || result.em < worst.em) worst = result;
  }
  return worst;
}

/** The top-level parts of a value: split at whitespace outside parentheses and quotes, `/` as a part of its own. */
function parts(value) {
  const out = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (const char of value) {
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "(") {
      depth++;
    } else if (char === ")") {
      depth--;
    } else if (depth === 0 && (/\s/.test(char) || char === "/")) {
      if (current) out.push(current);
      current = "";
      if (char === "/") out.push("/");
      continue;
    }
    current += char;
  }
  if (current) out.push(current);
  return out;
}

/**
 * The font-size inside a `font` shorthand: the part before `/line-height`, else the first part that is a size.
 * undefined when the shorthand names none (`font: inherit`, a system font), null when this script cannot find it.
 */
export function shorthandSize(value, vars = new Map()) {
  const list = parts(value.replace(/!important\s*$/i, "").trim());
  const slash = list.indexOf("/");
  if (slash > 0) return list[slash - 1];
  if (list.length === 1 && !list[0].includes("(")) return undefined;
  return list.find((part) => {
    const size = smallest(part, vars);
    return size !== UNKNOWN && size !== null;
  }) ?? null;
}

function firstFamily(value) {
  return value.split(",")[0].trim().replace(/^["']|["']$/g, "").trim();
}

function oneSidedBars(decls) {
  const hits = [];
  const sides = /^border-(left|right|inline-start|inline-end)(-width)?$/;
  const everySide = decls.some(([p, v]) => (p === "border" || p === "border-width") && /\d/.test(v) && !/^0[a-z]*$/.test(v.trim()));
  for (const [property, value] of decls) {
    if (!sides.test(property) || everySide) continue;
    const width = value.match(/(?:^|\s)((?:\d*\.)?\d+)(px|rem|em)\b/);
    if (!width) continue;
    const px = Number(width[1]) * (width[2] === "px" ? 1 : 16);
    if (px >= 3 && !/\b(transparent|none|hidden)\b/.test(value)) hits.push(`${property}: ${value}`);
  }
  return hits;
}

/**
 * What a value can be: itself, or for a lone var() every value the stylesheets give that property (which one applies
 * depends on the cascade), else its fallback. Nothing for a property that has neither, or that names itself.
 */
function definitions(value, vars, seen = new Set()) {
  const match = value.replace(/!important\s*$/i, "").trim().match(/^var\(\s*(--[\w-]+)\s*(?:,([\s\S]*))?\)$/i);
  if (!match) return [value];
  if (seen.has(match[1])) return [];
  const given = vars.get(match[1]);
  if (!given?.length) return match[2] === undefined ? [] : definitions(match[2].trim(), vars, seen);
  return given.flatMap((one) => definitions(one, vars, new Set([...seen, match[1]])));
}

/** True for a letter-spacing of 0.08em, 1.5px or 0.09rem or more. */
function wide(value) {
  const match = value.match(/^([+-]?(?:\d*\.)?\d+)(em|px|rem)\b/i);
  const unit = match?.[2].toLowerCase();
  return Boolean(match) && ((unit === "em" && Number(match[1]) >= 0.08) || (unit === "px" && Number(match[1]) >= 1.5)
    || (unit === "rem" && Number(match[1]) >= 0.09));
}

/** False for an `allow` or `drawings` entry whose pattern would be `new RegExp(undefined)`, which matches every selector. */
const hasSelector = (entry) => typeof entry.selector === "string" && entry.selector !== "";

/** Every finding in the given stylesheets and pages: {rule, file, where, what}. */
export function inspect(sheets, pages, config = {}) {
  const floor = config.floor ?? 16;
  const drawingFloor = config.drawingFloor ?? 14;
  // A drawing without a selector puts nothing on the drawing floor; applyAllowances reports the entry.
  const drawings = (config.drawings ?? []).filter(hasSelector)
    .map((d) => ({ ...d, pattern: new RegExp(d.selector), used: false }));
  const findings = [];
  const add = (rule, file, where, what) => findings.push({ rule, file, where, what });
  const parsed = sheets.map(({ file, css }) => ({ file, css, rules: parseCss(css) }));
  const vars = new Map();
  for (const { rules } of parsed) {
    for (const { decls } of rules) {
      for (const [property, value] of decls) {
        if (property.startsWith("--")) vars.set(property, [...(vars.get(property) ?? []), value]);
      }
    }
  }
  const markup = pages.map(({ html }) => html).join("\n");
  const unused = new Map();
  /** True for a selector made only of element names of which no page has one: a reset's rule for nothing. */
  const stylesNothing = (selector) => {
    if (!unused.has(selector)) {
      const names = selector.split(",").map((name) => name.trim());
      unused.set(selector, names.every((name) => /^[a-z][a-z0-9]*$/i.test(name))
        && !names.some((name) => new RegExp(`<${name}[\\s/>]`, "i").test(markup)));
    }
    return unused.get(selector);
  };
  for (const { file, css, rules } of parsed) {
    for (const prelude of atRules(css)) {
      if (/^@media\b/i.test(prelude) && /[<>]/.test(prelude)) add("range-media", file, prelude, "range syntax");
    }
    for (const { selector, at, decls } of rules) {
      const where = at.length ? `${selector} (${at.join(" ")})` : selector;
      for (const [property, value] of decls) {
        const size = property === "font-size" ? value : property === "font" ? shorthandSize(value, vars) : undefined;
        if (size !== undefined && !stylesNothing(selector)) {
          const drawing = drawings.find((d) => d.pattern.test(selector));
          if (drawing) drawing.used = true;
          const least = size === null ? UNKNOWN : smallest(size, vars);
          const minimum = drawing ? drawingFloor : floor;
          if (least === UNKNOWN) add("font-unknown", file, where, `${property}: ${value}`);
          else if (least && least.em === 0 && least.px < minimum - 0.01) {
            add("font-floor", file, where, `${property}: ${value} is ${+least.px.toFixed(2)}px at its smallest, under ${minimum}px`);
          } else if (least && least.px === 0 && least.em < 0.999) {
            add("font-relative", file, where, `${property}: ${value} is ${+least.em.toFixed(3)} of the inherited size`);
          }
        }
        if (property === "text-transform" && /^uppercase\b/i.test(value)) add("uppercase", file, where, `${property}: ${value}`);
        if (property === "letter-spacing" && definitions(value, vars).some(wide)) add("tracking", file, where, `${property}: ${value}`);
        if ((property === "font-family" || /^--[\w-]*font[\w-]*$/.test(property)) && /^inter(\s+(variable|tight|display))?$/i.test(firstFamily(value))) {
          add("inter", file, where, `${property}: ${value}`);
        }
        if ((property === "animation" || property === "animation-name") && /\b[\w-]*(blink|pulse|ping)[\w-]*\b/i.test(value)
          && (property === "animation-name" ? decls.some(([p, v]) => /^animation(-iteration-count)?$/.test(p) && /\binfinite\b/.test(v)) : /\binfinite\b/.test(value))) {
          add("blink", file, where, `${property}: ${value}`);
        }
      }
      for (const bar of oneSidedBars(decls)) add("side-bar", file, where, bar);
    }
  }
  for (const { file, html } of pages) {
    const body = withoutCode(withoutComments(html));
    for (const [tag, , classes] of body.matchAll(/<[a-z][\w-]*\b[^>]*?\sclass\s*=\s*(["'])([^"']*)\1[^>]*>/gi)) {
      if (/(^|[\s_-])(eyebrow|kicker|overline)([\s_-]|$)/i.test(classes)) add("eyebrow", file, tag.slice(0, 120), `class="${classes}"`);
    }
    for (const [whole, , inner] of body.matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)) {
      if (/<(em|i)\b/i.test(inner)) add("heading-em", file, whole.replace(/\s+/g, " ").slice(0, 160), "an italic word inside a heading");
    }
  }
  for (const drawing of drawings) {
    if (!drawing.used) add("config", "site-check.json", `drawings: ${drawing.selector}`, "matches no font-size rule: remove the entry");
  }
  return findings;
}

/** Splits findings into the ones the config allows and the rest; an unused or unexplained entry is a finding. */
export function applyAllowances(findings, config = {}) {
  const problems = [];
  const entries = [];
  for (const [list, key] of [[config.allow ?? [], "allow"], [config.drawings ?? [], "drawings"]]) {
    for (const entry of list) {
      const label = `${key}: ${entry.rule ? `${entry.rule} ` : ""}${hasSelector(entry) ? entry.selector : "(no selector)"}`;
      if (typeof entry.why !== "string" || entry.why.trim().length < 10) {
        problems.push({ rule: "config", file: "site-check.json", where: label, what: "needs a `why` that says whose decision the exception is" });
      }
      if (!hasSelector(entry)) {
        problems.push({ rule: "config", file: "site-check.json", where: label, what: "needs a `selector`: a regular expression on the rule's selector" });
      }
      if (key === "allow") {
        if (!RULES.includes(entry.rule)) problems.push({ rule: "config", file: "site-check.json", where: label, what: `unknown rule; the rules are ${RULES.join(", ")}` });
        if (hasSelector(entry)) entries.push({ ...entry, label, pattern: new RegExp(entry.selector), used: false });
      }
    }
  }
  const off = new Map();
  for (const entry of config.off ?? []) {
    const label = `off: ${entry.rule}`;
    if (typeof entry.why !== "string" || entry.why.trim().length < 10) {
      problems.push({ rule: "config", file: "site-check.json", where: label, what: "needs a `why` that says whose decision it is" });
    }
    if (!OFFABLE.includes(entry.rule)) {
      problems.push({ rule: "config", file: "site-check.json", where: label, what: `only ${OFFABLE.join(", ")} can be turned off; allow single selectors for the rest` });
    } else off.set(entry.rule, false);
  }
  const kept = findings.filter((finding) => {
    if (off.has(finding.rule)) { off.set(finding.rule, true); return false; }
    const entry = entries.find((e) => e.rule === finding.rule && e.pattern.test(finding.where));
    if (entry) entry.used = true;
    return !entry;
  });
  for (const [rule, used] of off) {
    if (!used) problems.push({ rule: "config", file: "site-check.json", where: `off: ${rule}`, what: "the site has no such finding: remove the entry" });
  }
  for (const entry of entries) {
    if (!entry.used && RULES.includes(entry.rule)) {
      problems.push({ rule: "config", file: "site-check.json", where: entry.label, what: "matches no finding: remove the entry" });
    }
  }
  return [...kept, ...problems];
}

function files(dir, extension) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path, extension);
    return entry.name.endsWith(extension) ? [path] : [];
  });
}

/**
 * `html` without what `pattern` matches. One pass can leave a new match where the two sides of a removed piece meet
 * (`<!-<!-- a -->- b -->`), so it runs until nothing changes.
 */
function without(html, pattern) {
  let before;
  do {
    before = html;
    html = html.replace(pattern, "");
  } while (html !== before);
  return html;
}

const withoutComments = (html) => without(html, /<!--[\s\S]*?-->/g);
const withoutCode = (html) => without(html, /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi);

/** The stylesheets (files, <style> blocks, style attributes) and pages of a built site. */
export function readSite(dist) {
  const sheets = files(dist, ".css").map((path) => ({ file: relative(dist, path), css: readFileSync(path, "utf8") }));
  const pages = files(dist, ".html").map((path) => ({ file: relative(dist, path), html: readFileSync(path, "utf8") }));
  for (const { file, html } of pages) {
    const visible = withoutComments(html);
    const blocks = [...visible.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map((m) => m[1]);
    const inline = [...withoutCode(visible)
      .matchAll(/<([a-z][\w-]*)\b[^>]*?\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)]
      .map((m) => `${m[1]}[style] { ${m[2] ?? m[3]} }`);
    const css = [...blocks, ...inline].join("\n");
    if (css.trim()) sheets.push({ file: `${file} (inline)`, css });
  }
  return { sheets, pages };
}

export function main(argv, print = console.log) {
  const args = [...argv];
  let configPath;
  let list = false;
  const positional = [];
  while (args.length) {
    const arg = args.shift();
    if (arg === "--config") configPath = args.shift();
    else if (arg === "--list") list = true;
    else if (arg.startsWith("-")) { print("Usage: site-check.mjs [site-dir] [--config site-check.json] [--list]"); return 2; }
    else positional.push(arg);
  }
  const site = resolve(positional[0] ?? ".");
  configPath = resolve(configPath ?? join(site, "site-check.json"));
  let config = {};
  if (existsSync(configPath)) {
    try {
      config = JSON.parse(readFileSync(configPath, "utf8"));
    } catch (error) {
      print(`site-check: ${configPath} is not JSON: ${error.message}`);
      return 2;
    }
  }
  const dist = resolve(site, config.dist ?? "dist");
  if (!existsSync(dist)) {
    print(`site-check: no built site at ${dist}: build it first.`);
    return 2;
  }
  const { sheets, pages } = readSite(dist);
  if (!sheets.length || !pages.length) {
    print(`site-check: ${dist} has ${sheets.length} stylesheets and ${pages.length} pages; nothing to check is a failure.`);
    return 2;
  }
  let findings;
  try {
    findings = list ? inspect(sheets, pages, config) : applyAllowances(inspect(sheets, pages, config), config);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    print(`site-check: a selector in ${configPath} is not a regular expression: ${error.message}`);
    return 2;
  }
  const seen = new Set();
  for (const { rule, file, where, what } of findings) {
    const line = `${rule}: ${file}: ${where}: ${what}`;
    if (!seen.has(line)) print(line);
    seen.add(line);
  }
  print(`site-check: ${sheets.length} stylesheets, ${pages.length} pages, ${seen.size} findings${list ? " (allowances not applied)" : ""}`);
  return seen.size ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
