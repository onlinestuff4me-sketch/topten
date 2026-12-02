/* Drive the prototype end to end in a real browser at iPhone size.
   Tests judge behaviour; the screenshots this also writes judge layout.
   A run that cannot fail proves nothing, so every step asserts.

   Run:  npm i playwright && node drive.js [baseURL]
   Posters are served from POSTER_MIRROR if set (see build_catalog.py); this
   container cannot reach image.tmdb.org from Chromium, a real phone can. */
const { chromium, devices } = require('playwright');
const fs = require('fs');

/* Chromium: an explicit CHROMIUM wins, then this machine's pre-installed
   browser, then Playwright's own download. The path was hard-coded once and
   worked only on the box it was written on — CI has its browser somewhere
   else. */
const CHROME = process.env.CHROMIUM
  || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);

const BASE = process.argv[2] || 'http://127.0.0.1:8788';
const SHOTS = process.env.SHOTS || './shots';
/* NO POSTER MIRROR BY DEFAULT, which is deliberate and is the whole point.

   `posters/` is gitignored, so CI has no mirror: every poster 404s and every
   image on every screen is broken. A developer machine that has run
   build_catalog.py has all 7,018 files. When the DEFAULT was the mirror, the
   local run and the CI run were two different products wearing the same 488
   green ticks - and on 2026-11-18 that sent a green local run into a red main,
   because the add animation clones the card's poster and there was no longer
   a poster to clone.

   The fix is to make the default the STRICTER world rather than the more
   comfortable one. This suite now runs the way CI runs, always, so a green
   run here means a green run there. It also halves the pre-push cost: the
   protocol was two full runs, one per mirror mode, at 130s and 118s.

   Set POSTER_MIRROR to run with artwork. Almost nothing needs to - the
   splash contrast probe forces every poster to #fff before measuring, so it
   does not care, and REVIEW IMAGES ARE NOT THIS FILE'S JOB any more:

     node shots.js review      stills and GIFs, with artwork, coverage checked

   What that leaves uncovered here is a layout fault that only appears when
   images DO load. `shots.js` reports poster coverage and horizontal overflow
   on every capture, which is where that now gets caught. */
const MIRROR = process.env.POSTER_MIRROR || null;
const mirrorFiles = (() => {
  if (!MIRROR) return 0;
  let n = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }))
    e.isDirectory() ? walk(`${d}/${e.name}`) : n++; };
  try { walk(MIRROR); } catch { /* asked for, but not there */ }
  return n;
})();
console.log(mirrorFiles
  ? `poster mirror: ${mirrorFiles} files — artwork will render (NOT how CI runs)`
  : 'poster mirror: none — every poster 404s, which is how CI runs');


/* The inscription, read off the badge itself.

   It used to be read from a separate line of DOM text under the badge. The
   reveal now strikes it onto the badge's ribbon, letter by letter, which is
   what design.md's `revealSequence` always specified ("inscription last,
   letter-by-letter") and what every other surface already drew. Reading the
   drawn tspans is also the stronger assertion: it proves the words are ON
   the artifact rather than merely somewhere on the screen. */
const badgeInscription = page => page.evaluate(() => {
  const t = document.querySelector('.vault #l-ribbon text');
  return t ? t.textContent.trim() : '';
});


/* ── 44x44, hit-tested ──────────────────────────────────────────────────────
   AGENTS.md sets a 44x44pt floor on touch targets. It had never been
   measured, and a sweep found 62 controls under it - including the ten
   sheet's reorder arrows, which design.md names as the ACCESSIBLE path for
   ranking ("Ranking must be fully operable without drag").

   This does not measure the element's box. A control may look 32px tall and
   carry a larger hit area through padding, a label or a pseudo-element -
   that is what Apple's own small controls do, and a box measurement calls
   those failures. It asks the real question: if a thumb lands anywhere in
   the 44x44 region centred on this control, does the tap reach it.

   Three things the test had to learn, each of which made it lie first:

   - EDGE MIDPOINTS, not corners. The corners of a 44x44 square fall outside
     a 64x44 pill's rounded ends - a point 21px left and 21px up from a
     filter chip's centre is 23.5px from the arc centre and the radius is 22
     - so a corner test failed every pill in the app however large.
   - SKIP WHAT IS OCCLUDED. A control behind an open sheet or under the dock
     is unreachable by design; counting those buried the real findings under
     a hundred false ones. The tab bar is the same kind of fixed chrome and
     joined the list on 2026-12-02, when the picker's cold start entered the
     sweep and a row scrolled under the bar was reported as a 44pt failure.
     The bar's own buttons are inside it, so they are still judged.
   - SKIP WHAT RUNS OFF THE SCREEN. A probe point clamped to the viewport
     edge lands on whatever is there and reports a miss nobody caused.

   It catches the opposite fault for free: if a fix gives one control an
   expanded area that covers a neighbour's edge, the neighbour fails. A
   target that silently steals its neighbour's taps is worse than a small
   one, which is why the stacked reorder arrows were fixed by growing the
   row rather than by overlapping hit areas. */
/* Backslashes in here are DOUBLED on purpose.

   These checks are template literals evaluated in the page, and a template
   literal processes escapes before the browser ever sees the text: `\(`
   becomes `(` and `\s` becomes the letter `s`. That silently turned

       /rgba?\\(([^)]+)\\)/      into      /rgba?(([^)]+))/

   so parsing "rgb(201, 162, 39)" captured "(201, 162, 39", Number() of that
   is NaN, every contrast ratio was NaN, and `NaN < need` is false - the
   check examined every element on every screen and could not report a
   failure if one existed. It passed a deliberately planted 2.1:1 element.

   This is the third escape-in-a-template bug today (a backtick quoting a CSS
   selector closed badge.js's string; another closed this file's). The rule:
   nothing inside one of these strings is read by a JS parser the way it
   looks. Double every backslash, and never use a backtick. */

/* ── VoiceOver: every control named, every rank spoken ──────────────────────
   AGENTS.md: "VoiceOver pass on every new screen; ranked positions announced
   meaningfully." design.md: "Rank announced semantically: 'Number one: Pulp
   Fiction' - numerals are never unlabeled decoration."

   A screen reader cannot be run here, but what it would read can be checked:
   every interactive control resolves to an accessible name, and no rank
   numeral is left as a bare digit. Name resolution follows the spec's order
   - aria-labelledby, aria-label, content, title - which is enough to catch a
   control with nothing at all.

   Two things this found. The discover cards' preview strips read as
   "1 2 3 4 5 6" with nothing attached, and the splash's hero grid read as
   "1 2 3 4 5 6 7 8 9 10" on the first screen of the app. Both are now a
   single labelled image announcing their list in order, because six or ten
   separate announcements ahead of a card's own call to action would bury it.

   Backslashes are doubled in here. See the banner above TAP_SWEEP. */
const VO_SWEEP = `(() => {
  const nameOf = el => {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = by.split(/\\s+/).map(id => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
      if (t) return t;
    }
    const al = el.getAttribute('aria-label');
    if (al && al.trim()) return al.trim();
    if (el.tagName === 'IMG') return (el.getAttribute('alt') || '').trim();
    if (el.tagName === 'INPUT') {
      const ph = el.getAttribute('placeholder');
      const lab = el.labels && el.labels[0];
      if (lab && lab.textContent.trim()) return lab.textContent.trim();
      if (ph && ph.trim()) return ph.trim();
      return (el.value || '').trim();
    }
    const txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    if (txt) return txt;
    return (el.getAttribute('title') || '').trim();
  };

  const unnamed = [], hiddenTrap = [], bareNumerals = [];
  for (const el of document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]')) {
      hiddenTrap.push({ sel: el.tagName.toLowerCase() + '.' + String(el.className).split(/\\s+/)[0],
                        name: nameOf(el).slice(0, 24) });
      continue;
    }
    const n = nameOf(el);
    if (!n) unnamed.push({
      sel: el.tagName.toLowerCase() + '.' + String(el.className).split(/\\s+/)[0],
      w: Math.round(r.width), h: Math.round(r.height),
      html: el.outerHTML.replace(/\\s+/g, ' ').slice(0, 70),
    });
  }

  /* A rank numeral on its own is "1" to a screen reader. It needs either an
     aria-label that says what it ranks, or a container that carries the whole
     sentence. */
  for (const el of document.querySelectorAll('.num, .rk, .rank, .slotmini .gh, .mini b, .strip b')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const txt = (el.textContent || '').trim();
    if (!/^\\d+$/.test(txt)) continue;
    const hidden = el.getAttribute('aria-hidden') === 'true' || !!el.closest('[aria-hidden="true"]');
    const labelled = !!el.getAttribute('aria-label');
    let owned = false;
    for (let n = el.parentElement; n; n = n.parentElement) {
      if (n.getAttribute && (n.getAttribute('aria-label') || n.getAttribute('role') === 'listitem'
          || n.tagName === 'LI' || n.tagName === 'BUTTON')) { owned = true; break; }
    }
    if (!hidden && !labelled && !owned) bareNumerals.push({
      sel: el.tagName.toLowerCase() + '.' + String(el.className).split(/\\s+/)[0], txt,
      parent: el.parentElement ? el.parentElement.tagName.toLowerCase() + '.' + String(el.parentElement.className).split(/\\s+/)[0] : '-',
    });
  }

  // Images that are decorative must say so; images that carry meaning must
  // have alt text. An empty alt is correct for a poster beside its own title.
  const imgs = [...document.querySelectorAll('img')].filter(i => {
    const r = i.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && i.getAttribute('alt') === null;
  }).map(i => (i.src || '').slice(-28));

  return { unnamed, bareNumerals, hiddenTrap: hiddenTrap.slice(0, 4), imgsNoAlt: imgs.slice(0, 4) };
})()`;
/* Browse with two of your Top 10s compared: Crime of the 90s as a person
   would make it (partly shared with Mischa's and the most popular), and TV
   dramas, which the highest-rated ranking also has. Serialised into the page
   by page.evaluate, so it reaches nothing outside itself. */
const BROWSE_COMPARED = () => {
  const make = (crit, spread) => {
    const t = makeTopic(crit);
    const pool = CAT.filter(f => inTopic(f, t)).sort((a, b) => (b.vc || 0) - (a.vc || 0)).slice(0, 24);
    const ten = (spread ? [0, 3, 1, 6, 9, 4, 13, 17, 11, 21] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).map(i => pool[i]);
    return { topicId: t.id, title: listName(ten, t), domain: t.domain, ranked: ten.map(f => f.id) };
  };
  S.done = [make({ genre: 'Crime', decade: 1990 }, true), make({ domain: 'tv', genre: 'Drama' }, true)];
  S.tray = []; S.tab = 'browse'; S.scene = 'discover'; save(); render();
};
const TAP_SWEEP = `(() => {
  const SEL = 'button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])';
  const MIN = 44, out = [];
  let skipped = 0;
  for (const el of document.querySelectorAll(SEL)) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || el.disabled) continue;
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, h = MIN / 2 - 1;
    if (cy - h < 0 || cy + h > innerHeight || cx - h < 0 || cx + h > innerWidth) { skipped++; continue; }
    const at = document.elementFromPoint(cx, cy);
    if (at && !(at === el || el.contains(at))) {
      const over = at.closest('.dock, .tabs, .sheet, .vault, .scrim, .coach, .coachscrim, .sheet-in');
      if (over && !over.contains(el)) { skipped++; continue; }
    }
    let miss = 0, covered = false;
    for (const [x, y] of [[cx, cy], [cx, cy - h], [cx, cy + h], [cx - h, cy], [cx + h, cy]]) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !(hit === el || el.contains(hit))) {
        const ov = hit && hit.closest('.dock, .tabs, .sheet, .vault, .scrim, .coach, .coachscrim, .sheet-in');
        if (ov && !ov.contains(el)) { covered = true; break; }
        miss++;
      }
    }
    if (covered) { skipped++; continue; }
    if (!miss) continue;
    const at2 = document.elementFromPoint(cx, cy - h) || document.elementFromPoint(cx, cy);
    out.push({
      sel: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className
        ? '.' + el.className.split(/\\s+/).filter(Boolean)[0] : ''),
      w: Math.round(r.width), h: Math.round(r.height), miss,
      thief: at2 ? at2.tagName.toLowerCase() + '.' + String(at2.className).split(/\\s+/)[0] : 'null',
      label: (el.getAttribute('aria-label') || el.innerText || el.type || '').replace(/\\s+/g, ' ').trim().slice(0, 28),
    });
  }
  return { bad: out, skipped };
})()`;

async function sweepTaps(page, where, check) {
  const { bad, skipped } = await page.evaluate(TAP_SWEEP);
  const names = bad.map(b => `${b.sel} ${b.w}x${b.h} "${b.label}" <- ${b.thief}`).slice(0, 4).join('; ');
  check(bad.length === 0,
    `every target on ${where} takes a 44x44 tap (${skipped} occluded or off-screen, not judged)`
    + (bad.length ? ` — ${bad.length} do not: ${names}` : ''));
}


/* ── Dynamic Type ───────────────────────────────────────────────────────────
   AGENTS.md: "Dynamic Type from XS to accessibility sizes without truncation
   or overlap." On iOS that is the system text-size setting; in a browser the
   equivalent is the root font size, which every `rem` here follows. 16px is
   the default and iOS's accessibility sizes run to roughly double.

   Unmeasured until 2026-11-17, and it was failing on four screens. The worst
   was the splash: `.intro h1` had `white-space: nowrap` and a clamp whose
   floor is `2rem`, so at a 24px root the headline was 48px, ran 440px wide
   on a 393px screen, and the FIRST screen anybody sees scrolled sideways.

   What counts as a failure, and what deliberately does not:
     - the PAGE spilling sideways counts; a rail scrolling does not, that is
       what a rail is for
     - text clipped by its own box counts, unless it asked for an ellipsis
       or a -webkit-line-clamp - those are choices, not failures
     - a control pushed outside the viewport counts, unless it is inside a
       horizontal scroller

   Text is measured with a Range over the element's own text nodes rather
   than by scrollWidth: several controls carry a ::after that is wider than
   the button on purpose (the 44px hit areas), and scrollWidth counts it,
   which reported "Map clipped by 6px" at every size including the default. */
const DT_CHECK = `(() => {
  const doc = document.documentElement;
  const pageSpill = Math.round(doc.scrollWidth - doc.clientWidth);
  const clipped = [], offscreen = [];
  const inScroller = el => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const o = getComputedStyle(n).overflowX;
      if (o === 'auto' || o === 'scroll') return true;
    }
    return false;
  };
  for (const el of document.querySelectorAll('h1,h2,h3,p,span,button,label,div')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight * 3) continue;
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none') continue;
    if (/auto|scroll/.test(cs.overflowX + cs.overflowY)) continue;
    const range = document.createRange();
    let hi = null, lx = null, rx = null;
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      range.selectNodeContents(n);
      const b = range.getBoundingClientRect();
      if (b.width < 1 && b.height < 1) continue;
      hi = hi === null ? b.bottom : Math.max(hi, b.bottom);
      lx = lx === null ? b.left : Math.min(lx, b.left);
      rx = rx === null ? b.right : Math.max(rx, b.right);
    }
    if (hi === null) continue;
    const box = el.getBoundingClientRect();
    const pad = k => parseFloat(cs['padding' + k]) || 0;
    const overX = Math.round(Math.max(Math.max(0, (box.left + pad('Left')) - lx),
                                      Math.max(0, rx - (box.right - pad('Right')))));
    const overY = Math.round(Math.max(0, hi - (box.bottom - pad('Bottom'))));
    // A serif glyph's ink overhangs its box by a pixel or two; that is a
    // font, not a truncation.
    if (Math.max(overX, overY) > 3) clipped.push({
      sel: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className
        ? '.' + el.className.split(/\\s+/).filter(Boolean)[0] : ''),
      over: Math.max(overX, overY),
      text: el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 26),
    });
  }
  for (const el of document.querySelectorAll('button, a[href], input')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || inScroller(el)) continue;
    if (r.left < -1 || r.right > innerWidth + 1) offscreen.push({
      sel: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className
        ? '.' + el.className.split(/\\s+/).filter(Boolean)[0] : ''),
      text: (el.getAttribute('aria-label') || el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 22),
    });
  }
  const uniq = a => [...new Map(a.map(o => [o.sel + o.text, o])).values()];
  return { pageSpill, clipped: uniq(clipped).slice(0, 4), offscreen: uniq(offscreen).slice(0, 4) };
})()`;


/* ── Contrast at WCAG AA, light and dark ────────────────────────────────────
   AGENTS.md: "contrast at WCAG AA in both light and dark". Measured against
   the background a pixel is ACTUALLY painted on - walk up the ancestors
   compositing any translucent fill until something opaque is found - rather
   than the one the stylesheet nominally sets.

   Two exemptions, both deliberate. WCAG 1.4.3 excludes inactive controls, so
   a disabled button is skipped: the "Arrange" button at 0 of 10 measures
   2.2:1 and is meant to recede, while its enabled state is 5.2:1. And text
   sitting on artwork is skipped, because the backdrop is a photograph and
   this function can only reason about colours. */
const CONTRAST = `(() => {
  const lin = c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = ([r, g, b]) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
  const parse = s => {
    const m = /rgba?\\(([^)]+)\\)/.exec(s || '');
    if (!m) return null;
    const p = m[1].split(/[\\s,/]+/).filter(Boolean).map(Number);
    return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 };
  };
  const over = (fg, bg, a) => fg.map((c, i) => c * a + bg[i] * (1 - a));
  const bgOf = el => {
    let acc = null;
    for (let n = el; n; n = n.parentElement) {
      const p = parse(getComputedStyle(n).backgroundColor);
      if (!p || p.a === 0) continue;
      acc = acc === null ? { rgb: p.rgb, a: p.a }
                         : { rgb: over(acc.rgb, p.rgb, acc.a), a: acc.a + p.a * (1 - acc.a) };
      if (acc.a >= 0.99) return acc.rgb;
    }
    return acc ? acc.rgb : [255, 255, 255];
  };
  const out = [];
  let seen = 0;
  for (const el of document.querySelectorAll('h1,h2,h3,p,span,button,a,label,div,li')) {
    const r = el.getBoundingClientRect();
    /* NOT limited to the viewport. It used to skip anything below the fold,
       which meant a long screen was only ever contrast-checked down to its
       first screenful — and the prototype's own build stamp sat at 2.41:1
       for three months inside a footer that is below the fold everywhere
       except the two shortest screens in the app. A sweep that samples what
       happens to be on screen is a sweep of the top of the page. */
    if (r.width < 2 || r.height < 2) continue;
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    if (el.disabled || el.closest('[disabled]')) continue;
    let overArt = false;
    for (let n = el; n; n = n.parentElement) {
      if (n.tagName === 'DIV' && /card|hero-cell|mini|thumb|title-art/.test(String(n.className))) { overArt = true; break; }
    }
    if (overArt) continue;
    const fg = parse(cs.color); if (!fg) continue;
    seen++;
    const bg = bgOf(el);
    const f = fg.a < 1 ? over(fg.rgb, bg, fg.a) : fg.rgb;
    const L1 = lum(f), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
    const need = (px >= 24 || (bold && px >= 18.66)) ? 3 : 4.5;
    if (ratio + 0.05 < need) out.push({
      sel: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className
        ? '.' + el.className.split(/\\s+/).filter(Boolean)[0] : ''),
      ratio: Math.round(ratio * 100) / 100, need,
      text: el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 22),
    });
  }
  // The seen count guards against the worst kind of pass: a screen that did
  // not render, examined nothing and reported no problems. A check that is
  // green because it looked at an empty page is worse than no check.
  // (No backticks in here - this whole function is a template literal, and
  // quoting an identifier in one closes the string. Second time today.)
  return { seen, bad: [...new Map(out.map(o => [o.sel + o.text, o])).values()].slice(0, 5) };
})()`;


/* ── A books shelf never speaks like a film shelf ───────────────────────────
   design.md's rule: anything a domain says out loud belongs in DOMAINS, not
   in a string at the call site. Four instances have been caught this way and
   every one was invisible until a second domain existed - the noun, the axis
   label, the artwork word, and the title page's credit line, which said
   "DIRECTOR" over Jane Austen and offered "Where to watch" for a book.

   So this reads every visible string and every accessible name on the books
   flow and looks for a word only a film or television shelf should say. A
   book's own title or author may legitimately contain any word, so anything
   matching a real record on the shelf is allowed through. */
const FILM_WORDS = /\b(poster|posters|film|films|movie|movies|watched|watching|rewatch|screening|episode|season|network|studio|director|directed)\b/i;
const DOMAIN_SPEECH = `(() => {
  const out = [], seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    for (const n of el.childNodes) {
      if (n.nodeType !== 3) continue;
      const t = n.textContent.replace(/\\s+/g, ' ').trim();
      if (t && !seen.has(t)) { seen.add(t); out.push(t); }
    }
    const al = el.getAttribute && el.getAttribute('aria-label');
    if (al) { const t = al.replace(/\\s+/g, ' ').trim(); if (t && !seen.has(t)) { seen.add(t); out.push(t); } }
  }
  const own = CAT.filter(f => inTopic(f, S.topic))
    .flatMap(f => [f.t, f.d, ...(f.ca || [])]).filter(Boolean).map(x => String(x).toLowerCase());
  return { said: out, own };
})()`;

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  /* Browser viewports, not device sizes.

     A phone reports 393x852; Safari spends about 190px of that on its own
     chrome, so the page gets 393x659 — which is what
     `devices['iPhone 15 Pro'].viewport` says too. This suite used to resize
     to 393x852 before its layout assertions, measuring a screen 193px taller
     than any real one. That is not a harmless slack: the browse-screen budget
     check passed at 852 no matter what the header did, and only failed —
     correctly — once it was measured at 659.

     Smaller phone: 375x667 is the DEVICE; its page gets about 553. */
  const PHONE = { width: 393, height: 659 };
  const SMALL = { width: 375, height: 553 };
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], isMobile: true, hasTouch: true });
  const page = await ctx.newPage();

  await page.route('**://image.tmdb.org/t/p/**', route => {
    const m = MIRROR && route.request().url().match(/\/t\/p\/(w\d+)(\/.+)$/);
    const file = m && `${MIRROR}/${m[1]}${m[2]}`;
    if (file && fs.existsSync(file)) return route.fulfill({ path: file, contentType: 'image/jpeg' });
    // 404, not 204. Both are a missing image, but 204 is one wearing a success
    // code - it reads as "fine, empty" in a log and it is not fine.
    return route.fulfill({ status: 404, body: '' });
  });

  const errors = [];
  /* A MISSING POSTER IS NOT A PAGE ERROR, and with no mirror every poster is
     missing, so without this the "no page errors" gate fails on the suite's
     own stubs. It caught exactly that when the default flipped: 372 checks in,
     48 identical 404s.

     The filter is deliberately narrow - a resource-load failure whose URL is
     image.tmdb.org, which is the one thing this harness fakes. Every other
     console error still fails the gate, and `pageerror` is never filtered at
     all, because a thrown exception is a defect wherever it comes from.

     This replaces a `mutedConsole` flag that blanked ALL console errors for
     one section. A narrow, permanent filter beats a wide, temporary one: the
     flag would have hidden a real error raised in that window. */
  const FAKED = /image\.tmdb\.org/;
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    if (FAKED.test(m.location()?.url || '')) return;
    errors.push('console: ' + m.text());
  });
  const check = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg); console.log('  ok — ' + msg); };

  /* US spelling is a standing rule (specs/design.md, "Voice and spelling",
     2026-08-15). Scan everything a user can actually read — visible text plus
     the strings only assistive tech reads — not the source, so a British word
     baked into a template shows up wherever it renders.
     Two kinds of text on screen are not ours to spell and are subtracted
     before the match: catalog titles, which stay as their makers wrote them
     ("The Favourite", 2018), and whatever the user has typed into the search
     field, which the Now showing bar quotes back at them. What is left is the
     copy this repo wrote, which is the whole of what the rule ever claimed. */
  const BRITISH = /favourite|colour|centre|organis|apologise/i;
  const noBritishSpelling = async where => {
    const found = await page.evaluate(re => {
      const rx = new RegExp(re, 'i');
      let text = document.body.innerText + '\n';
      for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]'))
        text += ['aria-label', 'placeholder', 'title', 'alt']
          .map(a => el.getAttribute(a) || '').join(' ') + '\n';
      for (const f of (window.byId ? window.byId.values() : []))
        if (rx.test(f.t)) text = text.split(f.t).join(' ');
      const q = (window.S && window.S.q || '').trim();
      if (q && rx.test(q)) text = text.split(q).join(' ');
      const m = text.match(rx);
      return m ? text.slice(Math.max(0, m.index - 40), m.index + 40) : null;
    }, BRITISH.source);
    check(found === null, `no British spelling in what the user reads — ${where}` +
      (found === null ? '' : ` (found: …${found}…)`));
  };

  /* ── The words for the things (2026-11-18) ───────────────────────────────
     Mischa, on the achievement set: "I don't understand the last 4 badges. We
     should be really clear on our terms."

     He was right, and the cause was measurable: the You screen used THREE
     words for one object, and the four badges he could not read were exactly
     the four that leaned on the app's rarest words. Counted across six
     screens — "Top 10" 269 times, "Ten" 8 (all on one screen), "take" 3,
     "crowd" 2, "shelf" 2. A word that reaches a reader twice in a whole app
     is not vocabulary, it is a leak.

     `specs/design.md` now fixes one word per thing. This is the test that
     keeps it, because a rule with no test dies — "Ten" and "shelf" were both
     already settled in writing and both shipped anyway.

     Catalogue titles are subtracted first, exactly as the British-spelling
     sweep does: "The Shelf" would be a film's name, not our copy.

     Amended 2026-11-19. The second half of the pattern is a different bug
     with the same shape: not a competing word for a live thing, but the NAME
     OF A DELETED ONE. "Open your badge case" sat on the finished screen for
     a day after the badge case stopped existing, and the splash's own build
     line advertised it — because removing a system removes its code and
     leaves its copy. Every phrase here names something the app no longer
     does: a badge case, a badge to reveal, a thing to unlock.

     Amended 2026-11-22 (Mischa): "everything should be either a list (crime
     dramas) or a top ten (your top ten crime dramas)." So "list" now means
     the SUBJECT, and what a person makes is a Top 10. The third part of the
     pattern is every phrase that used "list" for somebody's ten, plus
     "topic", which the screens never showed and the badges did: your lists,
     lists finished, start a list, make this list, Top 10 lists, a topic.

     Amended 2026-12-02 (Mischa: "People by name alone; rankings by rule in
     plain words, signed by Top Ten"). The retired role line and the three
     retired ranking names, so none of them outlives the change that renamed
     it: made this app, Best known, Rated highest, Less obvious, and the three
     sentences that explained them. */
  const JARGON = /\b(a Ten|the Ten|your Ten|Tens|takes? on (a|the|this|somebody|someone)|the crowd|shelf|shelves|badge case|reveal your badge|badges? opened|unlock(s|ed)? (this|the) (badge|list|topic)|(your|my|first|own) lists?|lists? (finished|you made|from the community)|start a list|make (this|a|your) list|Top 10 lists?|topics?|made this app|best known|rated highest|less obvious|the ones most people have rated|ordered by score|well scored)\b/i;
  const noJargon = async where => {
    const found = await page.evaluate(re => {
      const rx = new RegExp(re, 'i');
      let text = document.body.innerText + '\n';
      for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]'))
        text += ['aria-label', 'placeholder', 'title', 'alt']
          .map(a => el.getAttribute(a) || '').join(' ') + '\n';
      for (const f of (window.byId ? window.byId.values() : []))
        if (rx.test(f.t)) text = text.split(f.t).join(' ');
      const q = (window.S && window.S.q || '').trim();
      if (q && rx.test(q)) text = text.split(q).join(' ');
      const m = text.match(rx);
      return m ? { word: m[0], near: text.slice(Math.max(0, m.index - 45), m.index + 45) } : null;
    }, JARGON.source);
    check(found === null,
      `only the agreed words reach a reader — ${where}`
      + (found === null ? '' : ` (found "${found.word}" in …${found.near.replace(/\s+/g, ' ')}…)`));
  };

  /* NO GENRE DIRECTORY ON BROWSE (2026-12-02, Mischa picked "Take it off
     Browse for now"). Genres stay in Make a Top 10. Asserted by what a reader
     would know the directory by, not by one class name, so a directory
     rebuilt under new names still fails: no heading about genres or a
     category, and every list Browse offers to open is one of the few in
     Today or Lists for you - the directory put every fillable genre on the
     page as a tile. */
  const noGenreDirectory = async where => {
    const dir = await page.evaluate(() => {
      const links = [...document.querySelectorAll('#app [data-topicpage]')];
      return {
        heads: [...document.querySelectorAll('#app h2, #app h3')].map(h => h.textContent.trim())
          .filter(t => /genre|^(movies|shows|tv shows|books)$/i.test(t)),
        links: links.length,
        stray: links.filter(l => !l.closest('.today-slot, [aria-labelledby="b-next"]')).length,
      };
    });
    check(dir.heads.length === 0 && dir.stray === 0 && dir.links <= 6,
      `Browse has no genre directory — ${where} (${dir.links} lists to open, all in Today or `
      + `Lists for you` + (dir.heads.length ? `; but found "${dir.heads[0]}"` : '')
      + (dir.stray ? `; ${dir.stray} outside them` : '') + ')');
  };

  // Stack's splash rule, inherited: the first screen must be instant, so it
  // may not depend on a third party being up.
  const apiCalls = [];
  page.on('request', r => { if (/api\.themoviedb\.org/.test(r.url())) apiCalls.push(r.url()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });

  // ── Intro ───────────────────────────────────────────────────────────────
  check(await page.locator('.intro').count() === 1, 'a new user lands on the intro, not on a form');

  /* ── The splash is a wall of other people's lists, still moving ──────────
     Mischa, 2026-11-18: "This What's your top 10 page looks bad. Needs an
     overhaul"; then, having compared three directions: "my pick is B, and the
     wall should auto-scroll. Can we have a version that scrolls through
     custom lists in a wall-like format with big posters."

     The hero's assertions are gone with the hero. What replaces them is not a
     softer version of the same thing: a backdrop made of posters would pass
     "there is artwork on the splash" while failing the only claim this screen
     makes, which is that the app is full of other people's ranked tens. So
     the checks are about LISTS - that each row is a named list, that its ten
     are numbered one to ten, and that the loop which carries them past is
     seamless rather than nearly seamless. */
  /* Does the plate's ink fit inside the plate?

     NOT `scrollHeight > clientHeight`. The plate is a column flex box with
     `justify-content: flex-end`, so content that does not fit overflows
     UPWARD, out of the block-start edge - and scrollable overflow is not
     recorded in that direction, so `scrollHeight` reports a perfect fit
     however far the name has escaped. Shrinking the plate to a third of its
     width on purpose is what exposed it: the gate said ok. Measured as the
     union of the children's boxes against the plate's own content box, which
     catches it in all four directions. */
  const PLATE_FITS = `(pl => {
    const r = pl.getBoundingClientRect(), cs = getComputedStyle(pl);
    const pad = s => parseFloat(cs['padding' + s]) + parseFloat(cs['border' + s + 'Width']);
    const box = { t: r.top + pad('Top'), b: r.bottom - pad('Bottom'),
      l: r.left + pad('Left'), rt: r.right - pad('Right') };
    return [...pl.children].every(c => {
      const k = c.getBoundingClientRect();
      return k.top >= box.t - 1 && k.bottom <= box.b + 1 && k.left >= box.l - 1 && k.right <= box.rt + 1;
    });
  })`;

  const wall = await page.evaluate(PLATE_FITS_SRC => {
    const plateFits = eval(PLATE_FITS_SRC);
    const rows = [...document.querySelectorAll('.wallrow')];
    const rails = document.querySelector('.wallrows');
    const vp = { w: window.innerWidth, h: window.innerHeight };
    return {
      rows: rows.length,
      hidden: !!rails && rails.getAttribute('aria-hidden') === 'true',
      // Full bleed is the direction. A wall that stops short of the edges is
      // a panel, and the panel is what this replaced.
      fills: !!rails && (() => { const r = rails.getBoundingClientRect();
        return Math.abs(r.top) <= 1 && Math.abs(r.bottom - vp.h) <= 1
          && Math.abs(r.left) <= 1 && Math.abs(r.right - vp.w) <= 1; })(),
      poster: (() => { const p = document.querySelector('.wallrow .poster');
        return p ? Math.round(p.getBoundingClientRect().height) : 0; })(),
      list: rows.map(row => {
        const strip = row.querySelector('.strip');
        const cells = [...strip.children];
        const half = cells.length / 2;
        // The plate is pinned to the ROW now, not carried in the strip.
        const plate = row.querySelector('.plate');
        const posters = cells.filter(c => c.classList.contains('poster'));
        const ranks = posters.slice(0, 10).map(p => (p.querySelector('.rank') || {}).textContent);
        return {
          cells: cells.length, plates: row.querySelectorAll('.plate').length, posters: posters.length,
          inStrip: cells.filter(c => c.classList.contains('plate')).length,
          kicker: (plate.querySelector('.k') || {}).textContent.trim(),
          name: (plate.querySelector('.n') || {}).textContent.trim(),
          // Everything the plate says, so an extra line cannot creep back in
          // unnoticed — the plate is one poster wide and has room for two.
          says: [...plate.children].map(c => c.textContent.trim()).join(' / '),
          ranks: ranks.join(','),
          /* The duplicate copy is what makes -50% land where the first copy
             began. If the two halves are not the same width the wall jumps
             once a loop, which is the bug `gap` on the strip has and
             `margin-right` on the cell does not.

             Measured off `getBoundingClientRect`, NOT `offsetLeft` and
             `scrollWidth`: those are integers, the cells are fractional (a
             5/4 plate on a 155px row is 193.75px wide), and the rounding
             alone put this half a pixel out on a viewport where the layout
             was exactly right. The animation translates the real width, so
             the real width is what has to be measured. */
          seam: +(cells[half].getBoundingClientRect().left - cells[0].getBoundingClientRect().left
            - strip.getBoundingClientRect().width / 2).toFixed(3),
          samePair: cells[0].outerHTML === cells[half].outerHTML,
          clipped: !plateFits(plate),
        };
      }),
    };
  }, PLATE_FITS);
  check(wall.rows >= 3, `the first screen is a wall of other people's lists (${wall.rows} rows)`);
  check(wall.fills, 'full bleed — it runs to all four edges rather than sitting in a panel');
  check(wall.list.every(r => r.plates === 1 && r.inStrip === 0 && r.posters === 20),
    `each row is one list: a name plate that stays, and its ten written twice `
    + `for the loop (${wall.list.map(r => r.plates + '+' + r.posters).join(' ')})`);
  check(wall.list.every(r => r.ranks === '1,2,3,4,5,6,7,8,9,10'),
    `ranked one through ten — the order IS the product (${wall.list[0].ranks})`);
  /* A wall of posters would say "this app has a lot of films in it". The
     plate is what makes it say "this app is full of other people's Top 10s",
     which is the thing being sold - so every row has to carry its name. */
  check(wall.list.every(r => /^top 10$/i.test(r.kicker)),
    `every row says Top 10 (${wall.list.map(r => r.kicker).join(', ')})`);
  check(wall.list.every(r => r.name.length > 3 && !/^top 10/i.test(r.name)),
    `and then what makes it different, not the words they share `
    + `(${wall.list.map(r => r.name).join(' · ')})`);
  /* NO BYLINE, which is the same rule arrived at from the other end. Mischa
     asked, of the first version, who Sam is, why he should care, and why that
     would make him make his own - and there is no good answer, so no list on
     this screen wears a person's name. The plate used to carry the crowd
     credit ("From 2,800+ Top 10s"); at one poster wide there is no room for
     it and the tagline underneath says the same thing about the whole corpus.
     What is asserted is that the plate says the kicker and the name and
     NOTHING ELSE, so neither a byline nor anything else can creep back on to
     it unnoticed. */
  check(wall.list.every(r => r.says === 'Top 10 / ' + r.name),
    `and nothing else on it — no byline, invented or otherwise ("${wall.list[0].says}")`);
  check(wall.list.every(r => Math.abs(r.seam) < 0.05 && r.samePair),
    `the loop is seamless to the pixel, not nearly `
    + `(${wall.list.map(r => r.seam).join(', ')} off)`);
  check(!wall.list.some(r => r.clipped), 'and no list name is cut off inside its plate');
  /* Mischa asked for BIG posters, and the hero's were 58px tall on this
     screen because the card around it needed the room. The number is the
     point of the redesign, so it is asserted rather than described. */
  check(wall.poster >= 120, `the posters are big — ${wall.poster}px tall, against the hero's 58`);
  /* Forty posters and eighty rank numerals is not an opening for a screen
     reader, and the wall's claim is made in words directly under it. */
  check(wall.hidden, 'the wall is decoration and says so — the tagline carries its claim in words');

  /* ── It actually scrolls, and it stops when asked ────────────────────────
     "The wall should auto-scroll" is a behaviour, so it is measured as one:
     the strips are somewhere else a moment later. Two directions, because a
     single direction at a single speed reads as one sheet sliding behind a
     window. */
  const xOf = m => +(String(m).match(/matrix\(1, 0, 0, 1, (-?[\d.]+)/) || [0, 0])[1];
  const strips = () => page.evaluate(() =>
    [...document.querySelectorAll('.wallrow .strip')].map(s => getComputedStyle(s).transform));
  const driftWas = await strips();
  await page.waitForTimeout(900);
  const driftNow = await strips();
  const moved = driftWas.map((m, i) => xOf(driftNow[i]) - xOf(m));
  check(moved.every(d => Math.abs(d) > 4), `the wall drifts on its own (${moved.map(d => d.toFixed(0)).join(', ')}px in 0.9s)`);
  check(moved.some(d => d < 0) && moved.some(d => d > 0),
    'and alternate rows run the other way, so it reads as a surface and not a conveyor');
  /* Reduce Motion stops it where it stands. Every row starts with its own
     name plate at the left edge, so the still frame is the composition the
     motion begins from — the standing rule that a ceremony lands on the same
     end state with motion off. */
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(120);
  const still = await page.evaluate(() => ({
    anim: [...document.querySelectorAll('.wallrow .strip')].map(s => getComputedStyle(s).animationName),
    names: [...document.querySelectorAll('.wallrow')].map(r => {
      const n = r.querySelector('.plate .n'), b = n.getBoundingClientRect();
      return b.left >= -1 && b.right <= window.innerWidth + 1 ? n.textContent.trim() : null;
    }),
  }));
  check(still.anim.every(a => a === 'none'), `Reduce Motion stops the wall (${[...new Set(still.anim)].join(',')})`);
  check(still.names.every(Boolean),
    `and the still frame is every list named, in full (${still.names.filter(Boolean).join(' · ')})`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  /* ── A list name is on screen, the whole time somebody is looking ──────
     The claim this screen makes is that the app is full of other people's
     ranked tens, and the name plates are the only thing on the wall that
     says so. That claim had no test, and it shipped broken: with the plate
     carried in the strip as one cell in eleven, the wall showed NO list name
     at all for 78% of the first fifteen seconds. Every screenshot taken of
     it happened to catch a plate, which is exactly how a defect this loud
     survives being looked at a dozen times.

     Sampled rather than reasoned about, over the window somebody actually
     spends here, with the animations restarted so t=0 is the same instant
     for every row. A screenshot proves one frame; this proves the frames
     between them. */
  console.log('');
  const namesOverTime = async (seconds = 8) => {
    await page.evaluate(() => {
      document.querySelectorAll('.wallrow .strip').forEach(el => {
        el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
      });
    });
    const series = [];
    for (let i = 0; i < seconds * 4; i++) {
      series.push(await page.evaluate(() => {
        const copyTop = document.querySelector('.wallcopy').getBoundingClientRect().top;
        return [...document.querySelectorAll('.wallrow .plate')].filter(pl => {
          /* The NAME's box, not the plate's. The plate is a whole poster
             slot now, so its bottom is its row's bottom whatever the text is
             doing - and a criterion measured on the card called a name
             readable when it sat under the copy, and unreadable when it had
             moved up out of the way. The question is whether the words are
             legible, so the words are what is measured. */
          const n = pl.querySelector('.n');
          if (!n) return false;
          const r = n.getBoundingClientRect();
          const visW = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0);
          const visH = Math.min(r.bottom, copyTop) - Math.max(r.top, 0);
          // Geometry is not enough: text faded to nothing still has a box in
          // the right place. Cheap guard against the gate passing on
          // something nobody can see.
          const cs = getComputedStyle(pl);
          if (cs.visibility === 'hidden' || +cs.opacity < 0.1) return false;
          return visW > r.width * 0.75 && visH > r.height * 0.6;
        }).length;
      }));
      await page.waitForTimeout(250);
    }
    let run = 0, worst = 0;
    for (const c of series) { run = c === 0 ? run + 1 : 0; worst = Math.max(worst, run); }
    return { series, none: series.filter(c => c === 0).length / series.length,
      avg: series.reduce((a, c) => a + c, 0) / series.length, worst: worst * 0.25 };
  };
  const names = await namesOverTime();
  check(names.none === 0,
    `a list name is readable at every moment of the first 8 seconds — `
    + `${names.avg.toFixed(1)} on screen on average, nameless `
    + `${(names.none * 100).toFixed(0)}% of it, longest gap ${names.worst}s`);
  check(names.avg >= 1.5,
    `and more than one of them, so the wall reads as a wall of lists `
    + `(${names.avg.toFixed(2)} average)`);

  /* ── The wall with no artwork at all ────────────────────────────────────
     Req 6: "missing-artwork items render a designed fallback, never a broken
     image." The splash is where this matters most - every other screen shows
     a handful of posters, the wall shows fifty - and it is also where this
     harness was least likely to notice, because the mirror answers 204 for a
     poster it does not hold, which is a broken image wearing a success code.
     Measured 2026-11-18: before the listener in share.js, every one of them
     drew Chromium's torn-photo glyph. */
  await page.unroute('**://image.tmdb.org/t/p/**');
  await page.route('**://image.tmdb.org/t/p/**', r => r.fulfill({ status: 404, body: '' }));
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(600);
  const artless = await page.evaluate(() => ({
    broken: [...document.images].filter(i =>
      i.complete && i.naturalWidth === 0
      && getComputedStyle(i).visibility !== 'hidden').length,
    cels: document.querySelectorAll('.wallrow .cel').length,
    plates: document.querySelectorAll('.wallrow .cel.no-art').length,
    ranks: document.querySelectorAll('.wallrow .rank').length,
    names: [...document.querySelectorAll('.wallrow .plate .n')]
      .filter(n => n.innerText.trim().length > 3).length,
  }));
  check(artless.broken === 0,
    `with every poster answering 404 the wall shows no broken image (${artless.broken} of ${artless.cels})`);
  check(artless.cels > 0 && artless.plates === artless.cels,
    `every cell falls back to its plate instead (${artless.plates} of ${artless.cels})`);
  check(artless.ranks === artless.cels && artless.names >= 4,
    `and the wall still reads as ranked lists — ${artless.ranks} numerals, ${artless.names} names`);

  /* THE PLATE HAS TO BE DARK, in a light browser too. The first spelling of
     `.no-art` used `--bg-recessed`, which follows the colour scheme - and the
     wall does not - so in Gallery it painted #F1EDE6 onto a near-black wall:
     fifty white rectangles. Exactly the mistake `--vault-accent` was added to
     fix the day before. Caught by LOOKING at the screenshot, which is what
     screenshots are for; this is the measurement that keeps it caught.

     The plate is translucent, so its own colour says nothing - it is composited
     over the wall and the result is what a reader sees. */
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(120);
    const lum = await page.evaluate(() => {
      const px = (s) => (s.match(/[\d.]+/g) || []).map(Number);
      const cel = document.querySelector('.wallrow .cel.no-art');
      const wall = px(getComputedStyle(document.querySelector('.intro')).backgroundColor);
      const [r, g, b, a = 1] = px(getComputedStyle(cel).backgroundColor);
      const over = [r, g, b].map((c, i) => c * a + wall[i] * (1 - a));
      const lin = over.map(c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
      return { L: .2126 * lin[0] + .7152 * lin[1] + .0722 * lin[2],
               over: over.map(Math.round) };
    });
    check(lum.L < 0.08,
      `an artless cell stays part of the wall in ${scheme === 'light' ? 'Gallery' : 'Vault'} `
      + `— luminance ${lum.L.toFixed(3)} at rgb(${lum.over})`);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  // Back to the mirror for everything after this.
  await page.unroute('**://image.tmdb.org/t/p/**');
  await page.route('**://image.tmdb.org/t/p/**', route => {
    const m = MIRROR && route.request().url().match(/\/t\/p\/(w\d+)(\/.+)$/);
    const file = m && `${MIRROR}/${m[1]}${m[2]}`;
    if (file && fs.existsSync(file)) return route.fulfill({ path: file, contentType: 'image/jpeg' });
    // 404, not 204. Both are a missing image, but 204 is one wearing a success
    // code - it reads as "fine, empty" in a log and it is not fine.
    return route.fulfill({ status: 404, body: '' });
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(400);

  /* ── The copy over it ───────────────────────────────────────────────────*/
  const introText = await page.locator('.intro').innerText();
  check(/free/i.test(introText), 'it answers what this costs before asking for anything');
  check(await page.locator('.intro [data-act="begin"]').count() === 1, 'one CTA');
  check((await page.locator('.intro h1').innerText()).trim() === "What's your Top 10?",
    'the headline is still "What\'s your Top 10?" — the locked product voice');
  /* Mischa dictated this line with the direction (2026-11-18): "The tag line
     should be '5000+ lists from the community. Share yours.'" ("other users"
     was his first wording, revised the same day.) The separator is
     ours - every round figure in the app goes through `roughly()` and comes
     out punctuated, and one bare number on the first screen would be the odd
     one out. The number itself is a claim about a corpus that does not exist
     yet; PRD Req 1 carries it as a launch blocker. */
  const tagline = (await page.locator('.intro .pitch').innerText())
    .replace(/[\s\u00a0]+/g, ' ').trim();
  check(tagline === '5,000+ Top 10s from the community. Share yours.',
    `the tagline is the one Mischa wrote ("${tagline}")`);
  check(/Free\. No ads\. No subscription\. Ever\./.test(introText),
    'and the promise survives the redesign, as fine print under the CTA');
  /* The sub-line "Yours will be different. See how." was asserted here from
     2026-08-15 until Mischa cut it on 2026-11-18: "it's not needed". The
     check goes with the line; keeping an assertion for copy that has been
     deliberately removed is how a suite starts arguing with the product. */

  /* The one-line rule, still (Mischa, 2026-08-15: the splash "breaks our
     one-line rule twice") — but it covers the HEADLINE now, not the tagline.

     The tagline is two sentences and 42 characters, and whether that is one
     line or two is a property of the font. On a real iPhone, in SF Pro, it is
     one line at 393pt. On CI, in DejaVu Sans — about 10% wider, and the face
     that has now broken this screen three times — it is two. Both are
     correct, and the two ways to force one line are both worse: shrink the
     type to 14px, where it is marginal again on a 375pt phone, or hard-code a
     break the device does not need.

     So what is asserted is what actually matters — at most two lines, no
     spill, nothing clipped, and the splash still fits the smallest phone. The
     break falls between the sentences because the paragraph fills greedily
     and carries no `text-wrap: balance`; balancing it would split "other
     users." across the two lines, which is the one break that would read as a
     mistake.

     The list names on the plates are not in this rule either: they are the
     titles of other people's lists, they wrap inside their plate by design,
     and the plate check above is what holds them. */
  const headLines = () => page.evaluate(() => ['h1'].map(sel => {
    const el = document.querySelector('.intro ' + sel);
    if (!el) return null;
    const lh = parseFloat(getComputedStyle(el).lineHeight);
    // Ink against box, not scrollWidth: these blocks have auto height, so a
    // `scrollHeight` comparison measures line-box rounding and fires on a
    // headline that fits perfectly well.
    const r = document.createRange(); r.selectNodeContents(el);
    const ink = r.getBoundingClientRect(), box = el.getBoundingClientRect();
    return { sel, text: el.innerText.trim(), lines: Math.round(box.height / lh),
      fs: Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10,
      spill: Math.round(Math.max(0, ink.right - box.right, box.left - ink.left)) };
  }).filter(Boolean));
  const headOneLineAt = async label => {
    for (const h of await headLines()) {
      check(h.lines === 1 && h.spill <= 1,
        `${h.sel} is one line at ${label} — ${h.lines} line at ${h.fs}px, ` +
        `${h.spill}px spill: "${h.text}"`);
    }
  };
  /* The tagline: at most two lines, and if two, broken in the right place.

     The second half is the one that needed building. Where the line breaks
     depends on the font, so on this machine it never breaks and on CI it
     always does - a gate that only fires in CI is a gate that cannot be
     falsified where it is written. So the paragraph is SQUEEZED on purpose
     after the honest measurement, which forces the wrap on any font, and the
     break is read off the rendered line boxes rather than off the string.
     `innerText` is no help: the paragraph is one text node and comes back as
     one line however it was laid out. */
  const taglineLines = () => page.evaluate(() => {
    const el = document.querySelector('.intro .pitch');
    const lh = parseFloat(getComputedStyle(el).lineHeight);
    const r = document.createRange(); r.selectNodeContents(el);
    const ink = r.getBoundingClientRect(), box = el.getBoundingClientRect();
    const node = el.firstChild, str = node.textContent;
    const probe = document.createRange();
    probe.setStart(node, 0); probe.setEnd(node, 1);
    const top0 = probe.getBoundingClientRect().top;
    let cut = str.length;
    for (let i = 1; i <= str.length; i++) {
      probe.setStart(node, i - 1); probe.setEnd(node, i);
      if (probe.getBoundingClientRect().top > top0 + 1) { cut = i - 1; break; }
    }
    return { lines: Math.round(box.height / lh),
      fs: Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10,
      spill: Math.round(Math.max(0, ink.right - box.right, box.left - ink.left)),
      first: str.slice(0, cut).replace(/\u00a0/g, ' ').trim(),
      rest: str.slice(cut).replace(/\u00a0/g, ' ').trim() };
  });
  const taglineAt = async label => {
    const t = await taglineLines();
    check(t.lines <= 2 && t.spill <= 1,
      `the tagline holds at ${label} — ${t.lines} line${t.lines === 1 ? '' : 's'} ` +
      `at ${t.fs}px, ${t.spill}px spill`);
    /* The squeeze is measured, not typed. A fixed 240px happened to land ON
       the sentence boundary in this machine's font, so the check passed with
       the non-breaking space REMOVED - a vacuous gate, caught by removing it.
       The width that actually tests anything is just under the line's own
       single-line width: narrow enough that something must move to line two,
       wide enough that only the last unit does. Read off the element with
       `nowrap`, so it is right in whatever font is installed. */
    const squeezed = await (async () => {
      const w = await page.evaluate(() => {
        const el = document.querySelector('.intro .pitch');
        el.style.whiteSpace = 'nowrap';
        const r = document.createRange(); r.selectNodeContents(el);
        const width = r.getBoundingClientRect().width;
        el.style.whiteSpace = '';
        return width;
      });
      await page.evaluate(px => { document.querySelector('.intro .pitch').style.maxWidth = px + 'px'; },
        Math.round(w) - 24);
      const r = await taglineLines();
      await page.evaluate(() => { document.querySelector('.intro .pitch').style.maxWidth = ''; });
      return { ...r, at: Math.round(w) - 24 };
    })();
    /* Filling greedily, DejaVu put "Share" at the end of the first line and
       "yours." alone on the second. The non-breaking space in the markup is
       what moves the break to the sentence boundary; this is what holds it
       there on every font, including the ones this machine does not have. */
    /* Asserted against the tagline itself, not against the words it happens
       to contain today. The first version hard-coded `/users\.$/` from the
       wording of the hour, and the check failed — correctly on its own terms,
       wrongly as a rule — the moment Mischa changed "other users" to "the
       community" without moving the break at all. What the rule actually says
       is that the two pieces are the two sentences and nothing is lost
       between them. */
    check(/^Share yours\.$/.test(squeezed.rest)
      && `${squeezed.first} ${squeezed.rest}` === tagline,
      `and when it has to break, it breaks between the two sentences at ${label} ` +
      `— squeezed to ${squeezed.at}px: "${squeezed.first}" / "${squeezed.rest}"`);
  };
  await headOneLineAt('iPhone 15 Pro width (393px)');
  await taglineAt('iPhone 15 Pro width (393px)');
  await page.setViewportSize(SMALL);
  await page.waitForTimeout(140);
  await headOneLineAt('the narrowest supported iPhone (375px)');
  await taglineAt('the narrowest supported iPhone (375px)');
  const fitsSE = await page.evaluate(() => ({
    over: document.documentElement.scrollHeight > window.innerHeight + 1,
    wide: document.documentElement.scrollWidth > window.innerWidth + 1,
    ctaIn: document.querySelector('.intro [data-act="begin"]').getBoundingClientRect().bottom
           <= window.innerHeight + 1 }));
  check(!fitsSE.over && !fitsSE.wide && fitsSE.ctaIn,
    'and the whole splash still fits the smallest supported iPhone without scrolling');
  await page.setViewportSize(PHONE);
  await page.waitForTimeout(140);

  /* ── Legible over whatever is behind it, measured in pixels ─────────────
     The copy is white on artwork, so its contrast is a property of the VEIL
     and of whichever poster happens to be under it - which is luck, and a
     contrast gate that depends on luck is not a gate. Every poster is forced
     to pure white first, which bounds every real one, and then the rendered
     page is screenshotted, handed back to the browser (which has a PNG
     decoder) and read off a canvas. What is measured is what a reader sees:
     veil, poster, border and all.

     Modelling this instead was the first version, and it was wrong twice -
     once about the plate, whose `backdrop-filter` turned out to have nothing
     behind it at all, and once about the SE, where a veil written in
     viewport percentages put the headline in the weak part of the gradient. */
  const contrast = await (async () => {
    const meta = await page.evaluate(() => {
      document.querySelectorAll('.wallrow .strip').forEach(s => { s.style.animationPlayState = 'paused'; });
      const lim = document.querySelector('.intro').getBoundingClientRect();
      // Clamped to the wall and the viewport: a plate halfway off the edge
      // has a box that reaches past both, and sampling that reads the page
      // behind the app rather than the backdrop the text is set on.
      const box = el => { const r = el.getBoundingClientRect();
        const x0 = Math.max(0, lim.left, r.left), y0 = Math.max(0, lim.top, r.top);
        const x1 = Math.min(window.innerWidth, lim.right, r.right);
        const y1 = Math.min(window.innerHeight, lim.bottom, r.bottom);
        return { x: Math.round(x0), y: Math.round(y0),
          w: Math.max(0, Math.round(x1 - x0)), h: Math.max(0, Math.round(y1 - y0)) }; };
      const items = [];
      for (const [k, sel, ink] of [['headline', '.wallcopy h1', 'text'],
        ['tagline', '.wallcopy .pitch', 'dim'], ['promise', '.wallcopy .promise', 'dim']]) {
        const el = document.querySelector(sel); if (el) items.push({ k, ink, ...box(el) });
      }
      /* Only the plate text a reader can actually see. A plate that sits
         UNDER the copy block is covered by it, so sampling its box reads the
         CTA's gold rather than the plate's glass — the bottom row measured
         2.1:1 against a button nobody can see it through. Occluded text is
         not low-contrast text; it is not text. */
      const copyTop = document.querySelector('.wallcopy').getBoundingClientRect().top;
      const onScreen = el => { const r = el.getBoundingClientRect();
        return r.width > 10 && r.left > -4 && r.right < window.innerWidth + 4
          && r.bottom <= copyTop + 1 && r.top >= -1; };
      [...document.querySelectorAll('.wallrow .plate')].forEach(pl => {
        const n = pl.querySelector('.n'), k = pl.querySelector('.k');
        if (n && onScreen(n)) items.push({ k: 'list name', ink: 'text', ...box(n) });
        // The kicker is the accent, not the dim ink — measured on its own
        // because it is the smallest type on the wall.
        if (k && onScreen(k)) items.push({ k: 'TOP 10 kicker', ink: 'accent', ...box(k) });
      });
      const ink = { text: getComputedStyle(document.querySelector('.wallcopy h1')).color,
        dim: getComputedStyle(document.querySelector('.wallcopy .promise')).color,
        accent: getComputedStyle(document.querySelector('.plate .k')).color };
      document.querySelectorAll('.wallcopy h1, .wallcopy .pitch, .wallcopy .promise, .plate .k, .plate .n')
        .forEach(e => { e.style.visibility = 'hidden'; });
      document.querySelectorAll('.wallrow .poster').forEach(c => {
        c.style.background = '#fff';
        const i = c.querySelector('img'); if (i) i.style.visibility = 'hidden';
      });
      return { items, ink };
    });
    const b64 = (await page.screenshot()).toString('base64');
    const out = await page.evaluate(async ({ b64, items, ink }) => {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + b64; });
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const cx = c.getContext('2d'); cx.drawImage(img, 0, 0);
      const dpr = img.width / window.innerWidth;
      const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      const inkL = s => { const m = s.match(/\d+/g); return L(+m[0], +m[1], +m[2]); };
      return items.map(it => {
        const x = Math.round(it.x * dpr), y = Math.round(it.y * dpr);
        const w = Math.min(c.width - x, Math.round(it.w * dpr)), h = Math.min(c.height - y, Math.round(it.h * dpr));
        if (w <= 0 || h <= 0) return { k: it.k, ratio: 99, px: 'offscreen' };
        const d = cx.getImageData(x, y, w, h).data;
        let hi = -1, px = null;
        for (let i = 0; i < d.length; i += 4) {
          const l = L(d[i], d[i + 1], d[i + 2]);
          if (l > hi) { hi = l; px = `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`; }
        }
        const a = inkL(ink[it.ink]), lo = Math.min(a, hi), up = Math.max(a, hi);
        return { k: it.k, ratio: +((up + 0.05) / (lo + 0.05)).toFixed(2), px };
      });
    }, { b64, items: meta.items, ink: meta.ink });
    await page.reload({ waitUntil: 'networkidle' });
    return out;
  })();
  const dim = contrast.filter(c => c.ratio < 4.5);
  check(dim.length === 0,
    'every word on the splash clears AA over the brightest artwork there could be — '
    + contrast.map(c => `${c.k} ${c.ratio}:1`).join(', ')
    + (dim.length ? ` *** ${dim.map(c => c.k).join(', ')}` : ''));

  await noBritishSpelling('the intro');
  await noJargon('the intro');
  await page.screenshot({ path: SHOTS + '/13-intro-copy.png' });
  check(!/\bskip\b/i.test(introText), 'and no Skip — this screen only tells, so a Skip would compete with the CTA');
  check(apiCalls.length === 0, `the intro makes no API calls (${apiCalls.length})`);
  const ctaVisible = await page.evaluate(() => {
    const b = document.querySelector('.intro [data-act="begin"]');
    const r = b.getBoundingClientRect();
    return r.bottom <= window.innerHeight + 1 && r.top >= 0;
  });
  check(ctaVisible, 'the CTA is on screen without scrolling');
  check((await page.locator('.intro [data-act="begin"]').innerText()).trim() === 'Make your first Top 10',
    'the CTA says "Make your first Top 10"');

  await page.locator('[data-act="begin"]').click();
  await page.waitForTimeout(400);

  // ── The Services coach mark, on Stack's pattern ─────────────────────────
  // "Services" names a control; it does not say what the control gets you, and
  // what it gets you is the reason the catalog carries availability at all.
  // Modal because a coach mark you can scroll past is one nobody reads.
  const coach = await page.evaluate(() => {
    const c = document.querySelector('.coach'); if (!c) return null;
    const chip = document.querySelector('.chip[data-sheet="services"]');
    const box = c.querySelector('.coachbox').getBoundingClientRect();
    const a = c.querySelector('.arrow').getBoundingClientRect();
    const ch = chip.getBoundingClientRect();
    const scrim = getComputedStyle(c.querySelector('.coachscrim'));
    return { text: c.querySelector('#coachtext').innerText.replace(/\s+/g, ' ').trim(),
      dims: scrim.backgroundColor, spotlit: chip.classList.contains('spotlit'),
      frozen: document.getElementById('app').inert === true &&
              document.getElementById('dock').inert === true,
      pointsAtChip: a.left >= ch.left - 3 && a.right <= ch.right + 3 && a.top >= ch.bottom - 14,
      below: box.top >= ch.bottom, ok: (c.querySelector('.btn').innerText || '').trim(),
      okH: Math.round(c.querySelector('.btn').getBoundingClientRect().height) };
  });
  check(!!coach, 'the Services coach mark is shown before any service has been picked');
  check(/^Select your streaming services/.test(coach.text) && /already[\s\S]*included/.test(coach.text),
    `and it says what the filter gets you ("${coach.text}")`);
  check(/rgba?\(0, 0, 0/.test(coach.dims), `the screen behind it is dimmed (${coach.dims})`);
  check(coach.frozen, 'and frozen — nothing behind the callout is reachable');
  check(coach.spotlit, 'the Services chip is lifted out of the dim, so the target stays lit');
  check(coach.pointsAtChip && coach.below, 'the callout sits under the chip with its arrow on it');
  check(coach.ok === 'OK' && coach.okH >= 44, `one way out, at ${coach.okH}pt: "${coach.ok}"`);
  // A modal that blocks the screen must actually block it.
  const blocked = await page.locator('.rail .card .pin').first()
    .click({ timeout: 1200 }).then(() => false, () => true);
  check(blocked, 'a tap on the screen behind the callout does not reach it');
  await page.locator('.coachbox [data-act="tipok"]').click();
  await page.waitForTimeout(300);
  check(await page.locator('.coach').count() === 0, 'OK dismisses it');
  check(await page.evaluate(() => document.getElementById('app').inert !== true),
    'and gives the screen back');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  check(await page.locator('.coach').count() === 0, 'and it stays dismissed across a reload');

  // ── One screen: search, filters, suggestions, and the ten slots ──────────
  check(await page.locator('#q').count() === 1, 'search field is on the build screen, not a separate tab');
  check(await page.locator('.chip[data-sheet="services"]').count() === 1, 'services filter is present and first');
  check(await page.locator('.slotmini').count() >= 10, 'ten slots are visible in the dock before anything is picked');
  // "Always visible" has to mean visible — a tenth slot you must scroll the
  // strip to reach is not the count being ever-present.
  const slotsFit = await page.evaluate(() => {
    const strip = document.querySelector('.slots');
    return strip.scrollWidth <= strip.clientWidth + 1;
  });
  check(slotsFit, 'all ten slots fit on screen without scrolling the strip');
  // Nothing may hide behind the dock at the foot of the page.
  const clears = await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
    const dock = document.querySelector('.dock').getBoundingClientRect();
    const last = document.querySelector('footer.notes .build').getBoundingClientRect();
    return last.bottom <= dock.top + 1;
  });
  check(clears, 'the page scrolls clear of the dock — nothing is trapped behind it');
  check(await page.locator('.rail .card').count() > 0, 'suggestions are showing');

  // ── The page title never wraps (Mischa, 2026-08-15) ─────────────────────
  // A list name is a criteria sentence now, and they vary: 25 characters for
  // "Top 10 Movies of All Time", 35 for "Top 10 Animated Movies of the 2000s".
  // At one fixed size the long ones broke across two lines, and a wrapped page
  // title reads as two headings. Checked at the narrowest supported width and
  // against the longest name the app can currently generate.
  for (const w of [SMALL.width, PHONE.width]) {
    await page.setViewportSize({ width: w, height: w === SMALL.width ? SMALL.height : PHONE.height });
    for (const crit of [{}, { genre: 'Animation', decade: 2000 }, { genre: 'Science Fiction', decade: 1990 },
                        { actor: 'Robert De Niro' }, { director: 'Alfred Hitchcock', genre: 'Thriller' }]) {
      await page.evaluate(c => { window.S.topic = window.makeTopic(c); window.renderBuild(); }, crit);
      await page.waitForTimeout(120);
      const t = await page.evaluate(() => {
        const el = document.querySelector('.topbar h1');
        const lh = parseFloat(getComputedStyle(el).lineHeight);
        return { text: el.innerText.trim(), lines: Math.round(el.getBoundingClientRect().height / lh),
          fs: Math.round(parseFloat(getComputedStyle(el).fontSize)),
          spill: Math.round(el.scrollWidth - el.clientWidth) };
      });
      check(t.lines === 1 && t.spill <= 1,
        `the page title holds one line at ${w}px — ${t.lines} line at ${t.fs}px: "${t.text}"`);
      check(t.fs >= 20, `and stays readable doing it (${t.fs}px, floor is 20)`);
    }
  }
  // "Start over" came off the title's line for the same reason, and must not
  // have gone missing in the move. Assert the PROPERTY — off the title's
  // line, still present, still a real target — rather than one container, so
  // the check survives the next time it moves. (It has moved twice: out of
  // the title row into a subtitle row, then into the summary row when the
  // subtitle turned out to restate the headline by construction.)
  const restart = await page.evaluate(() => {
    const el = document.querySelector('[data-act="restart"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { inTitleRow: !!el.closest('.topbar'), w: Math.round(r.width), h: Math.round(r.height),
             visible: r.width > 0 && r.height > 0 };
  });
  check(restart && restart.visible, '"Start over" is on the screen');
  check(restart && !restart.inTitleRow,
    'and off the title\'s line rather than competing for its width');

  // The row it moved into has to still fit: a count that ellipsises to
  // nothing is worse than the button being somewhere else.
  const sum = await page.evaluate(() => {
    const c = document.querySelector('.showing .summary .count');
    const row = document.querySelector('.showing .summary');
    if (!c || !row) return null;
    return { countW: Math.round(c.getBoundingClientRect().width),
             clipped: c.scrollWidth - c.clientWidth > 1,
             spill: Math.round(row.scrollWidth - row.clientWidth) };
  });
  check(sum && sum.spill <= 1, 'the summary row does not overflow: ' + JSON.stringify(sum));
  check(sum && sum.countW >= 120 && !sum.clipped,
    'and the count it carries is still readable beside it: ' + JSON.stringify(sum));

  /* The same row, in fonts this machine does not have.

     This assertion went red on CI while passing here, because the runner
     has none of the fonts this box does and its fallback is wider - so
     "All 2,500+ movies in our collection" fitted locally and ellipsised
     there. A layout assertion measured in one font is a measurement of this
     machine, not of the design. Checking a few concrete fallbacks is the
     cheap version of checking all of them. */
  for (const font of ['system-ui', 'Georgia, serif', '"DejaVu Serif", serif', '"Liberation Sans", sans-serif']) {
    await page.evaluate(f => { document.body.style.fontFamily = f; }, font);
    await page.waitForTimeout(80);
    const f = await page.evaluate(() => {
      const c = document.querySelector('.showing .summary .count');
      const row = document.querySelector('.showing .summary');
      return { clipped: c.scrollWidth - c.clientWidth > 1,
               spill: Math.round(row.scrollWidth - row.clientWidth) };
    });
    check(!f.clipped && f.spill <= 1, `and holds in ${font} (${JSON.stringify(f)})`);
  }
  await page.evaluate(() => { document.body.style.fontFamily = ''; });
  await page.setViewportSize(PHONE);
  await page.evaluate(() => { window.S.topic = window.makeTopic({ domain: 'movie' }); window.renderBuild(); });
  await page.waitForTimeout(200);

  // ── The map before anything is explored ─────────────────────────────────
  // THE 2026-08-15 defect: with an empty graph the map hung four speculative
  // films off the topic, on edges, wearing their own posters — four
  // selections nobody had made, under a title that claims to record
  // selections. The empty map must name no film at all.
  const wouldHaveShown = await page.evaluate(() => pool().slice(0, 4).map(f => f.t));
  await page.locator('.showing [data-act="openmap"]').click();
  await page.waitForTimeout(200);
  check(await page.locator('.mapview').count() === 1, 'the map is reachable before anything is explored');
  check((await page.locator('.map-head h2').innerText()).trim() === 'Map of your selections',
    'the map is titled "Map of your selections"');
  check(await page.locator('.map-empty').count() === 1, 'an empty graph gets a designed empty state');
  check(await page.locator('.map-node').count() === 0, 'and NOT one node of any kind');
  check(await page.locator('.mapview image').count() === 0, 'no poster is drawn anywhere on it');
  check(await page.locator('.map-edge').count() === 0, 'and nothing hangs off the topic on an edge');
  const blankText = await page.locator('.map-empty').innerText();
  check(wouldHaveShown.every(t => !blankText.includes(t)),
    `the empty map names no film from the shelf (would have shown: ${wouldHaveShown.join(', ')})`);
  check(/record of where you have actually been/i.test(blankText), 'it says what the map is for');
  check(/\+ Add/.test(blankText) && /Similar/.test(blankText),
    'and names both controls that put something on it');
  await page.screenshot({ path: SHOTS + '/16-map-empty.png' });
  await page.locator('.mapview [data-act="closemap"]').click();
  await page.waitForTimeout(150);
  check(await page.locator('.mapview').count() === 0, 'Done closes the empty map');

  // ── ONE card anatomy, everywhere (Mischa, 2026-08-16) ───────────────────
  // "Some rows have the Add button while other rows don't — the UI needs to be
  // consistent with its UX." Two anatomies were a deliberate choice and it was
  // the wrong one, so the test that pinned them apart is gone and this one
  // pins them together: every card, in every row, is the same shape.
  const anatomies = await page.evaluate(() => {
    const shape = c => JSON.stringify({
      art: !!c.querySelector('.art'), pin: !!c.querySelector('.pin'),
      title: !!c.querySelector('.t'), addButtons: c.querySelectorAll('.do-add').length,
    });
    const all = [...document.querySelectorAll('.rail .card')];
    return { kinds: [...new Set(all.map(shape))], n: all.length,
             browse: document.querySelectorAll('.rail .card.browse').length };
  });
  check(anatomies.kinds.length === 1,
    `every card in every row is the same shape (${anatomies.n} cards, ${anatomies.kinds.length} anatomy)`);
  check(anatomies.kinds[0] && JSON.parse(anatomies.kinds[0]).addButtons === 0,
    'and none of them carries a labelled Add button — the corner + is the whole affordance');

  const card0 = await page.evaluate(() => {
    const c = document.querySelector('.rail .card');
    const pin = c.querySelector('.pin'), art = c.querySelector('.art');
    const pr = pin.getBoundingClientRect(), ar = art.getBoundingClientRect();
    return { glyph: pin.querySelector('.glyph').textContent.trim(),
      pressed: pin.getAttribute('aria-pressed'), label: pin.getAttribute('aria-label'),
      tap: Math.round(Math.min(pr.width, pr.height)),
      onArt: pr.top >= ar.top - 1 && pr.right <= ar.right + 1,
      artOpens: art.hasAttribute('data-title') };
  });
  check(card0.glyph === '+', 'an unadded card shows a + in its corner');
  check(card0.onArt, 'sitting on the artwork, top-right');
  check(card0.tap >= 44, `with a ${card0.tap}px touch target around it, not a 28px one`);
  check(/add/i.test(card0.label) && card0.pressed === 'false',
    `and it says what it does to a screen reader ("${card0.label}")`);
  check(card0.artOpens, 'while the poster itself opens the title');

  const rowH = await page.evaluate(() =>
    Math.round(document.querySelector('.rail .card.browse').getBoundingClientRect().height));
  check(rowH < 300, `so a card is ${rowH}px tall, not a stack of controls`);

  // ── Adding: checkmark, ring, shimmer ────────────────────────────────────
  const firstBrowse = page.locator('.rail .card.browse').first();
  const browseId = await firstBrowse.getAttribute('data-card');
  await firstBrowse.locator('.pin').click();
  await page.waitForTimeout(120);
  const shimmering = await page.evaluate(id => {
    const c = document.querySelector(`.card[data-card="${id}"]`);
    const sheen = c.querySelector('.sheen');
    return { running: sheen && sheen.classList.contains('run'),
      anim: sheen ? getComputedStyle(sheen).animationName : null };
  }, browseId);
  check(shimmering.running && shimmering.anim === 'sheen',
    'adding runs a shimmer across the poster');
  await page.waitForTimeout(420);
  const afterAdd = await page.evaluate(id => {
    const c = document.querySelector(`.card[data-card="${id}"]`);
    const b = c.querySelector('.do-similar');
    const pin = c.querySelector('.pin');
    const r = b && b.getBoundingClientRect(), cr = c.getBoundingClientRect();
    const ar = c.querySelector('.art').getBoundingClientRect();
    return { glyph: pin.querySelector('.glyph').textContent.trim(),
      pressed: pin.getAttribute('aria-pressed'),
      ring: getComputedStyle(c.querySelector('.ring rect')).stroke,
      label: b ? b.innerText.trim() : null,
      inside: !!r && r.left >= cr.left - 1 && r.right <= cr.right + 1,
      belowArt: !!r && r.top >= ar.bottom - 1,
      top: r && Math.round(r.top), artBottom: Math.round(ar.bottom) };
  }, browseId);
  check(afterAdd.glyph === '✓', 'the + becomes a checkmark');
  check(afterAdd.pressed === 'true', 'and announces itself as pressed');
  check(afterAdd.ring !== 'none' && !/rgba\(0, 0, 0, 0\)/.test(afterAdd.ring),
    `while the ring draws itself around the poster (${afterAdd.ring})`);
  check(/^See similar/.test(afterAdd.label || ''), `and "${afterAdd.label}" appears beneath`);
  check(afterAdd.inside, 'fitting inside the card');
  // `.in` was the card's added-badge class and it is absolutely positioned, so
  // a reveal class called `.in` once put `See similar` on top of the poster.
  check(afterAdd.belowArt,
    `below the poster, not on it (control top ${afterAdd.top}, poster bottom ${afterAdd.artBottom})`);
  const others = await page.evaluate(id => document.querySelectorAll(
    `.card:not([data-card="${id}"]) .do-similar`).length, browseId);
  check(others === 0, 'and only that card grew one — the rest of the row is untouched');

  // Undoing must not be celebrated.
  await page.locator(`.card[data-card="${browseId}"] .pin`).click();
  await page.waitForTimeout(120);
  const onRemove = await page.evaluate(id => {
    const c = document.querySelector(`.card[data-card="${id}"]`);
    return { glyph: c.querySelector('.pin .glyph').textContent.trim(),
      shimmer: c.querySelector('.sheen').classList.contains('run'),
      similar: c.querySelectorAll('.do-similar').length };
  }, browseId);
  check(onRemove.glyph === '+' && onRemove.similar === 0, 'removing puts the card back');
  check(!onRemove.shimmer, 'with no shimmer — undoing is not celebrated');

  // ── The poster opens the title ──────────────────────────────────────────
  const openId = await page.locator('.rail .card').first().getAttribute('data-card');
  await page.locator('.rail .card').first().locator('.art').click();
  await page.waitForTimeout(350);
  const titlePage = await page.evaluate(() => ({
    scene: window.S.scene,
    h1: document.querySelector('.title-h1') && document.querySelector('.title-h1').innerText.trim(),
    facts: [...document.querySelectorAll('.title-facts .k')].map(k => k.innerText.trim()),
    jumps: document.querySelectorAll('.title-facts [data-facetjump]').length,
    ratings: /rating|review|out of 10|\/10|★/i.test(document.body.innerText),
    cta: document.querySelector('.title-cta .btn') &&
         document.querySelector('.title-cta .btn').innerText.trim(),
    similar: document.querySelectorAll('[data-rail="titlelike"] .card').length,
  }));
  check(titlePage.scene === 'title', 'tapping a poster opens the title page');
  check(!!titlePage.h1, `titled with the film ("${titlePage.h1}")`);
  // innerText reflects text-transform, so these come back upper-cased.
  check(titlePage.facts.some(f => /where to watch/i.test(f)) && titlePage.facts.length >= 3,
    `carrying its facts (${titlePage.facts.join(', ')})`);
  check(titlePage.jumps >= 2,
    `every one of which narrows the shelf (${titlePage.jumps} tappable facts) — the clearer path Mischa asked for`);
  check(!titlePage.ratings, 'and NO ratings or reviews — this product has one opinion per person, and it is a list');
  check(/add to my top 10/i.test(titlePage.cta || ''), `with one clear action ("${titlePage.cta}")`);
  check(titlePage.similar > 0, `and where it leads (${titlePage.similar} similar)`);

  await page.screenshot({ path: SHOTS + '/17-title-page.png' });

  // Narrowing from the title page must LEAVE it — the answer to "what else has
  // Guy Pearce in it" is a shelf, and staying put is the app withholding it.
  await page.locator('.title-facts [data-facetjump]').first().click();
  await page.waitForTimeout(350);
  const afterJump = await page.evaluate(() => ({
    scene: window.S.scene,
    filters: JSON.parse(JSON.stringify(window.S.filters)),
    // The facet chip is the query now: one row of chips, a summary beneath.
    // Narrowing to a director used to print `Steven Spielberg ×` twice, in
    // adjacent rows of a sticky header with a phone-sized budget.
    chips: [...document.querySelectorAll('.chips .chip.on')].map(c => c.innerText.trim()),
    summary: (document.querySelector('.showing .summary .count') || {}).innerText,
    duplicated: document.querySelectorAll('.showing .clause').length,
  }));
  check(afterJump.scene === 'build', 'narrowing from a title page lands you back on the shelf');
  check(afterJump.chips.length === 1,
    `with the narrowing stated once, on the chip that set it (${JSON.stringify(afterJump.chips)})`);
  check(afterJump.duplicated === 0,
    'and NOT repeated as a second chip in a second row');
  check(/\d/.test(afterJump.summary || ''),
    `with a summary underneath saying what it adds up to ("${afterJump.summary}")`);

  // ── The filter must be visibly global (Mischa, 2026-08-16) ──────────────
  // "It is currently only filtering the movies in that row." It was not — but
  // nothing on screen said so: the chip had scrolled off the top and the row
  // headings were unchanged. Both are now load-bearing.
  const sticky = await page.evaluate(() => {
    const bar = document.querySelector('.stickybar');
    return bar && bar.contains(document.querySelector('.showing'));
  });
  check(sticky, 'the active filters live INSIDE the sticky bar, so they cannot scroll away');
  await page.evaluate(() => window.scrollTo(0, 1600));
  await page.waitForTimeout(200);
  const stillThere = await page.evaluate(() => {
    const el = document.querySelector('.showing');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), visible: r.top >= 0 && r.top < innerHeight };
  });
  check(stillThere && stillThere.visible,
    `and are still on screen 1600px down the page (y=${stillThere && stillThere.top}; it used to be -958)`);
  const filteredHeads = await page.evaluate(() =>
    [...document.querySelectorAll('.section-h')].map(h => h.innerText.trim()));
  const saidSo = filteredHeads.filter(h => /\b(WITH|BY|IN)\b/.test(h));
  check(saidSo.length >= 1,
    `and the rows on screen say what they are narrowed to (${JSON.stringify(saidSo.slice(0, 2))})`);

  // A wide filter keeps the browse rows, and each of them has to say so too.
  await page.evaluate(() => {
    window.S.filters = { services: [], genre: null, director: null, actor: null };
    window.S.tray = []; window.S.graph = { nodes: {}, roots: [], focus: null };
    window.renderBuild();
    const g = window.facetValues('genre')[0][0];
    window.S.filters.genre = g; window.renderBuild();
  });
  await page.waitForTimeout(250);
  const wideHeads = await page.evaluate(() =>
    [...document.querySelectorAll('.section-h')].map(h => h.innerText.trim()));
  check(wideHeads.length >= 3 && wideHeads.some(h => /\bIN\b/.test(h)),
    `a wide filter keeps the rows AND labels them (${JSON.stringify(wideHeads.slice(0, 3))})`);
  // "Popular dramas in Drama" is the app talking to itself.
  check(!wideHeads.some(h => /^POPULAR (\w+)S? IN \1/i.test(h)),
    'without a genre row repeating the genre back at itself');
  await page.evaluate(() => { window.S.filters = { services: [], genre: null, director: null, actor: null };
    window.S.tray = []; window.S.graph = { nodes: {}, roots: [], focus: null };
    window.S.scene = 'build'; window.save(); window.render(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.S.tray = []; window.S.graph = { nodes: {}, roots: [], focus: null };
    window.renderBuild(); });
  await page.waitForTimeout(300);
  const verbs = await page.locator('.section-head .more').count();
  check(verbs === 0, 'no per-section "Back"/"Go deeper" verbs competing with each other');

  // ── Every spacing token used is a token that exists ─────────────────────
  // The 4pt scale is 4/8/12/16/24/32 — there is deliberately no --s5 or --s7,
  // because "nothing gets a bespoke gap" (design.md). A var() pointing at a
  // token that was never defined does not fall back: it voids the WHOLE
  // declaration, silently. `.title-cta { margin-top: var(--s5) }` shipped that
  // way and the button simply had no top margin, through every round of
  // screenshots, because nothing was looking (2026-11-17).
  const tokens = await page.evaluate(async () => {
    // Every stylesheet, not only the inline ones — tokens.css is where the
    // scale lives.
    let css = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
    for (const l of document.querySelectorAll('link[rel=stylesheet]')) {
      try { css += '\n' + await (await fetch(l.href)).text(); } catch (e) { /* ignore */ }
    }
    const used = [...new Set((css.match(/var\(--[a-z0-9-]+\)/g) || []).map(v => v.slice(4, -1)))];
    // Declared ANYWHERE, not only on :root — `--frame` lives on `.intro` and
    // `--tile-h` on `.marquee`, and a locally scoped token is a legitimate
    // token. The first version of this check only looked at the root element
    // and called both of them missing.
    const declared = new Set((css.match(/--[a-z0-9-]+\s*:/g) || []).map(d => d.replace(/\s*:$/, '')));
    return { used: used.length, missing: used.filter(n => !declared.has(n)) };
  });
  check(tokens.missing.length === 0,
    `every CSS token the stylesheet uses is defined (${tokens.used} used, ` +
    `${tokens.missing.length} undefined${tokens.missing.length ? ': ' + tokens.missing.join(', ') : ''})`);

  // The query must be stated, not inferred.
  check(await page.locator('.showing').count() === 1, 'a Now showing bar states what is on screen');

  // ── The first screen is a place to browse, not a page with one shelf ─────
  // Mischa, 2026-08-15: "the first screen doesn't have nearly enough
  // browsing". The collection holds two thousand movies and the screen used to
  // offer sixteen of them under a single heading.
  const headings = await page.evaluate(() =>
    [...document.querySelectorAll('.section-h')].map(h => h.innerText.trim()));
  check(headings.length >= 8, `the first screen offers ${headings.length} rows to browse, not one`);
  /* Popular leads.

     The first row of the main screen has to make somebody want to start
     picking, and the topic is "Top 10 Movies of All Time" — so it should be
     films they already have opinions about, not this month's releases. It
     opens on Interstellar, Inception, The Avengers, The Dark Knight.

     "Recent releases" follows, and the two do not overlap at all in their
     first twenty (measured): all-time reach and three-year reach pick
     different films. */
  check(headings[0] === 'POPULAR', `and it opens on "${headings[0]}"`);
  check(headings[1] === 'RECENT RELEASES', `with recent releases under it ("${headings[1]}")`);

  /* And what is IN the opening rows, not just their names.

     "Recent releases" used to sort by year and then by reach, which is not a
     tie-break: strict year order put all of 2026 ahead of all of 2025, so
     the app opened on Project Hail Mary, Obsession, Michael, Disclosure Day
     and Backrooms — five films almost nobody has seen, as the first thing
     anyone saw. A row's NAME cannot catch that; only its contents can. */
  const rowReach = await page.evaluate(() => {
    const out = [];
    for (const sec of [...document.querySelectorAll('section')].slice(0, 2)) {
      const name = (sec.querySelector('.section-h') || {}).innerText || '?';
      const vc = [...sec.querySelectorAll('.card[data-card]')]
        .slice(0, 6)
        .map(c => (byId.get(Number(c.dataset.card)) || {}).vc || 0);
      out.push({ name: name.trim(), min: Math.min(...vc), n: vc.length });
    }
    return out;
  });
  for (const r of rowReach) {
    check(r.n >= 6 && r.min >= 3000,
      `the opening row "${r.name}" leads with films people have actually seen (lowest of its first ${r.n}: ${r.min} votes)`);
  }
  /* The main screen has to show the main thing.

     Measured at iPhone 15 Pro (393x659, and 659 is right: Safari's chrome
     takes ~190px of the 852 the device reports): the header ran to 334px and
     the dock to 130, leaving a 195px band for content — while one rail is
     229px tall. The first row of the app's first screen could not fit on it.
     70% of the screen was chrome.

     The subtitle was the clearest waste: `topicPrompt` builds it FROM the
     title, so "Top 10 Movies of All Time" sat above "Your 10 favorite movies
     of all time." It could never add information, and it cost 52px with its
     gap. This asserts the outcome rather than the cause — whatever the header
     grows into later, a whole rail still has to clear the dock. */
  /* At 659px, not 852.

     `devices['iPhone 15 Pro']` reports the DEVICE's 852, but Safari spends
     about 190 of those on its own chrome, so a page gets 659. Asserted at
     852 this check passes no matter what the header does — proved by putting
     the subtitle back and watching it stay green. The viewport is set
     explicitly here and restored after. */
  const REAL = PHONE;
  const wasViewport = page.viewportSize();
  await page.setViewportSize(REAL);
  await page.waitForTimeout(250);
  const budget = await page.evaluate(() => {
    const rail = document.querySelector('.rail'), dock = document.querySelector('.dock');
    if (!rail || !dock) return null;
    const r = rail.getBoundingClientRect(), d = dock.getBoundingClientRect();
    return { top: Math.round(r.top), railH: Math.round(r.height),
             dockTop: Math.round(d.top), vh: window.innerHeight };
  });
  check(budget && budget.top + budget.railH <= budget.dockTop,
    `the first row fits above the dock at ${budget && budget.vh}px tall `
    + `(header ${budget && budget.top}px + rail ${budget && budget.railH}px vs dock at ${budget && budget.dockTop}px)`);
  check(budget && budget.vh === REAL.height,
    `and that measurement was taken at Safari's real height, not the device's (${budget && budget.vh}px)`);
  if (wasViewport) await page.setViewportSize(wasViewport);
  await page.waitForTimeout(200);

  // "Popular" survives only on the row actually called Popular (Mischa,
  // 2026-08-16). A row named Comedies is a shelf; "Popular comedies" is an
  // argument nobody asked for.
  const genreRows = headings.slice(2);
  check(genreRows.length >= 5, `then a row per genre (${genreRows.length}: ${genreRows.slice(0, 4).join(', ')}…)`);
  check(!genreRows.some(h => /^POPULAR\b/.test(h)),
    'none of which says "Popular" a second time');

  // A genre row asks one of two questions, and which one depends on the row.
  //
  // For a CONTENT genre the question is "is this mostly a comedy", answered by
  // the primary genre — that is what keeps Pulp Fiction ([Thriller, Crime,
  // Comedy]) out of Comedies. For a MEDIUM the question is "is this animated",
  // answered by membership: TMDB files Princess Mononoke as [Adventure,
  // Fantasy, Animation], and a rule that calls that not-an-animated-film is
  // a rule that is simply wrong (Mischa, 2026-08-16).
  const fit = await page.evaluate(() => {
    const MEDIUM = new Set(['Animation', 'Documentary']);
    const rows = window.browseRows(new Set()).filter(r => r.id.startsWith('g:'));
    const bad = [];
    for (const r of rows) {
      const g = r.id.slice(2);
      for (const c of r.cards) {
        const ok = MEDIUM.has(g) ? c.f.g.includes(g) : c.f.g[0] === g;
        if (!ok) bad.push(`${c.f.t} [${c.f.g.join(', ')}] in ${g}`);
      }
    }
    return { rows: rows.length, bad: bad.slice(0, 3), n: bad.length };
  });
  check(fit.n === 0,
    `and every film in a genre row belongs there (${fit.rows} rows, ${fit.n} mismatches${fit.n ? ': ' + fit.bad.join('; ') : ''})`);

  // The specific films that rule exists for.
  const ghibli = await page.evaluate(() => {
    const row = window.browseRows(new Set()).find(r => r.id === 'g:Animation');
    const eligible = window.CATALOG.filter(f => (f.dm || 'movie') === 'movie' && f.g.includes('Animation'));
    const named = ['Spirited Away', 'Princess Mononoke', 'My Neighbor Totoro', "Howl's Moving Castle"];
    return { inRow: row ? row.cards.some(c => c.f.t === 'Spirited Away') : false,
             eligible: named.filter(t => eligible.some(f => f.t === t)).length };
  });
  check(ghibli.eligible === 4,
    `all four Ghibli films are eligible for the animation row (${ghibli.eligible}/4) — under the primary-genre rule three of them were not`);
  check(ghibli.inRow, 'and Spirited Away actually appears in it');

  // The archive tier: pinned award winners with double-digit vote counts stay
  // in the catalog and out of a row somebody is scanning.
  const tier = await page.evaluate(() => {
    const rows = window.browseRows(new Set());
    const offered = rows.flatMap(r => r.cards.map(c => c.f)).filter(f => f.lang && f.lang !== 'en');
    const inCatalog = window.CATALOG.filter(f => f.lang && f.lang !== 'en' && (f.vc || 0) < 500).length;
    return { archiveOffered: offered.filter(f => (f.vc || 0) < 500).map(f => f.t),
             offered: [...new Set(offered.map(f => f.t))], inCatalog };
  });
  check(tier.archiveOffered.length === 0,
    `no archive-tier international film is offered unasked (${tier.inCatalog} of them sit in the catalog, reachable by search and filter)`);
  check(tier.offered.length >= 4 && tier.offered.includes('Parasite'),
    `while the ones people know still appear (${tier.offered.join(', ')})`);

  // ── Studios are a filter, not a row (Mischa, 2026-08-16) ────────────────
  // No Studio Ghibli row by default; a Studio chip that gets you there.
  const studio = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.chips .chip')].map(c => c.innerText.trim());
    const offered = window.facetValues('studio').map(([v, n]) => `${v} (${n})`);
    window.S.filters.studio = 'Studio Ghibli';
    const rows = window.browseRows(new Set());
    const films = [...new Set(rows.flatMap(r => r.cards.map(c => c.f.t)))];
    const heading = rows.map(r => r.title).join(' | ');
    window.S.filters.studio = null;
    const byDefault = window.browseRows(new Set()).map(r => r.title);
    return { chips, offered, films, heading, byDefault };
  });
  check(studio.chips.includes('Studio'),
    `a Studio chip sits beside the others (${studio.chips.join(' · ')})`);
  check(studio.offered.length >= 8,
    `offering the studios the catalog actually labels (${studio.offered.slice(0, 4).join(', ')}…)`);
  check(!studio.byDefault.some(t => /ghibli/i.test(t)),
    'with no Studio Ghibli row by default');
  check(studio.films.includes('Princess Mononoke') && studio.films.includes('My Neighbor Totoro')
        && studio.films.length === 9,
    `and selecting it returns the whole studio (${studio.films.length} films: ${studio.films.slice(0, 3).join(', ')}…)`);
  check(/from Studio Ghibli/.test(studio.heading),
    `named for what was asked for ("${studio.heading}")`);

  // Asking for something IS expressing interest — an explicit filter must not
  // be second-guessed by the archive-tier gate.
  const asked = await page.evaluate(() => {
    window.S.filters.director = 'Akira Kurosawa';
    const n = window.browseRows(new Set()).flatMap(r => r.cards).length;
    window.S.filters.director = null;
    return n;
  });
  check(asked > 0, `naming a director returns their work whatever its vote count (${asked} films)`);

  // Adjacent rows showing the same three posters is what a screenshot caught.
  const echoes = await page.evaluate(() => {
    const rows = window.browseRows(new Set());
    const generic = new Set(rows.filter(r => r.id === 'recent' || r.id === 'popular')
      .flatMap(r => r.cards.map(c => c.f.id)));
    const dupes = rows.filter(r => r.id.startsWith('g:'))
      .flatMap(r => r.cards.filter(c => generic.has(c.f.id)).map(c => c.f.t));
    return dupes;
  });
  check(echoes.length === 0,
    `and no genre row echoes Recent releases or Popular (${echoes.length} repeats)`);

  // Comedies rate lower than dramas, so ranking a Comedies row by acclaim
  // quietly returns dramas with jokes.
  const comedies = await page.evaluate(() => {
    const r = window.browseRows(new Set()).find(x => x.id === 'g:Comedy');
    return r ? r.cards.map(c => c.f.t) : [];
  });
  check(comedies.length > 0 && ['The Hangover', 'Zombieland', 'Home Alone', 'The Mask', 'Ted']
      .some(t => comedies.includes(t)),
    `and the Comedies row holds comedies people have heard of (${comedies.slice(0, 5).join(', ')}…)`);
  // The genre rows are named with the same vocabulary a list name uses, so
  // "Science Fiction" is "sci-fi movies" in both places and "Comedy" is
  // "comedies" in both. A browse row inventing its own word for a genre is how
  // two parts of one app end up disagreeing about what they hold.
  check(headings.includes('COMEDIES') && headings.includes('SCI-FI MOVIES'),
    'genre rows use the list-name vocabulary, not raw catalog labels');
  // Each row must actually be full, or a browse screen is a screen of stubs.
  const railSizes = await page.evaluate(() =>
    [...document.querySelectorAll('.rail')].map(r => r.querySelectorAll('.card').length));
  check(railSizes.every(n => n >= 6), `every row is stocked (smallest ${Math.min(...railSizes)} cards)`);
  check(railSizes.reduce((a, b) => a + b, 0) >= 150,
    `${railSizes.reduce((a, b) => a + b, 0)} titles are reachable without searching`);
  // Rows overlap on purpose — a popular drama belongs in both Popular and
  // Popular dramas. What must NOT repeat is a row that is a copy of another.
  const railIds = await page.evaluate(() => [...document.querySelectorAll('.rail')].map(r =>
    [...r.querySelectorAll('.card')].map(c => c.dataset.card).join(',')));
  check(new Set(railIds).size === railIds.length,
    `no two rows hold the same ${railIds.length} titles in the same order`);

  // ── Search and the refinements stay put while you browse ─────────────────
  // At rest means at rest: say so rather than inheriting whatever scroll
  // position the previous block left. This passed only because the taller
  // (and wrong) 852px viewport made the document short enough that the
  // earlier scroll clamped back to 0.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  const stickyBefore = await page.evaluate(() =>
    Math.round(document.querySelector('.stickybar').getBoundingClientRect().top));
  await page.evaluate(() => window.scrollTo(0, 1600));
  await page.waitForTimeout(250);
  const stuck = await page.evaluate(() => {
    const r = document.querySelector('.stickybar').getBoundingClientRect();
    const q = document.querySelector('#q').getBoundingClientRect();
    return { top: Math.round(r.top), qTop: Math.round(q.top), qBottom: Math.round(q.bottom),
      vh: window.innerHeight,
      chips: document.querySelectorAll('.stickybar .chip').length, y: Math.round(window.scrollY) };
  });
  check(stuck.y > 800, `scrolled ${stuck.y}px down the browse screen`);
  check(stuck.top <= 1, 'the search bar and filters are still pinned to the top');
  check(stuck.qTop >= 0 && stuck.qBottom <= stuck.vh,
    `the search field itself is on screen, not just its container (${stuck.qTop}–${stuck.qBottom} of ${stuck.vh})`);
  check(stuck.chips >= 3, `and the refinements came with it (${stuck.chips} chips)`);
  check(stickyBefore > 0, 'it starts in the flow rather than permanently overlaying the title');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);

  // ── The services sheet must not jump when you tap a service ──────────────
  // It used to re-render itself on every tap, so the sheet replayed its enter
  // transition and appeared to fall away and come back (Mischa: "a weird
  // jitter"). The sheet element must survive the tap, and stay where it is.
  await page.locator('.chip', { hasText: 'Services' }).first().click();
  await page.waitForSelector('.sheet.on', { timeout: 4000 });
  await page.waitForTimeout(420);
  const svcChip = page.locator('.sheet [data-toggle-service]').first();
  const tappedService = (await svcChip.innerText()).trim();
  const settled = () => page.evaluate(() => {
    const sh = document.querySelector('.sheet');
    return { id: sh.dataset.probe, top: Math.round(sh.getBoundingClientRect().top),
      on: sh.classList.contains('on') };
  });
  await page.evaluate(() => { document.querySelector('.sheet').dataset.probe = 'same-element'; });
  const sheetBefore = await settled();
  await svcChip.click();
  // Sample across the whole window a re-render would have animated through.
  const frames = [];
  for (let i = 0; i < 8; i++) { frames.push(await settled()); await page.waitForTimeout(45); }
  check(frames.every(f => f.id === 'same-element'),
    'tapping a service leaves the sheet element in place — it is not rebuilt');
  check(frames.every(f => f.top === sheetBefore.top),
    `and the sheet does not move a pixel (tops: ${[...new Set(frames.map(f => f.top))].join(',')})`);
  check(frames.every(f => f.on), 'nor does it drop its open state and re-enter');
  check(await page.locator(`.sheet [data-toggle-service][aria-pressed="true"]`).count() === 1,
    `while the service itself did toggle on ("${tappedService}")`);
  await page.locator('.sheet [data-act="closesheet"]').click();
  await page.waitForTimeout(420);
  check(await page.locator('.tip').count() === 0,
    'and the tip retires once a service has been chosen, without being dismissed');
  // Put the filter back so the rest of the run sees the unfiltered shelf.
  await page.evaluate(() => { window.S.filters.services = []; window.S.tipDone = true; window.renderBuild(); });
  await page.waitForTimeout(200);

  // ── Copy regression: the repeated meaningless caption is gone ────────────
  const bodyText = await page.locator('body').innerText();
  check(!/widely called great/i.test(bodyText), 'no "Widely called great" caption under every poster');
  check(!/keep going and make the cut/i.test(bodyText), 'the "or keep going and make the cut" line is gone');
  // Round 3: "Everything" was a lie about a catalog of a few hundred titles.
  check(!/Everything —/.test(bodyText), 'the Now showing bar does not claim to show "Everything"');
  // A round figure and a "+" (Mischa, 2026-08-15): an exact count reads as the
  // end of the shelf, a floor reads as a collection that is still growing. The
  // figure must be a true floor — never larger than what is actually there.
  const shelfClaim = bodyText.match(/All ([\d,]+)\+ movies\b/);
  check(!!shelfClaim, `it states the size of the collection instead ("${(bodyText.match(/All [^\n]*collection/) || ['none'])[0]}")`);
  const claimed = shelfClaim ? Number(shelfClaim[1].replace(/,/g, '')) : Infinity;
  const realShelf = await page.evaluate(() => window.CAT.filter(f => (f.dm || 'movie') === 'movie').length);
  check(claimed <= realShelf, `and the figure is a floor, not a boast (${claimed} claimed, ${realShelf} on the shelf)`);
  // 2026-08-15: "shelf" is not a word the user ever sees.
  check(!/\bshelf\b/i.test(bodyText), 'the word "shelf" is gone from the build screen');
  await noBritishSpelling('the build screen');
  await noJargon('the build screen');

  // ── One left edge: every section heading starts at the same x ────────────
  const xs = await page.evaluate(() => {
    const els = [document.querySelector('h1'), document.querySelector('.prompt'),
      ...document.querySelectorAll('.section-h'), document.querySelector('.search')];
    return els.filter(Boolean).map(e => Math.round(e.getBoundingClientRect().left));
  });
  check(new Set(xs).size === 1, `every block shares one left edge (${[...new Set(xs)].join(', ')}px)`);

  const railX = await page.evaluate(() => Math.round(document.querySelector('.rail .card').getBoundingClientRect().left));
  check(railX === xs[0], `the first card in a rail aligns to that same edge (${railX}px)`);

  // ── Adding: the card must NOT leave, and the poster must be seen moving ──
  const firstCard = page.locator('.rail .card').first();
  const firstId = await firstCard.getAttribute('data-card');
  const railCountBefore = await page.locator('.rail .card').count();
  await firstCard.locator('.pin').click();
  check(await page.locator(`.card[data-card="${firstId}"]`).count() === 1, 'the card stays put after adding — it does not vanish or jump');
  check(await page.locator('.rail .card').count() === railCountBefore, 'the rail does not reshuffle under the thumb');
  check(await page.locator(`.card[data-card="${firstId}"][data-in="1"]`).count() === 1, 'the card shows its new state in place');
  check((await page.locator('.dock-top .n').innerText()) === '1 of 10', 'the dock count advances');
  check(await page.locator('.slotmini img').count() === 1, 'the pick appears in slot one');

  // The travelling poster is what makes the destination unambiguous.
  await page.evaluate(() => window.__fliers = 0);
  await page.evaluate(() => new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes)
    if (n.classList && n.classList.contains('flier')) window.__fliers++; }).observe(document.body, { childList: true }));
  await page.locator('.rail .card').nth(1).locator('.pin').click();
  await page.waitForTimeout(80);
  check(await page.evaluate(() => window.__fliers) === 1, 'a poster visibly travels from the card to its slot');

  await page.screenshot({ path: SHOTS + '/1-build.png' });

  // ── Branching: more like this, with a trail you can walk back ────────────
  // Every card now offers `See similar` once it is added, and only then —
  // which is the first moment the question is worth asking, and the same on
  // every row since 2026-08-16. So drilling in is add, then follow.
  await page.evaluate(() => window.renderBuild());
  await page.waitForTimeout(250);
  const drill = page.locator('.rail .card:not(.browse)').nth(1);
  const branchFrom = await drill.getAttribute('data-card');
  await drill.locator('.pin').click();
  await page.waitForTimeout(420);
  await drill.locator('.do-similar').click();
  await page.waitForTimeout(120);
  const h2 = await page.locator('.section-h').first().innerText();
  check(/^MORE LIKE /i.test(h2), `drilling in opens a "${h2}" section`);
  check(await page.locator('.showing .clause').count() >= 1, 'the Now showing bar states the branch you are in');
  const branchCards = await page.locator('.rail').first().locator('.card').count();
  check(branchCards >= 3, `the branch has ${branchCards} films to offer`);
  await page.screenshot({ path: SHOTS + '/2-branch.png' });

  // Going deeper again extends the trail rather than replacing it — into a film
  // that is NOT already on the map. Re-entering a node you had already picked is
  // a different, documented behaviour ("tapping a followed node re-enters the
  // path there"), and taking that branch would make the walk-back assertion
  // below vacuous: it re-roots you on a node whose trail is one long. Which film
  // sits first in a rail is a fact about the shelf, not about the app, and the
  // 2,000-film shelf duly put an already-picked Spider-Man there.
  const fresh = await page.evaluate(() => {
    const rail = document.querySelector('.rail');
    for (const el of rail.querySelectorAll('.card')) {
      const id = +el.dataset.card;
      if (!window.S.graph.nodes[id]) return id;
    }
    return null;
  });
  check(fresh != null, 'the branch offers a film that is not already on the map');
  const nodesBeforeDeeper = await page.evaluate(() => Object.keys(window.S.graph.nodes).length);
  const freshCard = page.locator('.rail').first().locator(`.card[data-card="${fresh}"]`);
  await freshCard.locator('.pin').click();
  await page.waitForTimeout(420);
  await freshCard.locator('.do-similar').click();
  await page.waitForTimeout(120);
  const explored = await page.evaluate(() => Object.keys(window.S.graph.nodes).length);
  check(explored === nodesBeforeDeeper + 1,
    `going deeper extends the path rather than replacing it (${nodesBeforeDeeper} nodes \u2192 ${explored})`);
  const deepFocus = await page.evaluate(() => window.S.graph.focus);

  // THE round-2 defect: walking back used to delete everything ahead of the
  // node you returned to. Nothing may be lost by navigating.
  const nodesBefore = await page.evaluate(() => Object.keys(window.S.graph.nodes).length);
  await page.locator('.showing .clause').first().locator('button').first().click();
  await page.waitForTimeout(150);
  check(await page.evaluate(() => Object.keys(window.S.graph.nodes).length) === nodesBefore,
    `walking back keeps every explored node (${nodesBefore} still there)`);
  check(await page.evaluate(() => window.S.graph.focus) !== deepFocus, 'focus moved back up the path');

  // ── The map ─────────────────────────────────────────────────────────────
  await page.locator('[data-act="openmap"]').click();
  await page.waitForTimeout(200);
  // Scoped to the canvas: the legend's swatches are svgs of their own now.
  check(await page.locator('.map-scroll > svg').count() === 1, 'the map draws the explored graph as one canvas');
  check(await page.locator('.map-node').count() >= 3, `the map shows every node plus the origin (${await page.locator('.map-node').count()})`);
  check(await page.locator('.map-edge').count() >= 2, 'the map draws the edges between them');
  // Labels must not collide with their neighbours' — the map is unreadable
  // the moment two titles overlap.
  const collide = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.map-node text')].map(t => t.getBoundingClientRect());
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) return true;
    }
    return false;
  });
  check(!collide, 'no two map labels overlap');
  check((await page.locator('.map-head h2').innerText()).trim() === 'Map of your selections',
    'the populated map carries the same title');
  // Round 3: the map must be somewhere you can go, not just a log.
  check(await page.locator('.map-node.ghost').count() > 0, 'the map offers unexplored next steps');

  // ── The legend is a visual key, not a sentence (2026-08-15) ─────────────
  check(await page.locator('.map-legend').count() === 0, 'the run-on legend sentence is gone');
  const keyCount = await page.locator('.map-key li').count();
  check(keyCount >= 3, `the legend is a key of ${keyCount} separate marked states`);
  check(await page.locator('.map-key li svg').count() === keyCount, 'every key carries its own drawn swatch');
  const keyLabels = (await page.locator('.map-key li span').allInnerTexts()).map(s => s.trim());
  /* "Top 10" is the product's own name for the object (AGENTS.md, amended
     2026-08-15: product copy says it in digits), and it reads as a single
     noun, so it counts as one word here. Without this the rule would push the
     legend back into the word "Ten", which every other user-facing string has
     just stopped saying. The gate still bites: a sentence-shaped label fails. */
  const keyWords = l => l.replace(/Top 10/g, 'Ten').split(/\s+/).length;
  check(keyLabels.length === keyCount && keyLabels.every(l => l.length > 0 && keyWords(l) <= 3),
    `each key is a short label, three words at most (${keyLabels.join(' | ')})`);
  check(new Set(keyLabels).size === keyLabels.length, 'no two keys carry the same label');
  // Accessibility gate: the states must be told apart with the colour thrown
  // away. In the vault theme --accent and --accent-bright are the same gold,
  // so a key separated by colour would separate nothing there. This signature
  // reads geometry only — tag, dash pattern, filled-or-not — never a hue.
  const sigs = await page.evaluate(() => [...document.querySelectorAll('.map-key li')].map(li =>
    [...li.querySelectorAll('svg *')].map(el => {
      const cs = getComputedStyle(el);
      return el.tagName
        + (cs.strokeDasharray && cs.strokeDasharray !== 'none' ? ':dashed' : '')
        + (cs.fill && cs.fill !== 'none' ? ':filled' : '');
    }).join(',')));
  check(new Set(sigs).size === sigs.length,
    `every key differs in shape, not only colour (${sigs.join(' / ')})`);
  await page.screenshot({ path: SHOTS + '/17-map-legend.png' });

  /* ── The map says so when it continues past the edge (2026-11-18) ─────
     The graph is wider than an iPhone for all but the shallowest path - the
     fan of unexplored steps alone overruns it by about 170px - and the view
     opens CENTRED on where you are, so a whole branch can sit off the left
     edge with nothing to say so. A fade now marks each side that has
     something beyond it.

     The rule under test is the exact one, not a sample of it: a side is faded
     if and only if there is scroll left in that direction. Asserting that at
     three positions catches a fade stuck on as surely as one stuck off, and
     does not depend on where the centring happens to land. The 2px slack
     matches the implementation's, for sub-pixel scroll positions. */
  const edgeState = () => page.evaluate(() => {
    const sc = document.querySelector('.map-scroll');
    const l = document.querySelector('.map-fade.l'), r = document.querySelector('.map-fade.r');
    if (!sc || !l || !r) return null;
    return { max: Math.round(sc.scrollWidth - sc.clientWidth), left: Math.round(sc.scrollLeft),
      l: l.classList.contains('on'), r: r.classList.contains('on') };
  });
  const edgesAgree = f => f && f.l === (f.left > 2) && f.r === (f.left < f.max - 2);
  const say = f => f ? `${f.left}/${f.max} scrolled, faded ${f.l ? 'left' : '—'} ${f.r ? 'right' : '—'}`
                     : 'no map on screen';

  const centred = await edgeState();
  check(centred && centred.max > 0,
    `the graph runs past the phone (${centred ? centred.max : '?'}px beyond the screen)`);
  check(edgesAgree(centred), `opened centred, the fade marks the side with more on it (${say(centred)})`);

  await page.evaluate(() => { document.querySelector('.map-scroll').scrollLeft = 0; });
  await page.waitForTimeout(160);
  const hardLeft = await edgeState();
  check(edgesAgree(hardLeft), `at the left end nothing is faded leftwards (${say(hardLeft)})`);

  await page.evaluate(() => { const sc = document.querySelector('.map-scroll'); sc.scrollLeft = sc.scrollWidth; });
  await page.waitForTimeout(160);
  const hardRight = await edgeState();
  check(edgesAgree(hardRight), `at the right end nothing is faded rightwards (${say(hardRight)})`);

  // And a graph with room to spare is not dimmed at all. The fade is a
  // statement about content, so with nothing beyond the edge it must not show.
  await page.setViewportSize({ width: 700, height: 900 });
  await page.waitForTimeout(300);
  const roomy = await edgeState();
  check(roomy && roomy.max === 0 && !roomy.l && !roomy.r,
    `a graph that fits its screen is not faded (${say(roomy)})`);
  await page.setViewportSize(PHONE);
  await page.waitForTimeout(200);
  /* Re-open rather than scroll back. The checks further down measure the map
     as it OPENS - that it lands centred on where you are - and a view this
     block has dragged to both ends and resized twice is not a view that has
     just opened. Closing and opening it is the only honest reset. */
  await page.locator('.mapview [data-act="closemap"]').click();
  await page.waitForTimeout(160);
  await page.locator('[data-act="openmap"]').first().click();
  await page.waitForTimeout(450);

  // ── A speculative step may never look like a selection ──────────────────
  const ghostArt = await page.evaluate(() =>
    [...document.querySelectorAll('.map-node.ghost')].some(g => g.querySelector('image')));
  check(!ghostArt, 'an unexplored step wears no poster — the map cannot imply a pick');
  check(await page.locator('.map-node.ghost .map-plus').count() > 0,
    'it carries a + where the artwork would be, so the difference survives greyscale');
  check(await page.locator('.map-node.focus .map-here').count() === 1,
    '"you are here" is a marker above the plate, not only a coloured ring');
  check(await page.locator('.map-node.picked .map-tick').count() > 0,
    'a pick carries a tick, not only a gold ring');
  // The invariant behind the whole bug: artwork means "this is on your path".
  const honest = await page.evaluate(() => [...document.querySelectorAll('.map-node')].every(g => {
    if (!g.querySelector('image')) return true;
    const id = +g.dataset.mapnode;
    return Number.isFinite(id) && !!window.S.graph.nodes[id];
  }));
  check(honest, 'every node drawn with artwork is a film actually on your path');

  // Both themes, because the vault is where a colour-only key would collapse:
  // there --accent and --accent-bright are the same gold. Every marker that
  // carries a state must still be drawn.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(120);
  check(await page.locator('.map-key li').count() === keyCount, 'the key survives the vault theme');
  check(await page.locator('.map-node.ghost .map-plus').count() > 0, 'the + is drawn in the vault theme too');
  check(await page.locator('.map-node.focus .map-here').count() === 1, 'and so is the "you are here" caret');
  const darkSigs = await page.evaluate(() => [...document.querySelectorAll('.map-key li')].map(li =>
    [...li.querySelectorAll('svg *')].map(el => {
      const cs = getComputedStyle(el);
      return el.tagName
        + (cs.strokeDasharray && cs.strokeDasharray !== 'none' ? ':dashed' : '')
        + (cs.fill && cs.fill !== 'none' ? ':filled' : '');
    }).join(',')));
  check(new Set(darkSigs).size === darkSigs.length, 'the keys stay shape-distinct in the vault theme');
  await page.screenshot({ path: SHOTS + '/18-map-legend-dark.png' });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(120);

  // The map must open where you are, not at its corner.
  await page.waitForTimeout(120);
  const fv = await page.evaluate(() => {
    const el = document.querySelector('.map-node.focus');
    const sc = document.querySelector('.map-scroll');
    if (!el || !sc) return { ok: false, why: 'no focus node rendered' };
    const a = el.getBoundingClientRect(), b = sc.getBoundingClientRect();
    return { ok: a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1,
      why: `el ${Math.round(a.left)}-${Math.round(a.right)}; view ${Math.round(b.left)}-${Math.round(b.right)}; ` +
           `scrollLeft ${sc.scrollLeft}, scrollWidth ${sc.scrollWidth}, clientWidth ${sc.clientWidth}` };
  });
  check(fv.ok, `the map opens centred on where you are (${fv.why})`);
  const ghostId = await page.locator('.map-node.ghost').first().getAttribute('data-mapnode');
  const beforeWalk = await page.evaluate(() => Object.keys(window.S.graph.nodes).length);
  await page.locator(`.map-node[data-mapnode="${ghostId}"]`).click();
  await page.waitForTimeout(250);
  check(await page.locator('.mapview').count() === 1, 'following a step from the map keeps you in the map');
  check(await page.evaluate(() => Object.keys(window.S.graph.nodes).length) === beforeWalk + 1,
    'the followed step joins the graph');
  check(await page.evaluate(() => window.S.graph.focus) === +ghostId, 'and becomes the focus');
  await page.screenshot({ path: SHOTS + '/7-map.png' });

  // Re-entering the deep node from the map is how you get forward again.
  await page.locator(`.map-node[data-mapnode="${deepFocus}"]`).click();
  await page.waitForTimeout(200);
  await page.locator('[data-act="openmap"]').click();
  await page.waitForTimeout(200);
  await page.locator(`.map-node[data-mapnode="${deepFocus}"]`).click();
  await page.waitForTimeout(200);
  check(await page.evaluate(() => window.S.graph.focus) === deepFocus, 'tapping a followed node re-enters the path there');
  check(await page.locator('.mapview').count() === 0, 'the map closes when you pick a node');

  // ── Round 4: the reason differs per film, and a rail is not one filmography
  const toy = await page.evaluate(() => {
    const seed = [...window.byId.values()].find(f => f.t === 'Toy Story');
    if (!seed) return null;
    window.S.graph.nodes = {}; window.S.graph.roots = []; window.S.graph.focus = null;
    window.S.filters = { services: [], genre: null, director: null, actor: null };
    window.S.q = '';
    return seed.id;
  });
  if (toy) {
    await page.evaluate(id => { window.S.graph.nodes[id] = { id, parent: null, kids: [], kind: 'followed' };
      window.S.graph.roots = [id]; window.S.graph.focus = id; }, toy);
    await page.locator('.chip[data-sheet="genre"]').click();
    await page.waitForTimeout(150);
    await page.locator('.sheet [data-act="closesheet"]').click();
    await page.waitForTimeout(350);
    const first = await page.locator('.rail .card').first().locator('.t').innerText();
    check(/^Toy Story \d/.test(first), `a series leads its own rail ("${first}" tops more-like-Toy-Story)`);
    const firstWhy = (await page.locator('.rail .card').first().locator('.why').innerText()).trim();
    check(/^More Toy Story/.test(firstWhy), `and says which claim it is making ("${firstWhy}")`);

    // No rail may be dominated by one director.
    const worst = await page.evaluate(() => {
      let worst = 0;
      for (const rail of document.querySelectorAll('.rail')) {
        const counts = {};
        for (const c of rail.querySelectorAll('.card')) {
          const d = window.byId.get(+c.dataset.card)?.d || '-';
          counts[d] = (counts[d] || 0) + 1;
          worst = Math.max(worst, counts[d]);
        }
      }
      return worst;
    });
    check(worst <= 4, `no rail is one person's filmography (most by a single director: ${worst})`);
  }

  // ── Services filter: the top-priority refinement ─────────────────────────
  await page.locator('.chip[data-sheet="services"]').click();
  await page.waitForTimeout(250);
  check(await page.locator('.sheet [data-toggle-service]').count() > 0, 'the subscriptions sheet lists real services');
  const svcId = await page.locator('.sheet [data-toggle-service]').first().getAttribute('data-toggle-service');
  await page.locator(`[data-toggle-service="${svcId}"]`).click();
  await page.waitForTimeout(150);
  await page.locator('.sheet [data-act="closesheet"]').click();
  await page.waitForTimeout(300);
  const onlyOnService = await page.evaluate(svc => {
    const region = window.S.region;
    return [...document.querySelectorAll('.rail .card')].every(c => {
      const f = window.byId.get(+c.dataset.card);
      return ((f.sv || {})[region] || []).includes(svc);
    });
  }, svcId);
  check(onlyOnService, `with a service filter on, every suggested film is actually on ${svcId}`);
  const heads = await page.locator('.section-h').allInnerTexts();
  check(heads.some(h => /^ON /i.test(h)), `a rail is headed by the service itself (${heads.join(' | ')})`);
  await page.screenshot({ path: SHOTS + '/3-services.png' });

  // The map must say what is shaping what it offers, or it looks like it lost
  // your context (round 3). It must still say so after the round-4 rewrite.
  const svcName = await page.evaluate(id => (SERVICES.find(x => x[0] === id) || [, id])[1], svcId);
  await page.locator('.showing [data-act="openmap"]').click();
  await page.waitForTimeout(200);
  const mapCtx = await page.locator('.map-context').innerText();
  check(mapCtx.includes(svcName), `the map states the active filter ("${mapCtx.replace(/\s+/g, ' ').trim()}")`);
  await page.locator('.mapview [data-act="closemap"]').click();
  await page.waitForTimeout(150);

  // Clearing the filter returns the screen to its own home.
  await page.locator('.chip[data-sheet="services"] [data-clear]').click();
  await page.waitForTimeout(150);
  check(await page.evaluate(() => window.S.filters.services.length) === 0, 'the filter chip clears in place');

  // ── Dead ends must hand you the way out (round 3) ───────────────────────
  await page.evaluate(() => {
    // Force a query that cannot match: a director filter that contradicts the
    // genre filter is the shape of dead end a real user stumbles into.
    window.S.filters.genre = 'Horror';
    window.S.filters.director = 'Christopher Nolan';
    window.S.filters.services = [];
    window.dispatchEvent(new Event('resize'));
  });
  await page.locator('.chip[data-sheet="genre"]').click();
  await page.waitForTimeout(200);
  await page.locator('.sheet [data-act="closesheet"]').click();
  await page.waitForTimeout(350);
  const zero = await page.evaluate(() => window.S ? document.querySelector('.showing').innerText : '');
  check(/0 movies/.test(zero), `the dead end is reported honestly (${zero.split('\n').pop()})`);
  const escapes = await page.locator('.escape').count();
  check(escapes >= 2, `it offers ${escapes} ways out rather than just a wall`);
  const escapeText = await page.locator('.escape').first().innerText();
  check(/\d+ movies?$/.test(escapeText.trim()), `each way out says what it would get you ("${escapeText}")`);
  await page.screenshot({ path: SHOTS + '/8-deadend.png' });
  await page.locator('.escape').first().click();
  await page.waitForTimeout(250);
  check(await page.locator('.rail .card').count() > 0, 'taking a way out actually produces films');
  await page.evaluate(() => { window.S.filters.genre = null; window.S.filters.director = null; });
  await page.locator('.chip[data-sheet="genre"]').click();
  await page.waitForTimeout(200);
  await page.locator('.sheet [data-act="closesheet"]').click();
  await page.waitForTimeout(350);

  // ── Search: live, debounced, clearable ──────────────────────────────────
  await page.fill('#q', 'godfather');
  await page.waitForTimeout(400);
  check(await page.locator('.row').count() > 0, 'search returns results as you type, with no submit step');
  await page.locator('.row .add').first().click();
  check(await page.locator('.row').count() > 0, 'adding from a search result leaves the results in place');
  // Two controls legitimately clear the query now: the in-field ⊗ and the
  // query's own chip in Now showing. Both must work.
  await page.locator('.showing [data-act="clearq"]').click();
  await page.waitForTimeout(200);
  check(await page.locator('.rail .card').count() > 0, 'dropping the query chip returns to the suggestions');
  await page.fill('#q', 'batman');
  await page.waitForTimeout(400);
  check(await page.locator('.row').count() > 0, 'search works again after clearing');
  await page.locator('.search [data-act="clearq"]').click();
  await page.waitForTimeout(200);
  check(await page.locator('.rail .card').count() > 0, 'the in-field clear returns to the suggestions too');

  // ── Fill to ten, then reorder in one place ──────────────────────────────
  while (await page.evaluate(() => window.S.tray.length) < 10) {
    const free = page.locator('.rail .card[data-in="0"]').first();
    if (!(await free.count())) break;
    await free.locator('.pin').click();
    await page.waitForTimeout(30);
  }
  check(await page.evaluate(() => window.S.tray.length) === 10, 'the Ten fills to ten');

  await page.locator('[data-act="arrange"]').click();
  await page.waitForTimeout(300);
  check(await page.locator('.tenrow').count() === 10, 'the Ten opens as one reorderable list');
  const before = await page.evaluate(() => window.S.tray.slice(0, 2));
  await page.locator('.tenrow').nth(1).locator('[data-dir="-1"]').click();
  await page.waitForTimeout(80);
  const after = await page.evaluate(() => window.S.tray.slice(0, 2));
  check(after[0] === before[1] && after[1] === before[0], 'moving a row up reorders the Ten in place');
  check(await page.locator('.tenrow').first().locator('.num').innerText() === '1', 'the numerals renumber');
  await page.screenshot({ path: SHOTS + '/4-arrange.png' });

  // ── Finish → reveal ─────────────────────────────────────────────────────
  await page.locator('[data-act="finish"]').click();
  await page.waitForSelector('.vault', { timeout: 5000 });
  await page.waitForTimeout(900);
  check(await page.locator('.skip.on').count() === 1, 'the reveal becomes skippable after 0.8s, not before');
  await page.waitForTimeout(2600);
  /* The ceremony lands on the LIST. It used to assemble a badge and strike an
     inscription onto a ribbon; both retired 2026-11-18 (specs/badges.md).
     What this has to prove is that the thing you just made is what you are
     shown, in order, and completely. */
  const landed = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.vault .rrow')];
    return {
      rows: rows.length,
      settled: rows.filter(r => r.classList.contains('on')).length,
      order: rows.map(r => r.querySelector('.num').textContent.trim()).join(','),
      named: (document.querySelector('.vault .revealed-name') || {}).textContent || '',
      noBadge: document.querySelectorAll('.vault .badge-wrap, .vault #l-ribbon').length,
    };
  });
  check(landed.rows === 10 && landed.settled === 10,
    `the reveal lands on the ten itself (${landed.settled} of ${landed.rows} rows settled)`);
  check(landed.order === '1,2,3,4,5,6,7,8,9,10',
    `in rank order (${landed.order})`);
  check(/^Your Top 10 /.test(landed.named.trim()),
    `and names it as yours: your Top 10 for that list ("${landed.named.trim()}")`);
  check(landed.noBadge === 0,
    'with no composed badge anywhere on it — that system is retired');
  await page.screenshot({ path: SHOTS + '/5-reveal.png' });
  await page.waitForSelector('.after.on', { timeout: 5000 });
  await page.locator('[data-act="done"]').click();

  // ── After a finished Ten: closer in, or a different kind of list ────────
  await page.waitForSelector('.sug-topic', { timeout: 5000 });
  const finishedText = await page.locator('body').innerText();
  check(/or a different kind of list/i.test(finishedText), 'finishing offers other kinds of list, not just more films');
  check(/Shows of All Time/i.test(finishedText), 'TV shows is offered as the next domain');

  // ── Sharing: the app produces the link its own web page reads ───────────
  // M5. The two directions live in one module (share.js) precisely so they
  // cannot drift; this proves the app end actually calls it.
  const shareable = await page.evaluate(() => {
    const url = Share.link({
      title: window.S.topic.title, author: 'you', topicId: window.S.topic.id,
      items: window.S.ranked, unlocked: true,
    }, 'https://example.test');
    const parsed = Share.fromLocation(new URL(url));
    return {
      url,
      // The link carries the LIST's name; the page shows it as a Top 10, with
      // whose it is in the byline (2026-11-22: a list vs somebody's Top 10).
      title: parsed.title === 'Top 10 ' + window.S.topic.title,
      items: parsed.items.map(f => f.id).join() === window.S.ranked.join(),
      unlocked: parsed.unlocked === true,
      // The reader's own picks are the comparison, not the sender's.
      noSenderPicks: parsed.mine.length === 0,
    };
  });
  check(await page.locator('[data-act="share"]').count() === 1,
    'the finished screen offers a share action');
  check(/\/ten\?/.test(shareable.url), `and it builds a link to the public page (${shareable.url.slice(0, 60)}…)`);
  check(shareable.title && shareable.items,
    'that round-trips the list and its name');
  check(shareable.noSenderPicks,
    'and does not carry the sender\'s own ten — the comparison is the reader\'s');
  check(/coming next/i.test(finishedText), 'and the unbuilt domains are named rather than hidden');
  check(!/see other people/i.test(finishedText), 'discovery is NOT offered after the first list');

  // ── Rabbit hole ─────────────────────────────────────────────────────────
  check((await page.locator('.sug-topic').count()) >= 5, 'at least five topic suggestions after completion');
  const picks = await page.evaluate(() => window.S.ranked.map(id => window.byId.get(id)));
  const genres = new Set(picks.flatMap(f => f.g));
  for (const why of await page.locator('.sug-topic .why').allInnerTexts()) {
    const m = why.match(/^Not one (.+?) movie made your ten/);
    if (m) check(![...genres].some(g => g.toLowerCase() === m[1].toLowerCase()), `"${why}" is true of these ten`);
  }
  const levels = new Set(await page.locator('.sug-topic .lvl').allInnerTexts());
  check(levels.size >= 3, `suggestions span three specificity levels (${[...levels].join(', ')})`);
  check(/Your 10 favorite/.test(finishedText) || (await page.locator('.sug-topic').count()) > 0,
    'the finished screen is written in the new voice');
  await noBritishSpelling('the finished screen');
  await noJargon('the finished screen');
  await page.screenshot({ path: SHOTS + '/6-finished.png', fullPage: true });

  const topicName = await page.locator('.sug-topic .t').first().innerText();
  await page.locator('.sug-topic').first().click();
  await page.waitForTimeout(150);
  check(await page.locator('h1').innerText() === topicName, `a suggestion lands in a scoped build screen for "${topicName}"`);
  check(await page.locator('.rail .card').count() > 0, 'the scoped topic still has films to offer');

  // ── Draft persistence ───────────────────────────────────────────────────
  await page.locator('.rail .card').first().locator('.pin').click();
  await page.reload({ waitUntil: 'networkidle' });
  check((await page.locator('.dock-top .n').innerText()) === '1 of 10', 'the draft survives a reload');

  // ── A second list unlocks discovery, and TV is a real shelf ─────────────
  await page.evaluate(() => {
    const tv = window.makeTopic({ domain: 'tv' });
    window.S.topic = tv; window.S.tray = []; window.S.q = '';
    window.S.graph = { nodes: {}, roots: [], focus: null };
    window.S.filters = { services: [], genre: null, director: null, actor: null };
  });
  await page.locator('.chip[data-sheet="genre"]').click();
  await page.waitForTimeout(150);
  await page.locator('.sheet [data-act="closesheet"]').click();
  await page.waitForTimeout(350);
  const tvOnly = await page.evaluate(() => [...document.querySelectorAll('.rail .card')]
    .every(c => (window.byId.get(+c.dataset.card) || {}).dm === 'tv'));
  check(tvOnly, 'the TV topic offers only shows — a Ten never mixes domains');
  check(await page.locator('.rail .card').count() > 0, 'and the TV collection is populated');
  // The domain noun follows the domain: a TV Ten must never say "movies".
  const tvText = await page.locator('body').innerText();
  check(/All [\d,]+\+ shows\b/.test(tvText),
    'a TV Ten counts shows, not movies, in the Now showing bar');
  check(!/\bmovies?\b/i.test(await page.locator('#q').getAttribute('placeholder')),
    'and searches "shows", not "movies"');
  await noBritishSpelling('a TV Ten');
  await noJargon('a TV Ten');

  while (await page.evaluate(() => window.S.tray.length) < 10) {
    const free = page.locator('.rail .card[data-in="0"]').first();
    if (!(await free.count())) break;
    await free.locator('.pin').click();
    await page.waitForTimeout(25);
  }
  await page.locator('[data-act="arrange"]').click();
  await page.waitForTimeout(300);
  await page.locator('[data-act="finish"]').click();
  await page.waitForSelector('.vault', { timeout: 5000 });
  await page.locator('[data-act="skip"]').click();
  await page.waitForSelector('.after.on', { timeout: 5000 });
  await page.locator('[data-act="done"]').click();
  await page.waitForTimeout(200);
  check(await page.evaluate(() => window.S.done.length) === 2, 'two finished Tens are remembered');
  check(/See other people/i.test(await page.locator('body').innerText()),
    'discovery IS offered after the second list');

  // ── Books: the third shelf, entered the way a user would enter it ──────
  // The books catalog is a separate file (books.js) with its own artwork that
  // is not on TMDB, so this block proves three things the other domains
  // cannot: that a domain can bring its own pictures, that the shelf is
  // really only books, and that none of the film vocabulary leaked in.
  const booksOffer = page.locator('.sug-topic', { hasText: 'Books of All Time' }).first();
  check(await booksOffer.count() === 1, 'books is offered as a real list to make, not a "coming next" row');
  await booksOffer.click();
  await page.waitForTimeout(300);
  check(await page.locator('h1').innerText() === 'Books of All Time',
    'and it lands on the Books build screen, under the name the list will carry');
  check(await page.locator('.rail .card').count() > 0, 'the books shelf is populated');

  const booksOnly = await page.evaluate(() => [...document.querySelectorAll('.rail .card')]
    .every(c => (window.byId.get(+c.dataset.card) || {}).dm === 'book'));
  check(booksOnly, 'the books topic offers only books — a Ten never mixes domains');

  // Artwork is the whole screen, so a cover that does not load is not a
  // cosmetic problem. Only the cards actually on screen are judged: the rest
  // are loading="lazy" and have deliberately not started.
  await page.waitForTimeout(400);
  const covers = await page.evaluate(() => {
    const seen = [...document.querySelectorAll('.rail .card .art img')].filter(i => {
      const r = i.getBoundingClientRect();
      return r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0;
    });
    return { n: seen.length, loaded: seen.filter(i => i.complete && i.naturalWidth > 0).length,
             own: seen.every(i => /\/covers\//.test(i.src)), sample: (seen[0] || {}).src };
  });
  check(covers.own, `book cards ask for the book's own cover rather than a TMDB path (${covers.sample})`);
  check(covers.n >= 3 && covers.loaded === covers.n, `every book cover on screen renders (${covers.loaded}/${covers.n})`);

  // The axes a book has, and none of the ones it does not.
  const bookChips = (await page.locator('.chip').allInnerTexts()).map(t => t.trim());
  check(bookChips.some(c => /^Author/.test(c)) && bookChips.some(c => /^Subject/.test(c)),
    `the refinements are named for books (${bookChips.join(', ')})`);
  check(!bookChips.some(c => /Services|Actor|Director|Genre/.test(c)),
    'and a book is not offered a Director, an Actor, or a streaming service');

  // Two things at once: the noun is the books shelf's noun, and the NUMBER is
  // the books shelf's number. The bar used to count the whole catalog — all
  // 2,932 movies, shows and books — and call the total "books".
  const bodyBooks = await page.locator('body').innerText();
  const bookCount = await page.evaluate(() => window.CAT.filter(f => f.dm === 'book').length);
  const wholeCatalog = await page.evaluate(() => window.CAT.length);
  const bookClaim = bodyBooks.match(/All ([\d,]+)\+ books\b/);
  const bookN = bookClaim ? Number(bookClaim[1].replace(/,/g, '')) : Infinity;
  check(bookN <= bookCount && bookN >= bookCount * 0.9,
    `the Now showing bar counts this shelf's books (${bookN}+ of ${bookCount}), not the whole ` +
    `catalog (${wholeCatalog}) — and rounding never costs more than a tenth of the shelf`);
  check(!/\bfilms?\b/i.test(bodyBooks), 'nothing on the books screen calls a book a film');
  check(!/\bnovels?\b/i.test(bodyBooks), 'and nothing calls it a novel');

  // "More like this" has to make a claim a reader would make. Reached the way
  // a reader reaches it on a browse row: pick the book, then See similar.
  await page.locator('.rail .card.browse .pin').first().click();
  await page.waitForTimeout(420);
  await page.locator('.rail .card.browse .do-similar').first().click();
  await page.waitForTimeout(250);
  const bookHead = await page.locator('.section-h').first().innerText();
  check(/^MORE LIKE /i.test(bookHead), `drilling into a book opens a "${bookHead}" section`);
  const whys = await page.locator('.rail .card .why').allInnerTexts();
  check(whys.length > 0, `the branch says why each book is there (${whys.length} reasons)`);
  check(!whys.some(w => /watched/i.test(w)), 'no books rail claims two books are "watched" together');
  check(whys.some(w => /^(More |Also |Often read)/.test(w.trim())),
    `the claims are the book axes — series, author, subject, read-together (${whys.slice(0, 3).join(' | ')})`);

  /* A domain brings its own word for its artwork, too.

     The dock said "Tap a poster to start" in front of a wall of book covers
     — the same class of mistake as calling a TV network a studio, which this
     file already fixed. A books shelf has covers. */
  const bookDockHint = await page.evaluate(() => {
    const t = { ...window.S.topic };
    window.S.topic = window.makeTopic({ domain: 'book' });
    window.S.tray = [];
    window.renderDock();
    const h = document.querySelector('.dock-top .hint').innerText.trim();
    window.S.topic = t;
    return h;
  });
  check(/cover/i.test(bookDockHint) && !/poster/i.test(bookDockHint),
    `a books shelf is tapped by its covers, not its posters ("${bookDockHint}")`);

  while (await page.evaluate(() => window.S.tray.length) < 10) {
    const free = page.locator('.rail .card[data-in="0"]').first();
    if (!(await free.count())) break;
    await free.locator('.pin').click();
    await page.waitForTimeout(25);
  }
  check(await page.evaluate(() => window.S.tray.length) === 10, 'a books Ten fills to ten');
  const trayAllBooks = await page.evaluate(() =>
    window.S.tray.every(id => (window.byId.get(id) || {}).dm === 'book'));
  check(trayAllBooks, 'and every one of the ten is a book');
  await page.screenshot({ path: SHOTS + '/12-books.png' });

  await page.locator('[data-act="arrange"]').click();
  await page.waitForTimeout(300);
  check(await page.locator('.tenrow').count() === 10, 'the books Ten opens as one reorderable list');
  await page.locator('[data-act="finish"]').click();
  await page.waitForSelector('.vault', { timeout: 5000 });
  await page.locator('[data-act="skip"]').click();
  await page.waitForSelector('.after.on', { timeout: 5000 });
  const bookInsc = await badgeInscription(page);
  check(!/film/i.test(bookInsc), `a book badge is inscribed about books ("${bookInsc}")`);
  await page.locator('[data-act="done"]').click();
  await page.waitForTimeout(250);
  const afterBooks = await page.locator('body').innerText();
  check(/More books, closer in/i.test(afterBooks), 'finishing a books Ten offers more books, closer in');
  // Split case-insensitively: section headings are uppercased by CSS, and
  // innerText returns what is rendered, not what is in the markup.
  check(!/\bfilms\b/i.test(afterBooks.split(/or a different kind of list/i)[0]),
    'and its own suggestions are phrased in books');

  // ── Discovery, and the reveal gate ──────────────────────────────────────

  // ── Discovery: other people's Top 10 lists, and the reveal gate ─────────
  await page.locator('[data-act="discover"]').click();
  await page.waitForTimeout(250);
  const cardCount = await page.locator('.lrow').count();
  check(cardCount >= 5, `other people have Top 10 lists to look at (${cardCount})`);
  check((await page.locator('h1').innerText()) === 'Browse',
    'the screen is called Browse, like its tab');
  // Round 5: the blurb under the title described what the cards below it were
  // already showing, so it only pushed the first card down the screen.
  check(await page.locator('.prompt').count() === 0, 'and carries no blurb under the title');
  await noGenreDirectory('Browse, before you have made a list on it');

  // ── The LIST NAME leads, the line under it is subordinate (round 5) ─────
  const type = await page.evaluate(() => [...document.querySelectorAll('.lrow')].map(r => {
    const name = (r.querySelector('.lname') || r.closest('.cmp').querySelector('.yours .lname')), line = r.querySelector('.lline');
    const px = el => parseFloat(getComputedStyle(el).fontSize);
    return { name: name.innerText.trim(), nameSize: px(name), src: r.dataset.src,
             who: r.querySelector('.lwho b').innerText.trim(),
             claim: line.innerText.trim(), claimSize: px(line) };
  }));
  check(type.length === cardCount && type.every(t => t.nameSize > t.claimSize),
    `the list's name is the biggest type over every list (${type[0].nameSize}px name vs ` +
    `${type[0].claimSize}px line)`);
  check(type.every(t => t.nameSize >= t.claimSize * 1.25),
    'and dominant, not merely larger — at least a quarter again the line under it');
  /* THE TITLE OF A ROW IS WHATEVER TELLS THE ROWS APART (2026-12-02, Mischa:
     "What is the leading piece of info, the username or the top 10 list
     name?"). Here every row is for a different list, so the list's name
     leads and who made it is the byline under it: first in the row, above
     the byline, and at a clearly bigger size — never both at one weight. */
  const cardOrder = await page.evaluate(() => [...document.querySelectorAll('.lrow.card')].map(r => {
    const n = r.querySelector('.lname'), w = r.querySelector('.lwho b');
    return { first: r.firstElementChild === n,
      above: n.getBoundingClientRect().bottom <= w.getBoundingClientRect().top + 0.5,
      ratio: parseFloat(getComputedStyle(n).fontSize) / parseFloat(getComputedStyle(w).fontSize) };
  }));
  check(cardOrder.length === cardCount
        && cardOrder.every(c => c.first && c.above && c.ratio >= 1.25),
    `on rows for different lists the list's name leads and who made it is the byline under it `
    + `(${cardOrder.filter(c => c.first && c.above).length}/${cardOrder.length}, name `
    + `${Math.min(...cardOrder.map(c => c.ratio)).toFixed(2)}x the byline)`);
  // Since the correction of 2026-08-15 the name IS the topic, so it appears
  // once. Two people on the same topic share a name and are told apart by the
  // line beneath — which is the point of Sam and Theo both being on Crime.
  /* NO TOPIC IS SHOWN AS IF IT WERE A LIST (2026-11-20, Mischa: "Topics
     seem like lists"). The heading that grouped lists that morning was the
     list's own name. Now every list name on the page belongs to a list that
     says whose it is — yours, a person's or a ranking's — and two lists with
     one name never sit side by side. */
  const listNames = await page.evaluate(() => ({
    bare: document.querySelectorAll('.thead, .tgroup').length,
    orphans: [...document.querySelectorAll('#app .lname')]
      .filter(n => !n.closest('.yours, .lrow')?.querySelector('.src-mark')).length,
    order: [...document.querySelectorAll('[aria-labelledby="b-more"] .lrow.card .lname')].map(e => e.textContent.trim()),
  }));
  check(listNames.bare === 0 && listNames.orphans === 0,
    'no topic heading on the page — every list name sits on a list that says whose it is');
  check(listNames.order.every((n, i) => i === 0 || n !== listNames.order[i - 1]),
    `and two lists with one name never sit side by side (${listNames.order.length} in More lists)`);

  /* ── Every card makes an argument, not an introduction ──────────────────
     Mischa, 2026-11-17: "Who is Sam, why do I care about his top 10, why
     would that make me want to make my own?" The card used to answer none of
     those — it said "A Top 10 by Sam" and left the rest to the reader. Now
     it leads with a claim drawn from the list itself. */
  check(type.every(t => /\S/.test(t.claim)), 'every card leads with a claim');
  check(!/A Top 10 by/i.test(await page.locator('body').innerText()),
    'and none of them leads with a stranger\'s name instead');
  // The claim has to be ABOUT something — it names the person and a title,
  // so it cannot collapse to a label.
  check(type.every(t => t.claim.split(/\s+/).length >= 5),
    `each claim is a sentence, not a label (shortest: "${type.map(t => t.claim).sort((a, b) => a.length - b.length)[0]}")`);
  check(new Set(type.map(t => t.claim)).size === type.length,
    'and no two cards make the same claim');
  // Two people on the same topic must still be told apart, now that the line
  // under the name is the only thing distinguishing them.
  const sameTopic = type.filter(t => /Crime Movies of the 90s/.test(t.name));
  check(sameTopic.length === 2 && sameTopic[0].claim !== sameTopic[1].claim
        && sameTopic[0].who !== sameTopic[1].who,
    `two lists on one topic read differently, under one heading (${sameTopic.length} found)`);

  // ── A NAME IS A RULE, TRUE OF ALL TEN ───────────────────────────────────
  // The correction Mischa made on 2026-08-15: a list called "Top 10 Crime
  // Movies of the 90s" holds ten crime movies from the 90s, not four. The name
  // comes from the criteria, the criteria filter the shelf, so the only way
  // this can fail is if the two ever come apart.
  const named = await page.evaluate(() => window.SOURCES.map(p => {
    const ten = window.theirTen(p);
    return { who: p.label, name: window.listName(ten.ranked, p.topic), title: p.topic.title,
      crit: p.crit, supply: window.supply(p.topic),
      hold: ten.ranked.filter(f => window.inTopic(f, p.topic)).length, n: ten.ranked.length };
  }));
  check(named.length === cardCount, 'every card on screen is a generated name');
  for (const l of named) {
    check(!!l.name && !/^Top 10 /.test(l.name), `"${l.name}" is a list, named in plain words for its criteria`);
    check(l.name === l.title, `and the name shown is the topic's own name, nothing derived`);
    check(l.n === 10 && l.hold === 10,
      `"${l.name}" is true of ${l.who}'s list ${l.hold} times out of ${l.n} — all ten, by construction`);
    check(l.supply >= 10,
      `and the collection can supply it (${l.supply} candidates match ${JSON.stringify(l.crit)})`);
  }
  // Two cards may share a name only by sharing a topic; two topics may never
  // produce the same name, or the badge gate would be unreadable.
  const byName = await page.evaluate(() => {
    const m = {};
    for (const p of window.SOURCES) (m[p.topic.title] = m[p.topic.title] || new Set()).add(p.topic.id);
    return Object.entries(m).map(([title, ids]) => [title, ids.size]);
  });
  check(byName.every(([, n]) => n === 1),
    `no two different topics answer to the same name (${byName.length} names, ` +
    `${byName.filter(([, n]) => n > 1).length} collisions)`);

  // ── A list nobody can fill is never offered ─────────────────────────────
  // "Top 10 Hitchcock Thrillers" is a perfectly good name for a list this
  // collection cannot fill — it holds eight. The gate is what keeps a criteria
  // name from becoming a promise the next screen breaks.
  const fillable = await page.evaluate(() => {
    const cases = [{ director: 'Alfred Hitchcock', genre: 'Thriller' },
                   { actor: 'Eddie Murphy', genre: 'Comedy' },
                   { genre: 'Crime', decade: 1990 }];
    return cases.map(c => { const t = window.makeTopic(c);
      return { title: t.title, supply: window.supply(t), offerable: window.offerable(t) }; });
  });
  for (const g of fillable) check(g.offerable === (g.supply >= 10),
    `"${g.title}" is ${g.offerable ? 'offerable' : 'refused'} on ${g.supply} candidates`);
  check(fillable.some(g => !g.offerable) && fillable.some(g => g.offerable),
    'the gate is live in both directions — it refuses some lists and passes others');

  // A decade arrived from `facts()` as an object key, so it was the STRING
  // "1990", and `inTopic` compares decades with !==. Every decade-scoped list
  // was silently empty and the gate refused all of them. Both halves are
  // asserted: the type, and the effect the wrong type had.
  const decades = await page.evaluate(() => {
    const t = window.makeTopic({ genre: 'Crime', decade: 1990 });
    const strT = window.makeTopic({ genre: 'Crime', decade: '1990' });
    const ten = window.CAT.filter(f => (f.dm || 'movie') === 'movie' && f.g.includes('Crime'))
      .sort((a, c) => c.v - a.v).slice(0, 10).map(f => f.id);
    // The topic matters as much as the ten: rabbitHole builds criteria in the
    // CURRENT domain, and by this point in the run the app is on books.
    window.S.topic = window.makeTopic({ domain: 'movie' });
    window.S.scene = 'done'; window.S.ranked = ten; window.S.tray = ten; window.S.badge = null;
    const offered = window.rabbitHole();
    return { supply: window.supply(t), strSupply: window.supply(strT),
      decType: typeof offered.map(o => o.decade).find(d => d != null),
      hasDecade: offered.some(o => o.decade != null), titles: offered.map(o => o.title) };
  });
  check(decades.supply >= 10, `a decade-scoped list finds its candidates (${decades.supply})`);
  check(decades.strSupply === 0, 'and a string decade finds none — the bug, kept as the falsification');
  check(decades.decType === 'number', `so a generated topic carries a real number (${decades.decType})`);
  check(decades.hasDecade, `and a decade list is actually offered (${decades.titles.join(' | ')})`);

  // "Robert De Niro" shortens to De Niro or not at all. It shortened to "Niro".
  const people = await page.evaluate(() => ({
    deNiro: window.makeTopic({ actor: 'Robert De Niro' }).title,
    // Two Scotts on the shelf — Ridley (16 films) and Tony (8) — so neither
    // may claim the surname alone. This used to be the two Miyazakis, until
    // the English-language rule left only Hayao (via Spirited Away, a pinned
    // Oscar winner) and the surname stopped being ambiguous. The rule the
    // test is about did not change; its fixture expired.
    scott: window.makeTopic({ director: 'Ridley Scott' }).title,
    hitchcock: window.makeTopic({ director: 'Alfred Hitchcock' }).title,
  }));
  check(!/\bNiro\b/.test(people.deNiro) || /De Niro/.test(people.deNiro),
    `a name particle stays with its name ("${people.deNiro}")`);
  check(people.scott === 'Ridley Scott Movies',
    `an ambiguous surname stays whole ("${people.scott}") — Ridley and Tony are both on the shelf`);
  check(people.hitchcock === 'Hitchcock Movies',
    `an unambiguous one shortens the way people say it ("${people.hitchcock}")`);

  // Every reason on the completion screen is a FRACTION of the user's own ten,
  // and never the name of the list it is offering. This is the whole of
  // Mischa's correction, stated once as a test.
  const reasons = await page.evaluate(() => window.rabbitHole().map(t => ({ title: t.title, why: t.why })));
  check(reasons.length >= 3, `the completion screen offers ${reasons.length} criteria lists`);
  check(reasons.every(r => !!r.title && !/^Top 10 /.test(r.title)), 'each named for its criteria');
  const counted = reasons.filter(r => /\b(\d+|All 10) of your 10\b/.test(r.why));
  check(counted.length >= reasons.length - 1,
    `and each gives the count off your own ten as the reason ("${counted[0].why}")`);
  check(reasons.every(r => !r.why.includes(r.title)),
    'the reason is never the name — a fraction names nothing');

  /* ── No user-entered text: every word on a card is derived ──────────────
     The rule is that nobody types anything onto a social surface (PRD Req 12
     amendment) — free text here is a moderation surface this product does
     not need. The old check enforced it by counting `p` elements, which was
     a proxy for the rule and not the rule: the claim line beneath each name
     is a `p`, and it is generated from the list, not written by anyone.

     So assert the rule itself. Every claim must match one of the shapes
     `claimFor` can produce, which is a stronger statement than "there is no
     paragraph" — a hand-written sentence would fail it.

     Widened 2026-11-18, and the proxy failed a second time: cards now carry a
     BYLINE, and the proxy counted it as free text because it is a `p`. It is
     not free text — its two halves are the label and role of a source in
     `SOURCES`, a closed set shipped with the app, no more user-entered than a
     button label. The rule has never been "no paragraphs", it is "nobody
     types anything onto this surface". So a byline is allowed only when both
     halves match a source we ship, character for character; anything else,
     including a byline with a word added to it, still counts as a stray.

     Amended 2026-12-02: a source has no `role` any more. A person's byline is
     the name alone and a ranking's is its rule and "by Top Ten", both from
     `SOURCES` and `bylineOf`, so the pair checked is name and signature. */
  const strays = await page.evaluate(() => {
    const shipped = new Set(window.SOURCES.map(s => `${s.label}\u0000${window.bylineOf(s)}`));
    return [...document.querySelectorAll('.lrow')].reduce((n, c) => n +
      [...c.querySelectorAll('p, .ln, .desc, .blurb, .lwho')].filter(el => {
        if (!el.classList.contains('lwho')) return true;
        const who = el.querySelector('b'), by = el.querySelector('.lby');
        return !who || el.children.length !== (by ? 2 : 1)
          || !shipped.has(`${who.textContent.trim()}\u0000${by ? by.textContent.trim() : ''}`);
      }).length, 0);
  });
  check(strays === 0, 'every line on a card is either the claim or the source it came from');

  /* HOW A TOP 10 SAYS WHO MADE IT (2026-12-02, Mischa: "People by name
     alone; rankings by rule in plain words, signed by Top Ten"). A person is
     their name and nothing after it; a ranking is one of three plain-words
     rules followed by "by Top Ten"; and the shape that says which is still
     the mark, checked below. */
  const bylines = await page.evaluate(() => [...document.querySelectorAll('.lrow')].map(r => {
    const src = window.SOURCES.find(x => x.id === r.dataset.other), w = r.querySelector('.lwho');
    return { kind: src.kind, said: w.textContent.replace(/\s+/g, ' ').trim(),
      name: w.querySelector('b').textContent.trim(), by: ((w.querySelector('.lby') || {}).textContent || '').trim() };
  }));
  const bylinePeople = bylines.filter(b => b.kind === 'person'), bylineRules = bylines.filter(b => b.kind !== 'person');
  check(bylinePeople.length >= 1 && bylinePeople.every(b => b.said === b.name && b.by === ''),
    `a person is shown by name alone (${[...new Set(bylinePeople.map(b => `"${b.said}"`))].join(', ')})`);
  check(bylineRules.length >= 3
        && bylineRules.every(b => /^(Most popular|Highest rated|Hidden gems)$/.test(b.name) && b.by === 'by Top Ten'),
    `a ranking is its rule in plain words, signed by Top Ten `
    + `(${[...new Set(bylineRules.map(b => `"${b.name} ${b.by}"`))].join(', ')})`);
  /* The shapes `claimFor` can produce. Widened 2026-11-18: a derived list
     states what the derivation found rather than speaking as a person, so
     each ranking rule has its own sentence. "You and ..." takes a multi-word
     subject now ("you and the crowd"), which the old \S+ could not match. */
  const SHAPES = [
    /^You and (?!the )\S+ agree on (\d+ of 10|nothing at all)\.$/, // a person, vs yours
    /^(None of your 10 are|All 10 of yours are|1 of your 10 is|\d of your 10 are) in it\.$/, // a ranking, vs yours
    /^.+ puts .+ above .+\.$/,                       // a person, departing
    /^.+\u2019s number one is .+\.$/,                 // a person, agreeing
    /^More people have rated .+ than .+\.$/,         // Most popular
    /^.+ is the one most people have rated\.$/,
    /^By score alone, .+ comes (above .+|first)\.$/, // Highest rated
    /^.+ scores (above .+|highest), on a fraction of the ratings\.$/, // Hidden gems
  ];
  const generated = type.filter(t => SHAPES.some(re => re.test(t.claim)));
  check(generated.length === type.length,
    `every claim is one the app generated, not one anybody typed `
    + `(${generated.length}/${type.length}${generated.length === type.length ? '' : ' — odd one: "' + type.find(t => !SHAPES.some(re => re.test(t.claim))).claim + '"'})`);
  const discoverText = await page.locator('body').innerText();
  check(!/Argues about endings|practical effects|Cries at Pixar|Watches everything twice|Quotes films at you|Reads the credits/i.test(discoverText),
    'and the hand-written character blurbs are gone from the app entirely');

  /* ── The row IS the action (2026-11-20) ──────────────────────────────────
     Each list used to carry a full-width "Read this Top 10" pill under its
     posters — a second control saying what tapping the card already did, at
     ~60px a card. The row is now one button, so these are the same checks as
     before about the same thing: one action, big enough, saying what it is. */
  const rows = await page.evaluate(() => [...document.querySelectorAll('.lrow')].map(r => {
    const b = r.getBoundingClientRect();
    return { tag: r.tagName, nested: r.querySelectorAll('button, a').length,
      label: r.getAttribute('aria-label') || '', h: b.height, w: b.width,
      topic: (r.querySelector('.lname') || r.closest('.cmp').querySelector('.yours .lname')).textContent.trim() };
  }));
  check(rows.every(r => r.tag === 'BUTTON' && r.nested === 0),
    'each list is exactly one action — the row itself, with nothing nested inside it');
  check(rows.every(r => r.h >= 44 && r.w >= 44),
    `every row meets the 44pt minimum (smallest ${Math.round(Math.min(...rows.map(r => r.h)))}pt tall)`);
  check(rows.every(r => r.label.includes(r.topic.replace(/^Top 10 /, ''))),
    `and says what it opens, topic included ("${rows[0].label.slice(0, 60)}…")`);
  check(await page.locator('.lrow .cta, .cmp .cta').count() === 0,
    'and no row carries a second "Read" button');

  /* A PERSON AND A RANKING ARE DIFFERENT SHAPES. Mischa, 2026-11-18: every
     seed list states what it is. It said so in words in the same slot as a
     person's name; this asserts it is legible before reading. */
  const marks = await page.evaluate(() => [...document.querySelectorAll('.lrow')].map(r => {
    const m = r.querySelector('.src-mark'), cs = getComputedStyle(m);
    const src = window.SOURCES.find(x => x.id === r.dataset.other);
    return { kind: src.kind, mark: m.classList.contains('person') ? 'person' : 'rule',
      round: parseFloat(cs.borderTopLeftRadius) >= m.getBoundingClientRect().width / 2 - 1,
      initial: m.textContent.trim(), svg: !!m.querySelector('svg'),
      line: r.querySelector('.lline').textContent.trim() };
  }));
  check(marks.every(m => m.mark === (m.kind === 'person' ? 'person' : 'rule')),
    `every list's mark matches what made it (${marks.filter(m => m.kind === 'person').length} people, `
    + `${marks.filter(m => m.kind !== 'person').length} rankings)`);
  check(marks.every(m => m.kind === 'person' ? (m.round && !m.svg && m.initial.length === 1)
                                             : (!m.round && m.svg && m.initial === '')),
    'a person is a round initial, a ranking a square bar mark — never the other\'s shape');
  /* No "a ranking never agrees" check HERE: at this point in the run you
     have no list on any ranking's topic, so the sentence it would guard
     cannot appear, and the check passed with the bug put back in. It lives in
     "What to make next" instead, where you have made Crime of the 90s and the
     sentence is live — and there it fails when the bug is restored. */

  // A row that only just fits at the default size is a row that breaks at the
  // accessibility sizes this app must pass (AGENTS.md quality gate).
  for (const root of [14, 24]) {
    const dt = await page.evaluate(px => {
      document.documentElement.style.fontSize = px + 'px';
      const out = [...document.querySelectorAll('.lrow')].map(row => {
        const c = row.getBoundingClientRect();
        const spill = [...row.querySelectorAll('.lname, .lhead, .lline, .lcount, .tengrid')]
          .some(e => { const b = e.getBoundingClientRect();
            return b.left < c.left - 1 || b.right > c.right + 1 || b.bottom > c.bottom + 1; });
        return { spill, h: c.height };
      });
      document.documentElement.style.fontSize = '';
      return out;
    }, root);
    check(dt.every(d => !d.spill && d.h >= 44),
      `every row holds together at ${root}px root text (nothing spills, row still ` +
      `${Math.round(Math.min(...dt.map(d => d.h)))}pt)`);
  }

  /* ── Nothing is locked (2026-11-18) ──────────────────────────────────────
     The reveal gate is retired. What used to be here asserted that every
     badge started locked, that a card said what opened it, and that finishing
     one list opened every badge on that topic at once, retroactively.

     All of it is gone, and the checks that replace it are the inverse: prove
     that a reader is shown everything, and that the thing which now turns
     browsing into creating - the remix offer - is present and names the topic
     it would start. */
  const nothingLocked = await page.evaluate(() => ({
    lockedBadges: document.querySelectorAll('.lockedbadge').length,
    gateCells: document.querySelectorAll('.badgecell').length,
    lockWords: (document.body.innerText.match(/\block(ed)?\b/gi) || []).length,
  }));
  check(nothingLocked.lockedBadges === 0 && nothingLocked.gateCells === 0,
    `nothing on discovery is locked (${nothingLocked.lockedBadges} locked badges, `
    + `${nothingLocked.gateCells} gate cells)`);
  check(nothingLocked.lockWords === 0,
    `and the word does not appear either (${nothingLocked.lockWords} times)`);
  await noBritishSpelling('other people\'s Top 10 lists');
  await noJargon('other people\'s Top 10 lists');
  await page.screenshot({ path: SHOTS + '/14-discover.png', fullPage: true });

  await page.locator('.lrow').first().click();
  await page.waitForTimeout(250);
  // The row names the LIST; the page it opens is somebody's Top 10 for it,
  // so its heading is "Mischa's Top 10 <list>" or, for a ranking, "Top 10 <list>".
  const openedHead = (await page.locator('h1').innerText()).trim();
  check(openedHead.endsWith('Top 10 ' + type[0].name),
    `the row opens that Top 10, and the page leads with the same list ("${openedHead}")`);
  check(await page.locator('.tenrow').count() === 10,
    'their whole ten is readable, every row of it');

  /* THE ENGINE. With no gate, the only thing converting a reader into a maker
     is this offer, so it has to be here and it has to name the topic - "Make
     your own" with no object is an invitation to nothing. */
  const offer = (await page.locator('.endbar .btn').first().innerText()).trim();
  const theirTopic = await page.evaluate(() => {
    const p = window.SOURCES.find(x => x.id === window.S.other);
    return p ? p.topic.title : '';
  });
  check(/^Make your own /.test(offer),
    `their list offers you the obvious next move ("${offer}")`);
  check(offer.includes(theirTopic),
    `and it names the topic it would start ("${theirTopic}")`);
  check(await page.locator('.endbar [data-topic]').count() === 1,
    'and carries the criteria, so the build screen opens scoped to it');

  /* WHO MADE IT, on the page a row opens and on a list's own page
     (2026-12-02). A person's Top 10 is headed with their name, so it carries
     no second line about them at all; a ranking's says which rule and that
     Top Ten signed it. Every source's page is visited, not just the first. */
  const ownPages = await page.evaluate(() => window.SOURCES.map(p => {
    S.other = p.id; S.scene = 'other'; render();
    return { kind: p.kind, label: p.label, head: document.querySelector('h1').textContent.trim(),
      prompts: [...document.querySelectorAll('#app .prompt')].map(e => e.textContent.trim()) };
  }));
  check(ownPages.filter(o => o.kind === 'person')
          .every(o => o.head.startsWith(`${o.label}’s Top 10 `) && o.prompts.length === 0)
        && ownPages.filter(o => o.kind !== 'person')
          .every(o => o.head.startsWith('Top 10 ') && o.prompts[0] === `${o.label} · by Top Ten`),
    `each Top 10's own page says who made it the same way (${[...new Set(ownPages.map(o =>
      o.kind === 'person' ? `"${o.head.split(' Top 10')[0]}"` : `"${o.prompts[0]}"`))].join(', ')})`);
  await noJargon('a ranking’s own page');
  const onListPage = await page.evaluate(() => {
    S.topicPage = { genre: 'Crime', decade: 1990 }; S.topicBack = 'discover'; S.scene = 'topic'; render();
    return [...document.querySelectorAll('.sug-topic[data-other]')].map(b => ({
      t: b.querySelector('.t').textContent.trim(), by: ((b.querySelector('.by') || {}).textContent || '').trim(),
      lines: b.children.length, kind: window.SOURCES.find(s => s.id === b.dataset.other).kind }));
  });
  check(onListPage.length === 2
        && onListPage.every(o => o.kind === 'person' ? (o.t === 'Mischa’s Top 10' && o.lines === 1)
                                                     : (o.t === 'Most popular' && o.by === 'by Top Ten' && o.lines === 2)),
    `and a list's page names them the same way (${onListPage.map(o => `"${o.t}${o.by ? ' ' + o.by : ''}"`).join(', ')})`);
  await noJargon('a list’s page, with other people’s Top 10s on it');
  await page.evaluate(() => { S.scene = 'discover'; save(); render(); });
  await page.waitForTimeout(200);

  // ── A draft saved by an earlier build must survive a rebuilt shelf ──────
  // The catalog is regenerated from TMDB, so ids can vanish between builds.
  // This exact state blanked the map and threw on 'reading t'.
  // The key is read from the app, not written down here. It was written down
  // here once, the app bumped it, and this whole regression quietly stopped
  // testing anything — a test that cannot fail is worse than no test.
  await page.evaluate(() => {
    localStorage.setItem(window.KEY, JSON.stringify({
      scene: 'build', topic: { id: 'movie', title: 'Top 10 Movies of All Time', prompt: 'p' },
      tray: [999999001, 999999002], q: '',
      graph: { nodes: { '999999001': { id: 999999001, parent: null, kids: [999999002], kind: 'followed' },
                        '999999002': { id: 999999002, parent: 999999001, kids: [], kind: 'picked' } },
               roots: [999999001], focus: 999999001 },
      filters: { services: [], genre: null, director: null, actor: null },
      region: 'GB', keep: [], ranked: [], rank: null, comparisons: 0, badge: null
    }));
  });
  const beforeStale = errors.length;
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  check((await page.locator('.dock-top .n').innerText()) === '0 of 10',
    'movies the collection no longer holds are dropped from the draft, not counted');
  check(await page.evaluate(() => Object.keys(window.S.graph.nodes).length) === 0,
    'and from the map graph');
  check(await page.locator('.rail .card').count() > 0, 'the screen still builds');
  check(errors.length === beforeStale, 'a stale draft raises no errors: ' + JSON.stringify(errors.slice(beforeStale)));

  // badge.js is a classic script loaded beside four different pages, so a
  // top-level `const` in it shares one global lexical scope with each of
  // them. `const MOTIFS` in both files is a SyntaxError that stops the page
  // parsing, and the symptom shows up four layers away — the app boots to a
  // blank screen and the first failure is "a new user lands on the intro".
  // Assert the surface instead of trusting it.
  console.log('\n\u2500\u2500 The badge renderer keeps itself to itself \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  // Read the BARE identifiers, not window.X: a top-level `const` in a
  // classic script creates a global *lexical* binding and never a property
  // of window, so `window.MOTIFS` is undefined even on the page that
  // declares it. Checking window.X would have passed whatever badge.js did.
  const leaked = await page.evaluate(() => ({
    missing: ['badgeSVG', 'lockedBadge', 'fieldTones', 'badgeHash']
      .filter(k => typeof window[k] !== 'function'),
    // MOTIFS belongs to index.html here, and it is the genre map, not the
    // renderer's glyph kit.
    ownsMotifs: typeof MOTIFS === 'object' && !!MOTIFS.Crime,
    kit: ['PLATES', 'ENAMELS', 'MATERIALS', 'SHAPE_KEYS', 'escBadge', 'nearestEnamel']
      .filter(k => eval('typeof ' + k) !== 'undefined'),
  }));
  check(leaked.missing.length === 0, 'the renderer exports what the pages call: ' + JSON.stringify(leaked.missing));
  check(leaked.ownsMotifs, "index.html's own MOTIFS survives loading the renderer");
  check(leaked.kit.length === 0, 'and the renderer leaks none of its kit: ' + JSON.stringify(leaked.kit));

  /* The thing you came to a title page to do is reachable without scrolling.

     Giving the cast and genre links real 44px targets put each one on its
     own line in the 203px column beside the poster, the facts block grew to
     428px, and "+ Add to my Top 10" landed at y=528 with the dock at 541 -
     the primary action on the page, behind the dock. An accessibility fix
     that buries the button is not a fix. The metadata moved below the
     button and full-width, where it is also what it always was: navigation,
     not facts to read. */
  /* ── The first screen fits on every phone ───────────────────────────────
     "A splash whose button is below the fold has failed at the only job it
     has" - the comment already in index.html, written when a breakpoint set
     at 741px tipped a Pro Max (which gives 745) over its own viewport. That
     was fixed by measuring six viewports by hand, once. A measurement taken
     by hand protects nothing, so it is a test now.

     These are BROWSER heights, not device heights: a phone's spec sheet
     counts the ~190px Safari spends on its own chrome. */
  console.log('\n\u2500\u2500 The splash fits on every phone \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  const PHONES = [
    ['iPhone SE', 375, 553],
    /* The three that actually broke, kept as regression cases even though the
       layout that broke on them is gone: a 20px band where the old splash
       showed a strip it had no room for, and a narrow Android width where the
       hero grid's own height did the overflowing. A viewport that has caught
       something once is worth keeping forever — it costs a second. */
    ['narrow, 360 wide', 360, 610],
    ['narrow and a little taller', 360, 630],
    ['iPhone 13 mini', 375, 629],
    ['iPhone 15 Pro', 393, 659],
    ['iPhone 15 Pro Max', 430, 745],
    ['short and wide', 430, 610],
    ['iPad mini', 744, 954],
  ];
  for (const [label, w, h] of PHONES) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => {
      localStorage.clear();
      S.scene = 'intro'; S.seen = false; S.introSeen = 0; save(); render();
    });
    await page.waitForTimeout(260);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(80);
    const FIT = () => page.evaluate(() => {
      const q = sel => document.querySelector(sel);
      const box = el => { const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width) }; };
      const cta = q('.intro [data-act="begin"]'), promise = q('.intro .promise'), h1 = q('.intro h1');
      if (!cta || !promise || !h1) return null;
      return {
        cta: box(cta), promise: box(promise), h1: box(h1),
        vh: window.innerHeight, vw: window.innerWidth,
        spill: Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth),
        // How far the page could scroll, which is the honest "does it fit".
        // A pixel or two is sub-pixel rounding on a 100svh box, not a
        // layout that overflows.
        over: Math.round(document.documentElement.scrollHeight - document.documentElement.clientHeight),
      };
    });
    const fits = f => f && f.over <= 2 && f.spill <= 1
      && f.cta.bottom <= f.vh && f.promise.bottom <= f.vh
      && f.h1.top >= 0 && f.cta.top >= 0;
    const say = (f, how) => `${label} (${w}x${h})${how}: the headline, the button and the `
      + `promise are all on screen without scrolling`
      + (f ? ` \u2014 headline ${f.h1.top}..${f.h1.bottom}, button ${f.cta.top}..${f.cta.bottom}, `
           + `promise ends ${f.promise.bottom}, of ${f.vh}; scrollable ${f.over}px; spill ${f.spill}`
          : ' \u2014 splash did not render');
    const fit = await FIT();
    check(fits(fit), say(fit, ''));
    /* And again with the tagline on TWO lines, which is what a wider face
       gives it — CI's DejaVu Sans does, this machine's default does not. The
       vertical budget has to survive the worse of the two wherever the suite
       happens to run, or the splash is only measured in the font that was
       installed on the day. Forced by width rather than by font, so it is the
       same test everywhere. */
    const wide = await page.evaluate(() => {
      const el = document.querySelector('.intro .pitch');
      el.style.whiteSpace = 'nowrap';
      const r = document.createRange(); r.selectNodeContents(el);
      const width = Math.round(r.getBoundingClientRect().width);
      el.style.whiteSpace = '';
      el.style.maxWidth = (width - 24) + 'px';
      return width - 24;
    });
    await page.waitForTimeout(60);
    const fit2 = await FIT();
    const lines2 = await page.evaluate(() => {
      const el = document.querySelector('.intro .pitch');
      return Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
    });
    await page.evaluate(() => { document.querySelector('.intro .pitch').style.maxWidth = ''; });
    check(lines2 === 2 && fits(fit2), say(fit2, `, tagline on two lines (${wide}px)`));
  }
  await page.setViewportSize(PHONE);
  await page.waitForTimeout(150);

  console.log('\n\u2500\u2500 The title page leads with its action \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  await page.setViewportSize(PHONE);
  await page.evaluate(() => { S.title = 680; S.back = 'build'; S.scene = 'title'; save(); render(); });
  await page.waitForTimeout(350);
  const cta = await page.evaluate(() => {
    const btn = document.querySelector('.title-cta .btn'), dock = document.querySelector('.dock');
    if (!btn || !dock) return null;
    const b = btn.getBoundingClientRect(), d = dock.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), dockTop: Math.round(d.top),
             label: btn.innerText.trim(), scrolled: Math.round(window.scrollY) };
  });
  check(cta && cta.scrolled === 0 && cta.bottom <= cta.dockTop,
    `"${cta && cta.label}" is reachable without scrolling `
    + `(ends at ${cta && cta.bottom}px, dock starts at ${cta && cta.dockTop}px)`);

  console.log('\n\u2500\u2500 Touch targets, hit-tested at 44x44 \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  // Same reasoning as the contrast canary below: "nothing is too small" is
  // green when the sweep works and the screen is clean, and equally green
  // when it is quietly not running.
  await page.evaluate(() => {
    // Clear anything left open by an earlier block: the sweep skips controls
    // behind an overlay, and a stray sheet would make the canary itself get
    // skipped rather than caught.
    document.querySelectorAll('.sheet, .scrim, .vault, .coach, .coachscrim').forEach(n => n.remove());
    const b = document.createElement('button');
    b.id = 'tap-canary';
    b.textContent = 'x';
    b.style.cssText = 'position:fixed;top:120px;left:120px;width:20px;height:20px;z-index:99999';
    document.body.appendChild(b);
  });
  await page.waitForTimeout(100);
  const tapCanary = await page.evaluate(TAP_SWEEP);
  check(tapCanary.bad.some(o => o.label === 'x' || /tap-canary/.test(o.sel)),
    `the 44x44 sweep catches a planted 20x20 button before it is trusted `
    + `(${tapCanary.bad.length} reported)`);
  await page.evaluate(() => { const b = document.getElementById('tap-canary'); if (b) b.remove(); });
  await page.waitForTimeout(80);
  /* Make a Top 10's steps (2026-12-02), in every sweep below. A screen that
     is not in these lists has had neither a 44pt pass nor a Dynamic Type,
     contrast or VoiceOver one - and the picker was not in them from the day
     it was built until the day it was rebuilt as a search. */
  const PICK_SCREENS = [
    ['Make a Top 10, nothing typed', () => {
      if (!(S.done || []).length) { const t = makeTopic({});
        S.done = [{ topicId: t.id, title: t.title, domain: 'movie', ranked: CAT.slice(0, 10).map(f => f.id) }]; }
      if ((S.topic && S.topic.domain) !== 'movie') S.topic = makeTopic({});
      S.pick = { q: '', searched: null, film: null, y: 0 }; S.scene = 'pick'; save(); render();
    }],
    ['Make a Top 10, suggestions', () => {
      if (!(S.done || []).length) { const t = makeTopic({});
        S.done = [{ topicId: t.id, title: t.title, domain: 'movie', ranked: CAT.slice(0, 10).map(f => f.id) }]; }
      if ((S.topic && S.topic.domain) !== 'movie') S.topic = makeTopic({});
      S.pick = { q: 'crime d', searched: null, film: null, y: 0 }; S.scene = 'pick'; save(); render();
    }],
    ['Make a Top 10, results', () => {
      if (!(S.done || []).length) { const t = makeTopic({});
        S.done = [{ topicId: t.id, title: t.title, domain: 'movie', ranked: CAT.slice(0, 10).map(f => f.id) }]; }
      if ((S.topic && S.topic.domain) !== 'movie') S.topic = makeTopic({});
      const q = 'disney animated movies of the 2000s';
      S.pick = { q, searched: q, film: null, y: 0 }; S.scene = 'pick'; save(); render();
    }],
    ['Make a Top 10, a film', () => {
      if (!(S.done || []).length) { const t = makeTopic({});
        S.done = [{ topicId: t.id, title: t.title, domain: 'movie', ranked: CAT.slice(0, 10).map(f => f.id) }]; }
      if ((S.topic && S.topic.domain) !== 'movie') S.topic = makeTopic({});
      const g = CAT.find(f => f.t === 'The Godfather');
      S.pick = { q: 'godfather', searched: 'godfather', film: g.id, y: 0 }; S.scene = 'pick'; save(); render();
    }],
  ];
  const TAP_SCREENS = [
    ['the splash', () => { localStorage.clear(); S.scene = 'intro'; S.seen = false; S.introSeen = 0; save(); render(); }],
    ['the browse screen', () => { S.scene = 'build'; S.seen = true; S.tipDone = true; S.tray = []; save(); render(); }],
    ['a title page', () => { S.title = 680; S.back = 'build'; S.scene = 'title'; save(); render(); }],
    ['discovery', () => { S.done = []; S.scene = 'discover'; save(); render(); }],
    /* The two screens built overnight, added to the sweeps rather than
       trusted: AGENTS.md's gates say "VoiceOver pass on every new screen"
       and a Dynamic Type pass from XS to accessibility sizes, and a screen
       that is not in the list is a screen that has had neither. */
    ['your Top 10s and badges', () => {
      const made = crit => { const t = makeTopic(crit);
        const ten = CAT.filter(f => inTopic(f, t)).sort((a, b) => (b.vc || 0) - (a.vc || 0))
          .slice(0, 10).map(f => f.id);
        return { topicId: t.id, title: t.title, domain: t.domain, ranked: ten }; };
      S.done = [made({ genre: 'Crime', decade: 1990 }), made({ domain: 'tv', genre: 'Drama' })];
      S.tray = []; S.scene = 'you'; S.youBack = 'done'; save(); render();
    }],
    ['one of your own', () => {
      S.mine = (S.done || [])[0] && S.done[0].topicId; S.scene = 'mine'; save(); render();
    }],
    /* Somebody else's Top 10 had never been in these sweeps. It got the
       top-left Back on 2026-12-02 with the build screen, your own Top 10
       and a film's page, which are all here already. */
    ['somebody else’s Top 10', () => {
      S.other = SOURCES[0].id; S.scene = 'other'; save(); render();
    }],
    ['a topic page', () => {
      S.topicPage = { genre: 'Crime', decade: 1990 }; S.topicBack = 'discover';
      S.scene = 'topic'; save(); render();
    }],
    ['Browse, your Top 10s compared', BROWSE_COMPARED],
    ...PICK_SCREENS,
  ];
  for (const [where, fn] of TAP_SCREENS) {
    await page.evaluate(fn);
    await page.waitForTimeout(350);
    await page.evaluate(() => { const c = document.querySelector('.coachscrim'); if (c) c.click(); });
    await page.waitForTimeout(150);
    await sweepTaps(page, where, check);
  }
  // The ten sheet carries the reorder arrows, which are the accessible
  // ranking path and were the worst offenders at 44x32.
  await page.evaluate(ids => { S.scene = 'build'; S.tray = ids.slice(); save(); render(); },
    [680, 155, 13, 550, 27205, 278, 238, 424, 129, 603]);
  await page.waitForTimeout(300);
  const sheetOpener = page.locator('[data-act="openten"]');
  if (await sheetOpener.count()) { await sheetOpener.first().click(); await page.waitForTimeout(400); }
  await sweepTaps(page, 'the Ten sheet', check);

  console.log('\n\u2500\u2500 Dynamic Type, XS to accessibility sizes \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  // And the same for this one.
  await page.evaluate(() => {
    document.querySelectorAll('.sheet, .scrim, .vault, .coach, .coachscrim').forEach(n => n.remove());
    const d = document.createElement('div');
    d.id = 'dt-canary';
    d.style.cssText = 'position:fixed;top:160px;left:0;width:60px;height:20px;overflow:hidden;white-space:nowrap;z-index:99999;background:#fff';
    d.textContent = 'a line far too long for the box it is in';
    document.body.appendChild(d);
  });
  await page.waitForTimeout(100);
  const dtCanary = await page.evaluate(DT_CHECK);
  check(dtCanary.clipped.some(o => /dt-canary/.test(o.sel) || /far too long/.test(o.text)),
    `the Dynamic Type sweep catches planted clipped text before it is trusted `
    + `(${dtCanary.clipped.length} clipped, ${dtCanary.offscreen.length} off-screen reported)`);
  await page.evaluate(() => { const d = document.getElementById('dt-canary'); if (d) d.remove(); });
  await page.waitForTimeout(80);
  // The block above leaves the Ten sheet open, and a sheet outlives a
  // re-render of the screen behind it — the first run of this sweep reported
  // the finished list's rows as faults on the splash.
  await page.evaluate(() => { document.querySelectorAll('.sheet, .scrim, .vault').forEach(n => n.remove()); });
  await page.waitForTimeout(150);
  const DT_SIZES = [12, 16, 20, 24, 28, 32];
  const DT_SCREENS = [
    ['the splash', () => { localStorage.clear(); S.scene = 'intro'; S.seen = false; S.introSeen = 0; save(); render(); }],
    ['the browse screen', () => { S.scene = 'build'; S.seen = true; S.tipDone = true; S.tray = []; save(); render(); }],
    ['a title page', () => { S.title = 680; S.back = 'build'; S.scene = 'title'; save(); render(); }],
    ['discovery', () => { S.done = []; S.scene = 'discover'; save(); render(); }],
    ['a finished Ten', () => { S.ranked = [680, 155, 13, 550, 27205, 278, 238, 424, 129, 603];
                               S.scene = 'done'; save(); render(); }],
    /* The two screens built overnight, added to the sweeps rather than
       trusted: AGENTS.md's gates say "VoiceOver pass on every new screen"
       and a Dynamic Type pass from XS to accessibility sizes, and a screen
       that is not in the list is a screen that has had neither. */
    ['your Top 10s and badges', () => {
      const made = crit => { const t = makeTopic(crit);
        const ten = CAT.filter(f => inTopic(f, t)).sort((a, b) => (b.vc || 0) - (a.vc || 0))
          .slice(0, 10).map(f => f.id);
        return { topicId: t.id, title: t.title, domain: t.domain, ranked: ten }; };
      S.done = [made({ genre: 'Crime', decade: 1990 }), made({ domain: 'tv', genre: 'Drama' })];
      S.tray = []; S.scene = 'you'; S.youBack = 'done'; save(); render();
    }],
    ['one of your own', () => {
      S.mine = (S.done || [])[0] && S.done[0].topicId; S.scene = 'mine'; save(); render();
    }],
    /* Somebody else's Top 10 had never been in these sweeps. It got the
       top-left Back on 2026-12-02 with the build screen, your own Top 10
       and a film's page, which are all here already. */
    ['somebody else’s Top 10', () => {
      S.other = SOURCES[0].id; S.scene = 'other'; save(); render();
    }],
    ['a topic page', () => {
      S.topicPage = { genre: 'Crime', decade: 1990 }; S.topicBack = 'discover';
      S.scene = 'topic'; save(); render();
    }],
    /* Browse in the state Mischa reviews it in, with comparisons on screen.
       "discovery" above has no finished lists, so until 2026-12-02 the
       comparison rows - their one line, their ten, the key - had never been
       through the Dynamic Type, contrast or VoiceOver sweeps at all. */
    ['Browse, your Top 10s compared', BROWSE_COMPARED],
    ...PICK_SCREENS,
  ];
  /* In more than one font.

     The first run of this sweep went green here and red on CI, because the
     runner has none of this machine's fonts and falls back to something
     wider: the splash's call to action fitted at 28px here and overflowed
     by 7px there. I had already written that lesson down for a different
     check this morning and then not applied it to this one. Any assertion
     about WIDTH is a statement about the font that rendered it.

     DejaVu Serif is on the runner and is the widest of these, so it is the
     one that reproduces CI locally. */
  /* The fallback fonts are swept only at the LARGE sizes.

     Every width failure found this way appeared at a 28px or 32px root,
     because that is where a label outgrows its control; at ordinary sizes
     the three fonts agree. Sweeping all three at all six sizes is 90 renders
     per screen-set for two extra findings, and this suite has a CI timeout
     to live within. */
  const DT_FONTS = ['', '"DejaVu Serif", serif', '"Liberation Sans", sans-serif'];
  const WIDE_ONLY = DT_SIZES.filter(px => px >= 28);
  for (const [where, fn] of DT_SCREENS) {
    const bad = [];
    for (const font of DT_FONTS) {
      for (const px of (font ? WIDE_ONLY : DT_SIZES)) {
        await page.evaluate(f => { document.body.style.fontFamily = f; }, font);
        await page.evaluate(v => { document.documentElement.style.fontSize = v + 'px'; }, px);
      await page.evaluate(fn);
      await page.waitForTimeout(220);
      await page.evaluate(() => {
        const c = document.querySelector('.coachscrim'); if (c) c.click();
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(100);
      const r = await page.evaluate(DT_CHECK);
      const f = font ? ` in ${font.split(',')[0]}` : '';
      if (r.pageSpill > 1) bad.push(`${px}px${f}: page spills ${r.pageSpill}px sideways`);
      for (const c of r.clipped) bad.push(`${px}px${f}: ${c.sel} clipped by ${c.over}px ("${c.text}")`);
      for (const o of r.offscreen) bad.push(`${px}px${f}: ${o.sel} off-screen ("${o.text}")`);
    }
    }
    await page.evaluate(() => { document.body.style.fontFamily = ''; });
    check(bad.length === 0,
      `${where} holds from ${DT_SIZES[0]}px to ${DT_SIZES[DT_SIZES.length - 1]}px root text`
      + (bad.length ? ` — ${bad.length} problems: ${bad.slice(0, 3).join('; ')}` : ''));
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.waitForTimeout(150);

  /* A canary, because this is an ABSENCE assertion.

     "No element fails AA" is green when the function works and the page is
     clean, and equally green when the function is silently not running - a
     screen that did not render, a selector that stopped matching, a
     measurement taken against the wrong state. I have shipped one vacuous
     check today already (a budget assertion measured at 852px, which passed
     no matter what the header did), so this one proves itself first: plant
     an element that MUST fail, confirm it is caught, remove it, then run for
     real. If the canary is not caught, the suite says so instead of
     reporting a clean sweep it did not perform. */
  console.log('\n\u2500\u2500 Contrast at WCAG AA, light and dark \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => {
    const c = document.createElement('p');
    c.id = 'contrast-canary';
    c.textContent = 'canary';
    // #BFBFBF on white is 2.1:1 — well under the 4.5 a 16px body needs.
    c.style.cssText = 'color:#BFBFBF;background:#FFFFFF;font-size:16px;padding:4px;position:fixed;top:4px;left:4px;z-index:99999';
    document.body.appendChild(c);
  });
  await page.waitForTimeout(100);
  const caught = await page.evaluate(CONTRAST);
  const sawCanary = caught.bad.some(o => o.text === 'canary');
  check(sawCanary,
    `the contrast check catches a planted 2.1:1 element before it is trusted `
    + `(examined ${caught.seen}, reported ${JSON.stringify(caught.bad.map(o => o.sel + ' ' + o.ratio))})`);
  await page.evaluate(() => { const c = document.getElementById('contrast-canary'); if (c) c.remove(); });

  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(120);
    const bad = [];
    for (const [where, fn] of DT_SCREENS) {
      await page.evaluate(fn);
      await page.waitForTimeout(250);
      await page.evaluate(() => {
        const c = document.querySelector('.coachscrim'); if (c) c.click();
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(120);
      const res = await page.evaluate(CONTRAST);
      if (res.seen < 6) bad.push(`${where}: only ${res.seen} text elements on screen — did it render?`);
      for (const o of res.bad) {
        bad.push(`${where}: ${o.sel} ${o.ratio}:1 needs ${o.need} ("${o.text}")`);
      }
    }
    check(bad.length === 0,
      `every text colour clears AA in ${scheme}`
      + (bad.length ? ` \u2014 ${bad.length} do not: ${bad.slice(0, 3).join('; ')}` : ''));
  }
  await page.emulateMedia({ colorScheme: null });

  /* ── Reduce Motion lands on the identical end state ─────────────────────
     design.md calls this non-optional and "tested per milestone". The reveal
     ceremony was rewritten today - the inscription moved onto the badge's
     ribbon and types letter by letter - so the claim needs re-checking
     against the thing that changed. */
  console.log('\n\u2500\u2500 Reduce Motion lands on the same end state \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  const END = `(() => {
    const v = document.querySelector('.vault');
    if (!v) return { none: true };
    const t = v.querySelector('#l-ribbon text');
    const cls = (sel, c) => { const e = v.querySelector(sel); return !!e && e.classList.contains(c); };
    return {
      layers: [...v.querySelectorAll('.layer')].map(l => l.id + ':' + (l.classList.contains('on') ? 1 : 0)).join(','),
      letters: [...v.querySelectorAll('#l-ribbon .ich')].filter(e => e.classList.contains('on')).length
        + '/' + v.querySelectorAll('#l-ribbon .ich').length,
      inscription: t ? t.textContent.trim() : '',
      name: (v.querySelector('.revealed-name') || {}).textContent || '',
      nameOn: cls('.revealed-name', 'on'), afterOn: cls('.after', 'on'),
    };
  })()`;
  const endStates = {};
  for (const mode of ['no-preference', 'reduce']) {
    await page.emulateMedia({ reducedMotion: mode });
    await page.evaluate(ids => {
      document.querySelectorAll('.vault, .sheet, .scrim').forEach(n => n.remove());
      S.topic = makeTopic({}); S.tray = ids.slice(); S.ranked = ids.slice();
      S.rank = null; S.scene = 'reveal'; save(); render();
    }, [680, 155, 13, 550, 27205, 278, 238, 424, 129, 603]);
    await page.waitForFunction(() => {
      const a = document.querySelector('.vault .after');
      return a && a.classList.contains('on');
    }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(250);
    endStates[mode] = await page.evaluate(END);
  }
  await page.emulateMedia({ reducedMotion: null });
  const differing = Object.keys(endStates['no-preference'])
    .filter(k => JSON.stringify(endStates['no-preference'][k]) !== JSON.stringify(endStates.reduce[k]));
  check(!endStates['no-preference'].none && differing.length === 0,
    `the reveal's end state is identical with Reduce Motion `
    + `(badge ${endStates['no-preference'].layers}, letters ${endStates['no-preference'].letters})`
    + (differing.length ? ` \u2014 differs on: ${differing.join(', ')}` : ''));
  await page.evaluate(() => { document.querySelectorAll('.vault').forEach(n => n.remove()); });

  console.log('\n\u2500\u2500 VoiceOver: names and spoken ranks \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  await page.evaluate(() => {
    document.querySelectorAll('.sheet, .scrim, .vault, .coach, .coachscrim').forEach(n => n.remove());
    const b = document.createElement('button');
    b.id = 'vo-canary';
    b.style.cssText = 'position:fixed;top:200px;left:4px;width:50px;height:50px;z-index:99999';
    document.body.appendChild(b);                       // no label, no text
    const holder = document.createElement('div');
    holder.id = 'vo-canary2';
    const n = document.createElement('span');
    n.className = 'num'; n.textContent = '7';
    n.style.cssText = 'position:fixed;top:260px;left:4px;z-index:99999';
    holder.appendChild(n);                              // no li, no aria
    document.body.appendChild(holder);
  });
  await page.waitForTimeout(120);
  const voCanary = await page.evaluate(VO_SWEEP);
  check(voCanary.unnamed.some(u => /vo-canary/.test(u.html)) && voCanary.bareNumerals.some(x => x.txt === '7'),
    `the VoiceOver sweep catches an unlabelled button and a bare numeral before it is trusted `
    + `(${voCanary.unnamed.length} unnamed, ${voCanary.bareNumerals.length} bare)`);
  await page.evaluate(() => {
    ['vo-canary', 'vo-canary2'].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); });
  });

  for (const [where, fn] of DT_SCREENS) {
    await page.evaluate(fn);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      document.querySelectorAll('.coach, .coachscrim').forEach(n => n.remove());
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(100);
    const r = await page.evaluate(VO_SWEEP);
    const faults = [
      ...r.unnamed.map(u => `unnamed ${u.sel} ${u.w}x${u.h}`),
      ...r.bareNumerals.map(x => `bare numeral "${x.txt}" in ${x.parent}`),
      ...r.imgsNoAlt.map(i => `img with no alt attribute`),
    ];
    check(faults.length === 0,
      `${where}: every control named and every rank spoken`
      + (faults.length ? ` \u2014 ${faults.length}: ${faults.slice(0, 3).join('; ')}` : ''));
  }



  /* ── A topic, before you commit to it (PRD Req 9) ──────────────────────
     Every route into a topic used to go straight to the build screen, so the
     only way to find out what "Top 10 Westerns" is was to start making one
     and read the shelf. A browse gesture was being answered with a
     commitment.

     It is also where Req 10's other half lives. In-app you could compare
     yourself with a PERSON; `shared_with_consensus` - how far you sit from
     the crowd - had nowhere to appear, which made the splash's whole
     argument unfinishable. */
  console.log('\n── A topic page, and the crowd to argue with ────');
  await page.evaluate(() => {
    localStorage.clear();
    document.querySelectorAll('.sheet, .scrim, .coach, .coachscrim, .vault').forEach(x => x.remove());
    S.seen = true; S.tipDone = true; S.done = []; S.scene = 'discover'; save(); render();
  });
  await page.waitForTimeout(300);
  /* Entered through the directory from 2026-11-20 — the "rising" chip row
     it used to be entered through is retired with the Browse rework — and
     through a topic row since 2026-12-02, when the directory came off Browse
     (Mischa: "Take it off Browse for now"). Today is the first one on the
     page. The topic page itself, and everything asserted about it here, is
     unchanged. */
  check(await page.locator('.trow').count() > 0, 'Browse still has a list to open');
  const chipName = (await page.locator('.trow .tname').first().innerText()).trim();
  await page.locator('.trow').first().click();
  await page.waitForTimeout(300);
  const tp = await page.evaluate(() => ({
    scene: window.S.scene,
    heading: (document.querySelector('.topbar h1') || {}).textContent.trim(),
    supply: (document.querySelector('.prompt') || {}).textContent.replace(/\s+/g, ' ').trim(),
    crowd: document.querySelectorAll('.tenrow').length,
    ranks: [...document.querySelectorAll('.tenrow .num')].map(n => n.textContent.trim()).join(','),
    crowdHead: [...document.querySelectorAll('.section-h')].map(h => h.textContent.trim()),
    cta: (document.querySelector('.endbar .btn') || {}).textContent.trim(),
    dock: document.querySelectorAll('.dock').length,
  }));
  check(tp.scene === 'topic' && tp.dock === 0,
    `a topic tile opens the topic rather than starting it (${tp.scene})`);
  // A list's page carries the list's own name, in plain words (2026-11-22).
  check(tp.heading === chipName && !/^Top 10 /.test(tp.heading),
    `named as the list it is ("${tp.heading}" from the tile "${chipName}")`);
  check(/\d+ .+ in the collection\./.test(tp.supply),
    `and it says how much there is to choose from ("${tp.supply.slice(0, 60)}…")`);
  check(tp.crowd === 10 && tp.ranks === '1,2,3,4,5,6,7,8,9,10',
    `the crowd's ten, ranked (${tp.crowd} rows)`);
  check(tp.crowdHead.includes('What everyone picked'),
    `presented as its own artifact, not as a preview (${tp.crowdHead.join(' · ')})`);
  check(tp.cta === 'Make your Top 10', `and the ever-present action says what it does ("${tp.cta}")`);

  // Back goes where you came from, and the action still commits. It says
  // where, top left, the way the search steps do (2026-12-02).
  const tback = await page.evaluate(() => { const b = document.querySelector('[data-act="topicback"]');
    const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), label: b.getAttribute('aria-label'),
      left: r.left, top: r.top, h: r.height, chevron: !!b.querySelector('svg') }; });
  check(tback.text === 'Browse' && tback.label === 'Back to Browse' && tback.chevron,
    `a list's page names where Back goes ("${tback.text}", read as "${tback.label}")`);
  check(tback.left < 40 && tback.top < 80 && tback.h >= 44,
    `at the top left, like the search steps' Back (${Math.round(tback.left)},${Math.round(tback.top)}, ${Math.round(tback.h)}pt tall)`);
  await page.locator('[data-act="topicback"]').click();
  await page.waitForTimeout(250);
  check(await page.locator('.lrow').count() > 0, 'Back returns to where the topic was opened from');
  await page.locator('.trow').first().click();
  await page.waitForTimeout(250);
  await page.locator('.endbar .btn').click();
  await page.waitForTimeout(350);
  const started = await page.evaluate(() => ({ scene: window.S.scene, title: window.S.topic.title }));
  check(started.scene === 'build' && started.title.includes(chipName),
    `"Make yours" starts that exact topic ("${started.title}")`);

  /* With a take of your own on the topic, the page stops being an invitation
     and becomes a comparison - which is the payoff the object model has
     carried since the first draft and the app has never shown. */
  await page.evaluate(() => {
    localStorage.clear();
    S.seen = true; S.tipDone = true;
    const t = window.makeTopic({ genre: 'Crime', decade: 1990 });
    /* A take built to overlap by EXACTLY FIVE: the crowd's top five, then
       five things the crowd does not have. The first version used the ten
       least-rated films that fit, which overlapped by zero - so the check
       compared 0 with 0 and would have passed against a screen that printed
       the number nought no matter what. A constructed overlap is the only
       version of this that can fail. */
    const crowd = window.consensusTen(t).ranked.map(f => f.id);
    const outside = CAT.filter(f => window.inTopic(f, t) && !crowd.includes(f.id)).map(f => f.id);
    const ten = [...crowd.slice(0, 5), ...outside.slice(0, 5)];
    S.done = [{ topicId: t.id, title: t.title, domain: t.domain, ranked: ten }];
    S.topicPage = { genre: 'Crime', decade: 1990 }; S.topicBack = 'discover';
    S.scene = 'topic'; save(); render();
  });
  await page.waitForTimeout(350);
  const cmp = await page.evaluate(() => {
    const line = [...document.querySelectorAll('.prompt')].map(p => p.textContent.replace(/\s+/g, ' ').trim())
      .find(t => /You share/.test(t)) || '';
    const m = line.match(/You share (\d+) of 10/);
    const rows = [...document.querySelectorAll('.tenrow')];
    return { line, said: m ? +m[1] : -1,
      marked: rows.filter(r => r.classList.contains('shared')).length,
      yours: rows.filter(r => /your #\d+/.test(r.textContent)).length,
      cta: (document.querySelector('.endbar .btn') || {}).textContent.trim(),
      ctaName: (document.querySelector('.endbar .btn') || {}).getAttribute('aria-label') || '',
      real: (() => { const t = window.makeTopic({ genre: 'Crime', decade: 1990 });
        const crowd = new Set(window.consensusTen(t).ranked.map(f => f.id));
        return (window.S.done[0].ranked || []).filter(id => crowd.has(id)).length; })() };
  });
  check(cmp.said === 5 && cmp.said === cmp.real,
    `it says how far you sit from the crowd, and the number is the real one `
    + `(says ${cmp.said}, actual ${cmp.real}, built to be 5)`);
  check(cmp.marked === cmp.said && cmp.yours === cmp.said,
    `every shared pick is marked in the list and carries your own rank `
    + `(${cmp.marked} marked, ${cmp.yours} numbered, ${cmp.said} claimed)`);
  /* "Open yours", parallel with "Make yours", and the full list name in the
     accessible name rather than on the button: the button is read in the
     context of a page titled with the topic, and the long version wrapped to
     two lines at large text sizes for no gain. */
  check(cmp.cta === 'Open your Top 10' && /^Open your Top 10 /.test(cmp.ctaName),
    `and the action becomes the way back to what you made `
    + `("${cmp.cta}", announced as "${cmp.ctaName}")`);

  /* Zero overlap is the most interesting outcome on the page, so it gets the
     better sentence rather than an empty state (Req 10). */
  await page.evaluate(() => {
    const t = window.makeTopic({ genre: 'Crime', decade: 1990 });
    const crowd = new Set(window.consensusTen(t).ranked.map(f => f.id));
    const ten = CAT.filter(f => window.inTopic(f, t) && !crowd.has(f.id)).slice(0, 10).map(f => f.id);
    S.done = [{ topicId: t.id, title: t.title, domain: t.domain, ranked: ten }];
    save(); render();
  });
  await page.waitForTimeout(300);
  const noOverlap = await page.evaluate(() => [...document.querySelectorAll('.prompt')]
    .map(p => p.textContent.replace(/\s+/g, ' ').trim()).find(t => /You share/.test(t)) || '');
  check(/You share 0 of 10/.test(noOverlap) && /Incredible/.test(noOverlap),
    `nought out of ten is a designed line, not an empty state ("${noOverlap.slice(-70)}")`);

  /* ── You: the achievement set, and your lists ──────────────────────────
     Replaces the Badge Case. Badges stopped being per-list on 2026-11-18
     (specs/badges.md): there is one fixed set of ten, about what you have
     done across the app, and a LOCKED one is fully visible with its
     condition stated - the exact inverse of what the old gate asserted.

     Three things this has to hold, because each was a real failure mode:
       * all ten are always on screen, earned or not, or the set cannot ask
         you for anything;
       * an unearned one says what it wants, in words, not just dimmed;
       * the glyph is actually PAINTED. Several in the kit are drawn as
         strokes, and the first version of the mark set `fill` only, so the
         sun, the compass and the planet rendered as dots. */
  console.log('\n── You: achievements and your lists ──────────────');

  await page.evaluate(() => {
    localStorage.clear(); S.seen = true; S.tipDone = true;
    const make = crit => {
      const t = window.makeTopic(crit);
      const ten = CAT.filter(f => window.inTopic(f, t))
        .sort((a, b) => (b.vc || 0) - (a.vc || 0)).slice(0, 10);
      return { topicId: t.id, title: window.listName(ten, t), domain: t.domain,
               ranked: ten.map(f => f.id) };
    };
    S.done = [{ genre: 'Crime', decade: 1990 }, { genre: 'Animation', decade: 2000 },
              { domain: 'tv', genre: 'Drama' }].map(make);
    S.scene = 'you'; save(); render();
  });
  await page.waitForTimeout(250);

  const you = await page.evaluate(() => {
    const marks = [...document.querySelectorAll('.ach')];
    const painted = [...document.querySelectorAll('.ach-mark .g')].map(g => {
      const cs = getComputedStyle(g);
      return cs.fill !== 'none' && cs.stroke !== 'none';
    });
    return {
      heading: (document.querySelector('.topbar h1') || {}).textContent.trim(),
      total: marks.length,
      earned: marks.filter(m => m.classList.contains('on')).length,
      unearned: marks.filter(m => m.classList.contains('off')).length,
      allNamed: marks.every(m => (m.querySelector('.ach-name') || {}).textContent.trim().length > 2),
      unearnedSayWhy: marks.filter(m => m.classList.contains('off')).every(m => {
        const n = (m.querySelector('.ach-note') || {}).textContent.trim();
        return n.length > 8 && n !== 'Earned';
      }),
      painted: painted.filter(Boolean).length,
      paintedOf: painted.length,
      lists: document.querySelectorAll('.mylist').length,
      listNames: [...document.querySelectorAll('.mylist .t')].map(x => x.textContent.trim()),
      noOldBadges: document.querySelectorAll('.case-item, .lockedbadge, .badge-wrap').length,
      over: Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth),
    };
  });

  check(you.heading === 'You', `the screen is called You ("${you.heading}")`);
  check(you.total === 10, `all ten badges are on screen at once (${you.total})`);
  check(you.earned >= 1 && you.unearned >= 1,
    `with some earned and some not (${you.earned} earned, ${you.unearned} not)`);
  check(you.allNamed, 'every one of them is named, earned or not');
  check(you.unearnedSayWhy,
    'and an unearned badge says what it wants — a locked one that hides its condition asks for nothing');
  check(you.painted === you.paintedOf && you.paintedOf === 10,
    `every glyph is painted, fill AND stroke (${you.painted} of ${you.paintedOf})`);
  check(you.noOldBadges === 0,
    'no per-list badge survives on this screen — that system is retired');
  check(you.lists === 3 && you.listNames.every(n => !!n && !/^Top 10 /.test(n)),
    `your finished lists are listed by name (${you.listNames.length}: ${you.listNames.join(' / ')})`);
  check(you.listNames[0] === 'Drama Shows',
    `newest first, so the one you just made is at the top ("${you.listNames[0]}")`);
  check(you.over <= 1, 'and the screen fits its column');
  await noBritishSpelling('the You screen');
  await noJargon('the You screen');
  await page.screenshot({ path: SHOTS + '/19-you.png', fullPage: true });

  /* The set has to MOVE. A screen of ten achievements that never changes is
     a poster; this proves the predicates actually read the app's state. */
  await page.evaluate(() => {
    const t = window.makeTopic({ genre: 'Western' });
    const ten = CAT.filter(f => window.inTopic(f, t)).slice(0, 10);
    S.done = [...S.done, { topicId: t.id, title: window.listName(ten, t),
      domain: t.domain, ranked: ten.map(f => f.id) }];
    save(); render();
  });
  await page.waitForTimeout(200);
  const progressed = await page.evaluate(() => {
    const bar = document.querySelector('.ach.off .ach-bar span');
    return { lists: document.querySelectorAll('.mylist').length,
             width: bar ? bar.style.width : '' };
  });
  check(progressed.lists === 4, `finishing another list lands on the screen (${progressed.lists})`);
  check(/^\d+%$/.test(progressed.width) && progressed.width !== '0%',
    `and an unearned badge shows how far in you are ("${progressed.width}")`);

  /* Opening one of your own. The badge used to be the item you tapped; the
     list's own name is. */
  await page.locator('.mylist').first().click();
  await page.waitForTimeout(250);
  const mine = await page.evaluate(() => ({
    heading: (document.querySelector('.topbar h1') || {}).textContent.trim(),
    rows: document.querySelectorAll('.tenrow').length,
    ranks: [...document.querySelectorAll('.tenrow .num')].map(n => n.textContent.trim()).join(','),
    share: document.querySelectorAll('[data-sharemine]').length,
    noBadge: document.querySelectorAll('.badge-inline, .lockedbadge').length,
  }));
  check(/^Your Top 10 /.test(mine.heading), `tapping one opens your Top 10 ("${mine.heading}")`);
  check(mine.rows === 10 && mine.ranks === '1,2,3,4,5,6,7,8,9,10',
    `with the whole ten in order (${mine.rows} rows)`);
  check(mine.share === 1, 'and one way to send it to somebody');
  check(mine.noBadge === 0, 'and no badge on it');

  /* The empty state: ten unearned badges and one way out. It is what the
     screen looks like before the first list, and "no items" is not a design. */
  await page.evaluate(() => {
    localStorage.clear(); S.done = []; S.tray = []; S.seen = true; S.tipDone = true;
    S.scene = 'you'; save(); render();
  });
  await page.waitForTimeout(250);
  const empty = await page.evaluate(() => ({
    marks: document.querySelectorAll('.ach').length,
    earned: document.querySelectorAll('.ach.on').length,
    lists: document.querySelectorAll('.mylist').length,
    cta: ((document.querySelector('.case-empty .btn') || {}).textContent || '').trim(),
  }));
  check(empty.marks === 10 && empty.earned === 0,
    `before the first list all ten are shown and none earned (${empty.earned} of ${empty.marks})`);
  check(empty.lists === 0, 'with no lists yet');
  check(empty.cta === 'Make your first Top 10', `and one way out ("${empty.cta}")`);

  /* Drafts, per Req 11: "Own profile shows drafts." */
  await page.evaluate(() => {
    localStorage.clear(); S.done = []; S.seen = true; S.tipDone = true;
    S.topic = window.makeTopic({ genre: 'Crime', decade: 1990 });
    S.tray = CAT.filter(f => window.inTopic(f, S.topic)).slice(0, 4).map(f => f.id);
    S.scene = 'you'; save(); render();
  });
  await page.waitForTimeout(250);
  const drafted = await page.evaluate(() => {
    const b = document.querySelector('[data-act="resume"]');
    return { shown: !!b, text: b ? b.innerText.replace(/\n/g, ' / ') : '',
      lists: document.querySelectorAll('.mylist').length };
  });
  check(drafted.shown && drafted.lists === 0,
    `an unfinished list shows as a draft, not as a finished one ("${drafted.text}")`);
  // Case-insensitive: the level line is uppercased in CSS.
  check(/4 of 10/i.test(drafted.text), `and says how far in you are ("${drafted.text}")`);
  await page.locator('[data-act="resume"]').click();
  await page.waitForTimeout(300);
  check(await page.locator('.dock').count() === 1, 'and picking it up returns to the build screen');

  /* ── A root is a set of tags (2026-11-18, Mischa) ───────────────────────
     "You're joining a genre/sub-genre root... We should also have a way to
     make a free-text custom list (e.g. top 10 disney animated movies of the
     2000s)."

     Until this, a root narrowed on ONE value per axis, so "Crime Dramas"
     could not be named, matched or filled. These check the three things the
     whole model rests on: a set MATCHES as a set, it is NAMED in English, and
     two people who reach the same set by different routes get the same root. */
  /* ── The tab bar (2026-11-20, Mischa — "Yes to tabs") ────────────────────
     `docs/app-structure.md` measured the fault these replace: the app's home
     was `(S.done||[]).length ? 'done' : 'build'` — a receipt — each core job
     was a button on the other job's screen, and the build screen's only exits
     were two sheets and `restart`, which throws the draft away.

     These checks hold the three claims: the bar is gated on the first list,
     it is absent from the making flow, and no screen is a dead end. */
  console.log('\n── Two tabs, and no dead ends ───────────────────');

  const seedDone = (n = 1) => page.evaluate(count => {
    localStorage.clear(); S.seen = true; S.tipDone = true; S.tray = [];
    const crit = [{ genre: 'Crime', decade: 1990 }, { domain: 'tv', genre: 'Drama' }];
    S.done = crit.slice(0, count).map(c => {
      const t = window.makeTopic(c);
      const ten = CAT.filter(f => window.inTopic(f, t))
        .sort((a, b) => (b.vc || 0) - (a.vc || 0)).slice(0, 10);
      return { topicId: t.id, title: window.listName(ten, t), domain: t.domain,
               ranked: ten.map(f => f.id) };
    });
    S.tab = 'browse'; S.scene = 'discover'; save(); render();
  }, n);

  // BEFORE the first list there is no bar, per the locked order of play.
  await page.evaluate(() => {
    localStorage.clear(); S.seen = true; S.tipDone = true; S.done = [];
    S.scene = 'discover'; save(); render();
  });
  await page.waitForTimeout(250);
  check(await page.locator('#tabs .tabs').count() === 0,
    'before the first finished list there is no tab bar — the app is one job');

  await seedDone(1);
  await page.waitForTimeout(250);
  check(await page.locator('#tabs .tabs').count() === 1,
    'after one, the bar is there');
  check(await page.locator('#tabs .t').count() === 2,
    `with exactly two destinations (${await page.locator('#tabs .t').count()})`);

  /* WHERE IT SHOWS, AND WHERE IT MUST NOT. The build screen already owns the
     bottom of the window with the dock; the cut, the duel and the reveal are
     ceremonies. Two bars stacked is how a phone runs out of screen. */
  const barOn = async (scene, fn) => {
    await page.evaluate(fn);
    await page.waitForTimeout(260);
    return page.evaluate(() => ({
      bar: document.querySelectorAll('#tabs .tabs').length,
      dock: document.querySelectorAll('#dock .dock').length,
    }));
  };
  const onDest = await barOn('discover', () => { S.scene = 'discover'; save(); render(); });
  const onYou = await barOn('you', () => { S.scene = 'you'; save(); render(); });
  const onBuild = await barOn('build', () => {
    S.topic = window.makeTopic({ genre: 'Western' }); S.tray = CAT.slice(0, 4).map(f => f.id);
    S.scene = 'build'; save(); render();
  });
  const onDuel = await barOn('rank', () => { S.scene = 'reveal'; save(); render(); });
  check(onDest.bar === 1 && onYou.bar === 1, 'on both destinations');
  check(onBuild.bar === 0 && onBuild.dock === 1,
    'never on the build screen, which already has the dock down there');
  check(onDuel.bar === 0, 'and never over a ceremony');

  // Each tab reaches its own root.
  await seedDone(1);
  await page.waitForTimeout(220);
  await page.locator('[data-act="tabyours"]').click();
  await page.waitForTimeout(260);
  const atYours = await page.evaluate(() => ({ scene: S.scene, tab: S.tab,
    current: (document.querySelector('#tabs .t[aria-current="page"]') || {}).innerText }));
  check(atYours.scene === 'you' && /Yours/.test(atYours.current || ''),
    'Yours opens your own page, and the bar says which one you are on');
  await page.locator('[data-act="tabbrowse"]').click();
  await page.waitForTimeout(260);
  check(await page.evaluate(() => S.scene) === 'discover', 'Browse opens other people’s');

  /* CREATE IS ONE TAP FROM EITHER ROOT, and it is an ACTION rather than a
     tab — a tab is a place you can be. Measured before this change: two taps,
     through a screen about yourself, and `data-act="pick"` appeared exactly
     once in the whole app. */
  for (const [where, act] of [['Browse', 'tabbrowse'], ['Yours', 'tabyours']]) {
    await page.locator(`[data-act="${act}"]`).click();
    await page.waitForTimeout(240);
    const start = page.locator('.topbar [data-act="pick"]');
    check(await start.count() === 1, `${where} carries Make a Top 10 in its toolbar`);
    await start.click();
    await page.waitForTimeout(260);
    check(await page.evaluate(() => S.scene) === 'pick', `  and one tap opens it`);
  }

  /* THE TRAP, AND THE WAY OUT. A draft has to survive leaving the screen it
     was made on, or the only exit is the one that destroys it. */
  await seedDone(1);
  await page.evaluate(() => {
    S.topic = window.makeTopic({ genre: 'Western' });
    S.tray = CAT.filter(f => window.inTopic(f, S.topic)).slice(0, 6).map(f => f.id);
    S.scene = 'build'; save(); render();
  });
  await page.waitForTimeout(280);
  const exits = await page.evaluate(() =>
    [...new Set([...document.querySelectorAll('[data-act]')].map(e => e.dataset.act))]);
  check(exits.includes('leavebuild'),
    `the build screen has a way out that keeps the draft (${exits.join(', ')})`);
  await page.locator('[data-act="leavebuild"]').click();
  await page.waitForTimeout(300);
  const left = await page.evaluate(() => ({
    scene: S.scene, kept: (S.tray || []).length,
    draftbar: document.querySelectorAll('.draftbar').length,
    says: (document.querySelector('.draftbar .n') || {}).textContent || '',
    name: (document.querySelector('.draftbar .nm') || {}).textContent || '',
  }));
  check(left.scene !== 'build' && left.kept === 6,
    `taking it leaves the screen with all six picks intact (${left.kept})`);
  // Digits, as everywhere a person reads a count (2026-11-21: it said "6 of ten").
  check(left.draftbar === 1 && /^6 of 10 picked$/.test(left.says.trim()),
    `and the draft is in reach above the tab bar ("${left.name.trim()} — ${left.says.trim()}")`);
  await page.locator('[data-act="resumedraft"]').click();
  await page.waitForTimeout(280);
  check(await page.evaluate(() => S.scene === 'build' && (S.tray || []).length === 6),
    'and one tap picks it back up where it was');

  /* A finished list has no draft, so the bar must not advertise one. */
  await seedDone(2);
  await page.waitForTimeout(240);
  check(await page.locator('.draftbar').count() === 0,
    'with nothing in progress the draft bar is not there at all');

  /* THE WHOLE POINT, stated as one check: from every screen that carries the
     bar you can reach both jobs. Before this change `data-act="you"` appeared
     once in the app and it was a Back link. */
  const DESTS = [
    ['discovery', () => { S.scene = 'discover'; save(); render(); }],
    ['your page', () => { S.scene = 'you'; save(); render(); }],
    ['one of your own', () => { S.mine = S.done[0].topicId; S.scene = 'mine'; save(); render(); }],
    ['a topic page', () => { S.topicPage = { genre: 'Crime', decade: 1990 };
                             S.topicBack = 'discover'; S.scene = 'topic'; save(); render(); }],
    ['somebody else’s', () => { S.other = 0; S.scene = 'other'; save(); render(); }],
    ['the picker', () => { S.scene = 'pick'; save(); render(); }],
  ];
  let reachable = 0;
  for (const [, fn] of DESTS) {
    await page.evaluate(fn);
    await page.waitForTimeout(240);
    const both = await page.evaluate(() =>
      document.querySelectorAll('[data-act="tabbrowse"]').length === 1 &&
      document.querySelectorAll('[data-act="tabyours"]').length === 1);
    if (both) reachable++;
  }
  check(reachable === DESTS.length,
    `both jobs are one tap from every destination (${reachable}/${DESTS.length})`);

  /* ── Back says where it goes, on every screen (2026-12-02) ───────────────
     The search steps and a list's page draw Back as iOS does: a chevron and
     the name of the screen it returns to, top left, above the title. Four
     more screens had a bare "Back" at the top right. Each case opens its
     screen the way a person would, reads the control, taps it, and checks it
     landed where it said it would - the name is a promise, so the landing is
     part of the check. Every message names its screen, so a regression on
     one fails by name rather than as "Back is wrong somewhere". */
  console.log('\n── Back names where it goes ─────────────────────');
  await seedDone(1);
  await page.waitForTimeout(250);
  const readBack = act => page.evaluate(a => {
    window.scrollTo(0, 0);
    const b = document.querySelector(`[data-act="${a}"]`);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const h1 = document.querySelector('.topbar h1');
    return { n: document.querySelectorAll(`[data-act="${a}"]`).length,
      text: b.textContent.replace(/\s+/g, ' ').trim(), label: b.getAttribute('aria-label'),
      left: Math.round(r.left), top: Math.round(r.top), h: Math.round(r.height),
      chevron: !!b.querySelector('svg path'), inTitleRow: !!b.closest('.topbar'),
      aboveTitle: !!h1 && r.bottom <= h1.getBoundingClientRect().top + 1 };
  }, act);
  const backLanded = () => page.evaluate(() => ({ scene: window.S.scene,
    h1: ((document.querySelector('.topbar h1') || {}).textContent || '').trim() }));
  const toBuild = (crit, tab) => page.evaluate(([c, t]) => {
    S.tab = t; S.topic = window.makeTopic(c); S.tray = []; S.q = '';
    S.scene = 'build'; save(); render();
  }, [crit, tab]);
  const BACKS = [
    { screen: 'the build screen, from Browse', act: 'leavebuild', name: 'Browse',
      to: { scene: 'discover', h1: 'Browse' },
      open: () => toBuild({ genre: 'Western' }, 'browse') },
    { screen: 'the build screen, from Yours', act: 'leavebuild', name: 'Yours',
      to: { scene: 'you', h1: 'You' },
      open: () => toBuild({ genre: 'Western' }, 'yours') },
    // `discover` lands on Browse wherever the page was opened from.
    { screen: 'somebody else’s Top 10', act: 'discover', name: 'Browse',
      to: { scene: 'discover', h1: 'Browse' },
      open: async () => {
        await page.evaluate(() => { S.tab = 'browse'; S.scene = 'discover'; save(); render(); });
        await page.waitForTimeout(200);
        await page.locator('[data-other]').first().click();
      } },
    { screen: 'your own Top 10', act: 'you', name: 'Yours',
      to: { scene: 'you', h1: 'You' },
      open: async () => {
        await page.evaluate(() => { S.tab = 'yours'; S.scene = 'you'; save(); render(); });
        await page.waitForTimeout(200);
        await page.locator('.mylist[data-mine]').first().click();
      } },
    // A film's page returns to the shelf it was opened from, which is named
    // by its list - "Westerns" - when that fits beside the chevron.
    { screen: 'a film’s page', act: 'titleback', name: 'Westerns',
      to: { scene: 'build', h1: 'Westerns' },
      open: async () => {
        await toBuild({ genre: 'Western' }, 'browse');
        await page.waitForTimeout(200);
        await page.locator('.rail .card .art').first().click();
      } },
    // ...and falls back to a plain "Back", read as just "Back", when the
    // list's name is longer than 18 characters, as a list's page does.
    { screen: 'a film’s page, from a long-named list', act: 'titleback', name: 'Back',
      to: { scene: 'build', h1: 'Crime Movies of the 90s' },
      open: async () => {
        await toBuild({ genre: 'Crime', decade: 1990 }, 'browse');
        await page.waitForTimeout(200);
        await page.locator('.rail .card .art').first().click();
      } },
  ];
  for (const c of BACKS) {
    await c.open();
    await page.waitForTimeout(260);
    const b = await readBack(c.act);
    const label = c.name === 'Back' ? 'Back' : `Back to ${c.name}`;
    const at = b ? `${b.left},${b.top}` : 'missing';
    check(b && b.n === 1, `${c.screen}: one Back (${b ? b.n : 0})`);
    check(b && b.left < 40 && b.top < 80,
      `${c.screen}: Back is at the top left (${at})`);
    check(b && !b.inTitleRow && b.aboveTitle,
      `${c.screen}: above the title, out of its row`);
    check(b && b.h >= 44, `${c.screen}: Back is at least 44pt tall (${b && b.h})`);
    check(b && b.chevron, `${c.screen}: Back draws the chevron`);
    check(b && b.text === c.name,
      `${c.screen}: Back names where it goes ("${b && b.text}", expected "${c.name}")`);
    check(b && b.label === label,
      `${c.screen}: read to VoiceOver as "${label}" ("${b && b.label}")`);
    await page.locator(`[data-act="${c.act}"]`).click();
    await page.waitForTimeout(260);
    const got = await backLanded();
    check(got.scene === c.to.scene && got.h1 === c.to.h1,
      `${c.screen}: tapping Back lands there (${got.scene}, "${got.h1}")`);
  }
  // The title stays the page's h1, in its own row, on every one of them.
  for (const [screen, fn] of [
    ['build', () => { S.scene = 'build'; save(); render(); }],
    ['other', () => { S.other = SOURCES[0].id; S.scene = 'other'; save(); render(); }],
    ['mine', () => { S.mine = S.done[0].topicId; S.scene = 'mine'; save(); render(); }],
    ['title', () => { S.title = CAT[0].id; S.back = 'build'; S.scene = 'title'; save(); render(); }],
  ]) {
    await page.evaluate(fn);
    await page.waitForTimeout(200);
    const h = await page.evaluate(() => ({ h1s: document.querySelectorAll('h1').length,
      inTop: !!document.querySelector('.topbar > h1') }));
    check(h.h1s === 1 && h.inTop, `the ${screen} page's title is still its one h1, in .topbar`);
  }

  console.log('\n── Roots are sets of tags ───────────────────────');

  const roots = await page.evaluate(() => {
    const t = c => window.makeTopic(c);
    const named = c => { const x = t(c); return { title: x.title, supply: window.supply(x), id: x.id }; };
    const crimeDrama = t({ genre: ['Crime', 'Drama'] });
    return {
      // named in English, not as a tag dump
      names: [
        named({ genre: ['Crime', 'Drama'] }),
        named({ genre: ['Drama', 'Romance'] }),
        named({ genre: ['Animation', 'Family'] }),
        named({ studio: 'Walt Disney Pictures', genre: 'Animation' }),
        named({ studio: 'Walt Disney Pictures', genre: 'Animation', decade: 2000 }),
      ],
      // every film in it really carries BOTH genres
      everyMemberHasBoth: window.CAT.filter(f => window.inTopic(f, crimeDrama))
        .every(f => (f.g || []).includes('Crime') && (f.g || []).includes('Drama')),
      // and it is strictly narrower than either genre alone
      narrower: window.supply(crimeDrama) < window.supply(t({ genre: 'Crime' }))
             && window.supply(crimeDrama) < window.supply(t({ genre: 'Drama' })),
      // ORDER DOES NOT MATTER - the invariant the crowd depends on
      sameEitherWay: t({ genre: ['Crime', 'Drama'] }).id === t({ genre: ['Drama', 'Crime'] }).id,
      // and a single genre is untouched by any of it
      singleStillWorks: t({ genre: 'Western' }).title,
      // a studio goes by the name a person uses
      studioShortened: !/Walt Disney Pictures/.test(t({ studio: 'Walt Disney Pictures' }).title),
    };
  });

  const byTitle = Object.fromEntries(roots.names.map(n => [n.title, n]));
  check(!!byTitle['Crime Dramas'],
    `two genres name one root in English (${roots.names.map(n => n.title.replace('Top 10 ', '')).join(' / ')})`);
  check(!!byTitle['Romantic Dramas'],
    'a genre that reads as a modifier stays out of the head slot — "Romantic Dramas", not "Drama Romances"');
  check(roots.everyMemberHasBoth,
    'every film in a two-genre root carries both genres — a set matches as a set');
  check(roots.narrower,
    'and the root is narrower than either genre alone');
  check(roots.sameEitherWay,
    'the same tags in either order are the SAME root — two people typing different words join one crowd');
  check(roots.singleStillWorks === 'Westerns',
    `a one-tag root is untouched ("${roots.singleStillWorks}")`);
  check(roots.studioShortened,
    'a studio goes by the name a person uses — Disney, not Walt Disney Pictures');

  /* Mischa's own example, which does NOT fill, and must not be offerable.
     Studio tags cover 21% of titles, so most three-tag phrases a person types
     will land short - this is the case the picker has to be designed for, not
     an edge case to engineer around. */
  const disney = byTitle['Disney Animated Movies'];
  const disney2000s = byTitle['Disney Animated Movies of the 2000s'];
  check(disney && disney.supply >= 10,
    `"Top 10 Disney Animated Movies" is a real root (${disney && disney.supply} films)`);
  check(disney2000s && disney2000s.supply < 10,
    `and narrowing it to the 2000s is not (${disney2000s && disney2000s.supply} films, needs 10)`);
  check(await page.evaluate(() =>
    !window.offerable(window.makeTopic({ studio: 'Walt Disney Pictures', genre: 'Animation', decade: 2000 }))),
    'so the app refuses to offer it — a list that cannot be filled must not be named');

  /* ── Keywords: the axis that carries "heist" (2026-11-18) ──────────────
     Mischa asked for them by name. Genre is 27 flat labels and studio tags
     21% of titles; neither carries the words a person types. TMDB keywords
     tag 80% of titles and 800 of them reach ten, which is 800 roots this one
     axis adds.

     They are fetched by fetch_keywords.py, FILTERED there, and shipped as
     keywords.js beside the catalogue - not inside it, because
     build_catalog.py rewrites that file wholesale and would drop them. */
  console.log('\n── Keywords as a root axis ──────────────────────');

  const kw = await page.evaluate(() => {
    const t = c => window.makeTopic(c);
    const named = c => { const x = t(c); return { title: x.title, n: window.supply(x) }; };
    const all = window.KEYWORDS || {};
    const counts = {};
    for (const id of Object.keys(all)) for (const k of all[id]) counts[k] = (counts[k] || 0) + 1;
    const heist = t({ keyword: 'heist' });
    return {
      loaded: Object.keys(all).length,
      distinct: Object.keys(counts).length,
      // the words Mischa used, and the ones that read worst if unhandled
      heist: named({ keyword: 'heist' }),
      coming: named({ keyword: 'coming of age' }),
      london: named({ keyword: 'london, england' }),
      crossed: named({ keyword: 'heist', genre: 'Thriller' }),
      // every member really carries the keyword
      everyMemberHasIt: window.CAT.filter(f => window.inTopic(f, heist))
        .every(f => (all[f.id] || []).includes('heist')),
      // order-independence holds on this axis too
      sameEitherWay: t({ keyword: ['heist', 'revenge'] }).id === t({ keyword: ['revenge', 'heist'] }).id,
      // and the filter really ran: no mood tags, no credits stingers, no bare decades
      moodLeaked: ['amused', 'intense', 'suspenseful', 'awestruck'].filter(m => counts[m]),
      pipelineLeaked: ['duringcreditsstinger', 'aftercreditsstinger', 'woman director'].filter(m => counts[m]),
      decadeLeaked: Object.keys(counts).filter(k => /^(19|20)\d0s$/.test(k)),
    };
  });

  check(kw.loaded > 2000 && kw.distinct > 5000,
    `keywords.js is loaded beside the catalogue (${kw.loaded} titles, ${kw.distinct} distinct tags)`);
  check(kw.heist.title === 'Heist Movies' && kw.heist.n >= 10,
    `a keyword is a root ("${kw.heist.title}", ${kw.heist.n} films)`);
  check(kw.coming.title === 'Coming of Age Movies',
    `title-cased with the small words left small ("${kw.coming.title}")`);
  check(kw.london.title === 'London Movies',
    `and a place loses its qualifier — the tag is "london, england" ("${kw.london.title}")`);
  check(kw.crossed.title === 'Heist Thrillers' && kw.crossed.n >= 10,
    `keywords cross with genres ("${kw.crossed.title}", ${kw.crossed.n})`);
  check(kw.everyMemberHasIt,
    'every film in a keyword root really carries that keyword');
  check(kw.sameEitherWay,
    'two keywords in either order are the same root');
  check(kw.moodLeaked.length === 0,
    `no mood tags survived the filter — "Top 10 Awestruck Movies" is not a list (${JSON.stringify(kw.moodLeaked)})`);
  check(kw.pipelineLeaked.length === 0,
    `nor production noise (${JSON.stringify(kw.pipelineLeaked)})`);
  check(kw.decadeLeaked.length === 0,
    `nor bare decades, which would duplicate the decade axis (${JSON.stringify(kw.decadeLeaked)})`);

  /* ── The picker (2026-11-18, Mischa) ────────────────────────────────────
     "Ppl should be able to filter and narrow down by tags, type and
     auto-suggest and select from there to build your list, or type in free
     text and we find tag matches to suggest list names."

     One field read two ways. The checks below are the three promises it
     makes: a typed SENTENCE becomes a named list, a typed PREFIX becomes
     tags to pick, and NOTHING it offers is a list that cannot be filled -
     which is the only one of the three a user would not notice being broken,
     and the reason the screen exists. */
  /* Every fillable keyword, named the way a person would write it. Plain
     title case got three kinds of word wrong — acronyms ("Fbi Agent"), roman
     numerals ("World War Ii") and digit-letter tokens ("3d Animation", the
     capital landing on the digit) — and kept TMDB's search parentheticals
     ("(cia)"). Found 2026-11-20 on the Browse rework's first screenshot,
     where "Top 10 3d Animation Movies" was one of four suggestions. */
  const kwNames = await page.evaluate(() => {
    const counts = {};
    for (const ks of Object.values(window.KEYWORDS || {})) for (const k of ks) counts[k] = (counts[k] || 0) + 1;
    return Object.keys(counts).filter(k => counts[k] >= 10).map(k => keywordName(k));
  });
  const kwBad = kwNames.filter(n =>
    /\b(Usa|Us|Uk|Fbi|Cia|Mi6|Lgbt|Tv|Dc|Nyc|Cgi|Ii|Iii|Iv)\b|[()]/.test(n)
    || (n.match(/\b\d+[a-z]+\b/g) || []).some(w => !/^\d+(st|nd|rd|th)$/.test(w)));
  check(kwNames.length > 500 && kwBad.length === 0,
    `all ${kwNames.length} fillable keywords are named as a person would write them`
    + (kwBad.length ? ` — ${kwBad.length} are not: ${kwBad.slice(0, 4).join(', ')}` : ''));

  /* ── Make a Top 10, as a search (2026-12-02, Mischa) ──────────────────
     On the film page's "Pick a different film" button: "Why would we need
     this button? It should just behave like a normal search, with
     suggestions as you type, once you select one of the suggestions (or hit
     Search) you see all the matching results, then you tap one to see the
     details page."

     Three steps - SEARCH, RESULTS, DETAILS - and Back is always one step.
     The promises the old screen made are all still here, asserted at the
     step that keeps them now: a typed SENTENCE becomes a named list (in the
     results), a PREFIX offers what it could become (as suggestions), and
     NOTHING offered anywhere is a list that cannot be filled. */
  console.log('\n── Make a Top 10: search, results, details ──────');

  await page.evaluate(() => {
    localStorage.clear(); S.seen = true; S.tipDone = true;
    const t = window.makeTopic({ domain: 'movie' });
    S.done = [{ topicId: t.id, title: 'Top 10 Movies of All Time', domain: 'movie',
                ranked: CAT.slice(0, 10).map(f => f.id) }];
    S.topic = t; S.tray = [];
    S.pick = { q: 'left over from last time', searched: 'left over from last time', film: null, y: 0 };
    S.scene = 'you'; save(); render();
  });
  await page.waitForTimeout(200);

  check(await page.locator('[data-act="pick"]').count() === 1,
    'a finished list unlocks a way to start a custom one');
  await page.locator('[data-act="pick"]').click();
  await page.waitForTimeout(250);
  check(await page.evaluate(() => S.scene) === 'pick', 'which opens the picker');

  /* The three steps, read the same way every time. Every helper below reads
     or acts only on what is there, so a step that fails to appear fails the
     check that asked for it, by name, rather than a 30-second timeout. */
  const pickNow = () => page.evaluate(() => {
    const txt = el => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
    const num = el => Number((txt(el).match(/\d+/) || [0])[0]);
    const qi = document.querySelector('#pq');
    const back = document.querySelector('.navback');
    const br = back && back.getBoundingClientRect();
    const h1 = document.querySelector('#pickq, #pickfilmname');
    const a = document.activeElement;
    const p = window.S.pick;
    return {
      scene: window.S.scene,
      step: !p ? null : p.film != null ? 'film' : p.searched ? 'results' : 'field',
      field: qi ? qi.value : null,
      expanded: qi ? qi.getAttribute('aria-expanded') : null,
      sugs: [...document.querySelectorAll('#picksug [role="option"]')].map(o => ({
        text: o.dataset.pickq, kind: txt(o.querySelector('.sk')).replace(/^,\s*/, ''),
        h: Math.round(o.getBoundingClientRect().height) })),
      title: txt(document.querySelector('.topbar h1')),
      heading: txt(document.querySelector('#pickq')),
      count: txt(document.querySelector('#pickcount')),
      lists: [...document.querySelectorAll('#pickres [data-topicpage]')].map(b => ({
        lede: txt(b.querySelector('.lvl')), name: txt(b.querySelector('.t')),
        n: num(b.querySelector('.why')), crit: JSON.parse(b.dataset.topicpage) })),
      films: [...document.querySelectorAll('#pickres [data-pickfilm]')].map(b => ({
        id: Number(b.dataset.pickfilm), t: txt(b.querySelector('.t')) })),
      filmName: txt(document.querySelector('#pickfilmname')),
      filmLede: txt(document.querySelector('.filmhead .lvl')),
      filmLists: [...document.querySelectorAll('.filmlists [data-topicpage]')].map(b => ({
        name: txt(b.querySelector('.t')), n: num(b.querySelector('.why')) })),
      short: txt(document.querySelector('.pickshort')),
      first: txt(document.querySelector('#pickres section .section-h')),
      nothing: /Nothing with ten behind it/.test(document.body.innerText),
      back: back ? { text: txt(back), label: back.getAttribute('aria-label') || '',
        w: Math.round(br.width), h: Math.round(br.height), left: Math.round(br.left),
        aboveTitle: !!h1 && br.bottom <= h1.getBoundingClientRect().top + 1 } : null,
      focus: !a ? null : a.id || (a.dataset && a.dataset.pickfilm ? 'film:' + a.dataset.pickfilm : a.tagName.toLowerCase()),
      live: txt(document.getElementById('live')),
      y: Math.round(window.scrollY),
      swap: /Pick a different film/i.test(document.body.innerText)
        || document.querySelectorAll('[data-act="pickfilmback"], .filmswap').length > 0,
    };
  });
  const typeIn = async text => {
    if (await page.locator('#pq').count()) await page.fill('#pq', text);
    await page.waitForTimeout(320);          // the field debounces at 160ms
    return pickNow();
  };
  const goBack = async () => {
    if (await page.locator('.navback').count()) await page.locator('.navback').click();
    await page.waitForTimeout(260);
    return pickNow();
  };
  const toField = async () => {
    for (let i = 0; i < 3 && await page.locator('#pq').count() === 0; i++) await goBack();
  };
  // Return pressed straight after typing - inside the debounce window, on
  // purpose: it must search what is in the field, not what was there 160ms ago.
  const search = async text => {
    await toField();
    if (await page.locator('#pq').count()) {
      await page.fill('#pq', text);
      await page.press('#pq', 'Enter');
    }
    await page.waitForTimeout(320);
    return pickNow();
  };
  const listCount = r => [r.lists.length && `${r.lists.length} list${r.lists.length === 1 ? '' : 's'}`,
    r.films.length && `${r.films.length} movie${r.films.length === 1 ? '' : 's'}`].filter(Boolean).join(' and ');

  // STEP ONE, empty: what the screen has always offered cold.
  const cold = await pickNow();
  check(cold.title === 'Make a Top 10' && cold.step === 'field' && cold.field === ''
    && cold.expanded === 'false' && cold.sugs.length === 0,
    'it opens on an empty field, not on what was open last time, with no suggestions out (aria-expanded="false")');
  const coldOffers = await page.evaluate(() => ({
    popular: document.querySelectorAll('#pickbelow [data-pickq]').length,
    films: document.querySelectorAll('#pickbelow [data-pickfilm]').length }));
  check(coldOffers.popular >= 6 && coldOffers.films >= 6,
    `and with nothing typed it offers what it always did: popular subjects (${coldOffers.popular}) and films (${coldOffers.films})`);

  const combo = await page.evaluate(() => {
    const qi = document.querySelector('#pq');
    const lb = document.getElementById(qi.getAttribute('aria-controls') || '');
    return { role: qi.getAttribute('role'), auto: qi.getAttribute('aria-autocomplete'),
      lb: lb ? lb.getAttribute('role') : null, label: qi.getAttribute('aria-label') || '',
      enter: qi.getAttribute('enterkeyhint'), form: !!qi.closest('form') };
  });
  check(combo.role === 'combobox' && combo.auto === 'list' && combo.lb === 'listbox' && !!combo.label,
    `the field is a combobox that owns a listbox of suggestions ("${combo.label}")`);
  check(combo.enter === 'search' && combo.form,
    'and its Return key reads Search, inside a form that submits');

  // STEP ONE, typing: suggestions, and they move with the words.
  const cri = await typeIn('cri');
  check(cri.expanded === 'true' && cri.sugs.length >= 3 && cri.sugs.length <= 6,
    `suggestions appear as you type, a handful (${cri.sugs.map(s => s.text).join(', ')})`);
  check(cri.sugs[0] && cri.sugs[0].text === 'Crime' && cri.sugs[0].kind === 'Genre',
    `most relevant first ("${cri.sugs[0] && cri.sugs[0].text}", ${cri.sugs[0] && cri.sugs[0].kind})`);
  check(cri.sugs.every(s => s.h >= 44 && !!s.kind),
    `each one row, at least 44pt (${Math.min(...cri.sugs.map(s => s.h))}), saying what kind of thing it is`);
  const crid = await typeIn('crime d');
  check(crid.sugs[0] && crid.sugs[0].text === 'Crime Dramas' && crid.sugs[0].kind === 'List'
    && crid.sugs.map(s => s.text).join() !== cri.sugs.map(s => s.text).join(),
    `and they update as you type: "crime d" completes to lists (${crid.sugs.slice(0, 3).map(s => s.text).join(', ')})`);
  check(/^\d+ suggestions?$/.test(crid.live), `how many there are is said to VoiceOver ("${crid.live}")`);
  /* A suggestion COMPLETES a word. The matcher finds "d" inside "murder" and
     "man" inside "romance" - right for results, wrong as a completion. */
  const man = await typeIn('man');
  check(crid.sugs.every(s => /(^|\s)d/i.test(s.text.replace(/^Crime /, '')))
    && man.sugs.length > 0 && man.sugs.every(s => /(^|[\s:-])man/i.test(s.text)),
    `each one completes a word rather than matching inside one ("man": ${man.sugs.slice(0, 4).map(s => s.text).join(', ')})`);
  await noBritishSpelling('Make a Top 10, typing');
  await noJargon('Make a Top 10, typing');
  const godf = await typeIn('godf');
  check(godf.sugs.some(s => s.text === 'The Godfather' && s.kind === 'Movie'),
    `a film is suggested by its title (${godf.sugs.map(s => s.text).join(', ')})`);
  const hitch = await typeIn('hitch');
  check(hitch.sugs.some(s => s.text === 'Alfred Hitchcock' && s.kind === 'Director'),
    'and a director by part of a name');
  // A PREFIX still offers what it could become.
  const zom = await typeIn('zom');
  check(zom.sugs.some(s => s.text === 'Zombie'),
    `a prefix offers tags to choose (${zom.sugs.slice(0, 4).map(s => s.text).join(', ')})`);

  /* EVERY SUGGESTION IS A PROMISE: choosing it has to find the thing it
     named. A suggestion that leads to results without itself in them teaches
     that the suggestions are decoration. Swept through the app's own
     functions over half-typed queries of every shape. */
  const sugSweep = await page.evaluate(() => {
    const out = [];
    for (const q of ['c', 'cri', 'crime d', 'crime dramas', 'zom', 'hitch', '90s sci', 'disney anim',
                     'disney animated movies of the 2000s', 'godf', 'alien', 'heist', 'the dark', 'man',
                     'western 6', 'pixar', 'spider-man', 'star wars']) {
      const all = window.pickSuggestions(q, 'movie');
      for (const s of all) {
        const r = window.pickResults(s.text, 'movie');
        const first = r.lists[0] && window.tagsTopic(r.lists[0].tags, 'movie');
        out.push({ q, text: s.text, kind: s.kind, many: all.length,
          ok: s.kind === 'Movie' ? r.films.some(f => f.t === s.text)
            : s.kind === 'List' ? !!first && first.title === s.text
            : !!r.lists[0] && r.lists[0].tags.some(t => t.label === s.text),
          fills: r.lists.every(l => l.n >= 10
            && window.supply(window.tagsTopic(l.tags, 'movie')) === l.n) });
      }
    }
    return out;
  });
  check(sugSweep.length >= 50, `swept ${sugSweep.length} suggestions across eighteen half-typed queries`);
  check(sugSweep.every(s => s.many <= 6), 'never more than a handful (6) at once');
  const lost = sugSweep.filter(s => !s.ok);
  check(lost.length === 0,
    'every suggestion finds what it named: a list leads its results, a film is among them, a subject names the first list'
    + (lost.length ? ` — ${lost.length} do not: ${lost.slice(0, 3).map(s => `${s.text} (${s.kind}, from "${s.q}")`).join('; ')}` : ''));
  check(sugSweep.every(s => s.fills),
    'and every list any of them leads to can be filled, at the count it shows');

  // STEP TWO: choosing a suggestion shows the results.
  await typeIn('crime d');
  await page.locator('#picksug [data-pickq="Crime Dramas"]').click();
  await page.waitForTimeout(320);
  const chose = await pickNow();
  check(chose.step === 'results' && chose.heading === '“Crime Dramas”',
    `choosing a suggestion shows its results (${chose.heading})`);
  check(chose.lists[0] && chose.lists[0].name === 'Crime Dramas' && chose.lists[0].n === 187,
    `a sentence becomes a named list, leading them, with the titles behind it ("${chose.lists[0] && chose.lists[0].name}", ${chose.lists[0] && chose.lists[0].n})`);
  const narrower = chose.lists.slice(1);
  const both = l => [].concat(l.crit.genre || []).includes('Crime') && [].concat(l.crit.genre || []).includes('Drama');
  check(narrower.length > 0 && narrower.every(both) && !chose.nothing,
    `then the narrower lists inside it, every one still Crime and Drama (${narrower.slice(0, 3).map(l => l.name).join(', ')})`);
  check(chose.count === listCount(chose), `the results say how many ("${chose.count}")`);
  check(chose.live.startsWith(chose.count) && chose.live.includes('Crime Dramas'),
    `and say it aloud ("${chose.live}")`);
  check(chose.focus === 'pickq', 'focus moves to the results heading, so VoiceOver starts at the top of what changed');
  check(!!chose.back && chose.back.text === 'Search' && chose.back.label === 'Back to Search'
    && chose.back.h >= 44 && chose.back.w >= 44 && chose.back.left <= 24 && chose.back.aboveTitle,
    `a standard back at the top left: a chevron and the step it returns to ("${chose.back && chose.back.text}", ${chose.back && chose.back.w}x${chose.back && chose.back.h}pt)`);
  check(chose.field === null && chose.sugs.length === 0, 'with the field and its suggestions out of the way');

  // Back, one step: to the field, with the words still in it.
  const fieldAgain = await goBack();
  check(fieldAgain.step === 'field' && fieldAgain.field === 'Crime Dramas' && fieldAgain.focus === 'pq',
    `Back from the results returns to the field with the query kept and focus in it ("${fieldAgain.field}")`);
  check(fieldAgain.expanded === 'true' && fieldAgain.sugs.length > 0,
    'and the suggestions for it out again');

  // STEP TWO, the other way in: Search (Return).
  const ret = await search('crime dramas');
  check(ret.step === 'results' && ret.heading === '“crime dramas”' && ret.lists[0] && ret.lists[0].name === 'Crime Dramas',
    'Search (Return) shows the results for exactly what is in the field, even straight after typing');

  // Plurals and surnames — the two ways a sentence is written and a tag is not.
  for (const [text, want] of [['zombie comedies', 'Zombie Comedies'],
                              ['heist thrillers', 'Heist Thrillers'],
                              ['hitchcock', 'Hitchcock Movies'],
                              ['90s sci-fi', 'Sci-Fi Movies of the 90s']]) {
    const r = await search(text);
    check(r.lists[0] && r.lists[0].name === want, `"${text}" resolves to ${want} ("${r.lists[0] && r.lists[0].name}")`);
  }

  // THE NEAR MISS, which is the common path and not an edge case. It lives
  // in the results now, where there is room to say it.
  const miss = await search('disney animated movies of the 2000s');
  check(/has only 7 movies/.test(miss.short) && /needs ten/i.test(miss.short),
    `a sentence that cannot fill says so in its results, with the number ("${miss.short}")`);
  check(miss.lists[0] && miss.lists[0].name === 'Disney Animated Movies',
    `and the nearest thing that CAN fill leads them ("${miss.lists[0] && miss.lists[0].name}")`);
  check(/2000s/.test(miss.lists[0] && miss.lists[0].lede),
    `saying what was given up to get there ("${miss.lists[0] && miss.lists[0].lede}")`);
  check(!miss.nothing,
    'and never "nothing matches" directly beneath a list that matched');

  /* THE PROMISE THAT MATTERS: nothing offered anywhere on this screen is a
     list that cannot be filled. A picker that suggests an impossible list
     teaches, with its very first suggestion, that its suggestions are noise. */
  const everyOffer = await page.evaluate(() => {
    const space = window.tagSpace('movie');
    const out = [];
    /* SWEPT WITH A SELECTION, which is the only state where the guard does
       anything. The first version of this swept with nothing selected - and
       `tagSpace` has already dropped every tag under ten, so every candidate
       passed whatever the guard said. Deleting the guard entirely did not
       fail the test. That is the third vacuous check this project has caught
       by breaking the code before trusting the test.

       Narrow tags are chosen on purpose: with "heist" or "zombie" selected,
       most of the tag space intersects to nothing, so a picker that does not
       re-check supply offers rooms that are empty. Since 2026-12-02 this is
       the path a typed "heist t" completes through, and the path a list's
       results find the narrower lists inside it by. */
    for (const seed of ['keyword:heist', 'keyword:zombie', 'studio:Walt Disney Pictures',
                        'director:Alfred Hitchcock', 'keyword:time travel']) {
      const tag = space.find(t => t.key === seed);
      if (!tag) continue;
      for (const q of ['', 'a', 'c', 'thriller', 'comedy']) {
        for (const c of window.pickerSuggest(q, [tag], 'movie').candidates) {
          out.push({ with: tag.label, label: c.tag.label, n: c.n,
                     real: window.supply(window.tagsTopic([tag, c.tag], 'movie')) });
        }
      }
    }
    return out;
  });
  check(everyOffer.length > 40,
    `swept ${everyOffer.length} suggestions made ON TOP of an already-narrow tag`);
  check(everyOffer.every(o => o.n >= 10),
    `and not one of them is a list that cannot be filled (worst: ${Math.min(...everyOffer.map(o => o.n))})`);
  check(everyOffer.every(o => o.n === o.real),
    'the count shown beside a tag is the count the combined list would really have');

  // A keyboard walks the suggestions without leaving the field.
  await toField();
  await typeIn('hitch');
  await page.press('#pq', 'ArrowDown');
  const kb = await page.evaluate(() => {
    const qi = document.querySelector('#pq');
    const id = qi.getAttribute('aria-activedescendant');
    const o = id && document.getElementById(id);
    return { id, sel: o && o.getAttribute('aria-selected'), text: o && o.dataset.pickq,
      focus: document.activeElement === qi };
  });
  check(kb.id === 'ps-0' && kb.sel === 'true' && kb.focus,
    `an arrow key walks the suggestions with focus still in the field (aria-activedescendant → "${kb.text}")`);
  await page.press('#pq', 'Enter');
  await page.waitForTimeout(320);
  const kbr = await pickNow();
  check(kbr.step === 'results' && kbr.heading === `“${kb.text}”`,
    'and Return searches for the one highlighted');

  // The field's clear, and the cold start it returns to.
  await toField();
  await typeIn('heist');
  await page.locator('[data-act="pickclear"]').click();
  await page.waitForTimeout(250);
  const cleared = await pickNow();
  check(cleared.field === '' && cleared.focus === 'pq' && cleared.expanded === 'false'
    && await page.locator('#pickbelow [data-pickq]').count() >= 6,
    'clearing the field keeps focus in it and brings back what it offers cold');

  // A popular subject is a search for its own words.
  const popular = await page.locator('#pickbelow [data-pickq]').first().getAttribute('data-pickq');
  await page.locator('#pickbelow [data-pickq]').first().click();
  await page.waitForTimeout(320);
  const pop = await pickNow();
  check(pop.step === 'results' && pop.heading === `“${popular}”` && pop.lists.length > 1,
    `a popular subject shows its results (${popular}: ${pop.lists.slice(0, 3).map(l => l.name).join(', ')})`);

  /* STEP THREE for a list is its page, the same page a list opens from
     Browse (2026-12-02, Mischa: "you see all the matching results, then you
     tap one to see the details page"). It went straight to the build screen
     until this change; the details page is where you see who has made a Top
     10 for it before you make yours, and Back returns to the same results. */
  const heist = await search('heist thrillers');
  await noBritishSpelling('Make a Top 10, results');
  await noJargon('Make a Top 10, results');
  check(heist.lists[0] && heist.lists[0].name === 'Heist Thrillers', 'a list among the results');
  await page.locator('#pickres [data-topicpage]').first().click();
  await page.waitForTimeout(300);
  const detail = await page.evaluate(() => ({
    scene: window.S.scene,
    title: (document.querySelector('.topbar h1') || {}).textContent.trim(),
    make: !!document.querySelector('[data-topic]'),
  }));
  check(detail.scene === 'topic' && detail.title === 'Heist Thrillers',
    `tapping a list result opens that list's page, as a list does from Browse ("${detail.title}")`);
  check(detail.make, 'and its page offers Make your Top 10');
  const rback = await page.evaluate(() => document.querySelector('[data-act="topicback"]').textContent.trim());
  check(rback === 'Results', `and its Back says it returns to the results ("${rback}")`);
  await page.locator('[data-act="topicback"]').click();
  await page.waitForTimeout(300);
  const backToRes = await pickNow();
  check(backToRes.step === 'results' && backToRes.heading === '\u201cheist thrillers\u201d',
    `Back from a list's page returns to the same results (${backToRes.step}, ${backToRes.heading})`);
  await page.locator('#pickres [data-topicpage]').first().click();
  await page.waitForTimeout(300);
  await page.locator('[data-topic]').first().click();
  await page.waitForTimeout(300);
  const launched = await page.evaluate(() => ({
    scene: window.S.scene,
    title: (document.querySelector('.topbar h1') || {}).textContent.trim(),
    tray: (window.S.tray || []).length,
    offerable: window.offerable(window.S.topic),
  }));
  check(launched.scene === 'build' && launched.title === 'Heist Thrillers',
    `and Make your Top 10 there opens the build screen on it ("${launched.title}")`);
  check(launched.tray === 0, 'with an empty tray');
  check(launched.offerable, 'and a root that really has ten to give');

  /* ── Starting from a film (2026-11-18, Mischa) ──────────────────────────
     "...or starting with a single title (either by searching for it or
     browsing and selecting it)."

     Naming a subject from nothing is work; naming a film you love is not.
     So: pick a film, be shown the lists it is in. Since 2026-12-02 that is
     step three of the search - the film's details page - and Back is how
     you get to another film.

     The hard part is not finding rooms - a film sits in hundreds - it is
     finding the ones that are LISTS. The first version offered the tightest
     and produced "Top 10 Religion Based on Novel or Book Movies" and "Top 10
     Love at First Sight Dramas" for The Godfather. Both are statistically
     true; neither is a list. These checks hold the rules that fixed it. */
  console.log('\n── Starting from a film ─────────────────────────');

  const pickSeed = st => page.evaluate(st => {
    localStorage.clear(); S.seen = true; S.tipDone = true;
    const t = window.makeTopic({ domain: 'movie' });
    S.done = [{ topicId: t.id, title: 'Top 10 Movies of All Time', domain: 'movie',
                ranked: CAT.slice(0, 10).map(f => f.id) }];
    S.topic = t; S.tray = [];
    S.pick = st; S.scene = 'pick'; save(); render();
  }, st);
  await pickSeed({ q: '', searched: null, film: null, y: 0 });
  await page.waitForTimeout(250);

  check(await page.locator('[data-pickfilm]').count() >= 6,
    `with nothing typed, films to browse (${await page.locator('[data-pickfilm]').count()})`);

  const gs = await typeIn('godfather');
  check(gs.sugs.some(s => s.text === 'The Godfather'), 'typing a title suggests the film');
  await page.locator('#picksug [data-pickq="The Godfather"]').click();
  await page.waitForTimeout(320);
  const gr = await pickNow();
  const godRow = gr.films.find(f => f.t === 'The Godfather');
  check(gr.step === 'results' && !!godRow && gr.films[0].t === 'The Godfather',
    `choosing it shows the results, the film first (${gr.films.map(f => f.t).join(', ')})`);

  await page.locator(`#pickres [data-pickfilm="${godRow.id}"]`).click();
  await page.waitForTimeout(260);
  const onFilm = await pickNow();
  check(onFilm.step === 'film' && /Godfather/.test(onFilm.filmName),
    `tapping a film result opens its details page ("${onFilm.filmName}")`);
  check(onFilm.filmLede === 'Lists it is in', `which says what it is showing ("${onFilm.filmLede}")`);
  check(onFilm.filmLists.length >= 5,
    `and the lists it is in (${onFilm.filmLists.length}: ${onFilm.filmLists.slice(0, 3).map(l => l.name).join(' / ')})`);
  check(onFilm.filmLists.every(l => !!l.name && !/^Top 10 /.test(l.name)), 'each one a list, named in plain words');
  check(onFilm.filmLists.every(l => l.n >= 15),
    `each with enough behind it to fill, with margin (worst ${Math.min(...onFilm.filmLists.map(l => l.n))})`);
  check(onFilm.field === null && onFilm.sugs.length === 0, 'with the field and its suggestions out of the way');
  check(onFilm.focus === 'pickfilmname', 'focus moves to the film’s name');
  /* Mischa, 2026-12-02: "Why would we need this button?" It was there
     because the page had no other way back. It has one now. */
  check(!!onFilm.back && onFilm.back.text === 'Results' && onFilm.back.label === 'Back to Results'
    && onFilm.back.h >= 44 && onFilm.back.w >= 44 && onFilm.back.left <= 24 && onFilm.back.aboveTitle,
    `Back sits top left and says where it goes ("${onFilm.back && onFilm.back.text}", ${onFilm.back && onFilm.back.w}x${onFilm.back && onFilm.back.h}pt)`);
  check(!onFilm.swap && !gr.swap && !gs.swap,
    'and there is no "Pick a different film" button at any step');
  await noBritishSpelling('a film, from Make a Top 10');
  await noJargon('a film, from Make a Top 10');

  const resAgain = await goBack();
  check(resAgain.step === 'results' && resAgain.heading === gr.heading
    && resAgain.films.map(f => f.t).join() === gr.films.map(f => f.t).join(),
    `Back from the film returns to the same results, for the same query (${resAgain.heading})`);
  check(resAgain.focus === `film:${godRow.id}`, 'with focus on the film that was opened');

  /* Words that ARE a title are a title search. "Star Wars" also names the
     genre War, by its plural, and its results used to open on War Movies. */
  const sw = await search('star wars');
  check(sw.first === 'Movies' && sw.films[0] && sw.films[0].t === 'Star Wars',
    `words that are a film's title lead with the film ("star wars": ${sw.first} first, ${sw.films[0] && sw.films[0].t} on top)`);

  /* SCROLL KEPT. Results run long; Back that lands at the top makes you find
     your place again, which is what "back" exists to spare you. */
  const many = await search('man');
  const deep = many.films[many.films.length - 1];
  await page.evaluate(id => document.querySelector(`#pickres [data-pickfilm="${id}"]`)
    .scrollIntoView({ block: 'center' }), deep.id);
  await page.waitForTimeout(150);
  const yWas = await page.evaluate(() => Math.round(scrollY));
  await page.locator(`#pickres [data-pickfilm="${deep.id}"]`).click();
  await page.waitForTimeout(260);
  const deepFilm = await pickNow();
  const yBack = await goBack();
  check(yWas > 300 && deepFilm.step === 'film' && deepFilm.y === 0
    && Math.abs(yBack.y - yWas) <= 2 && yBack.focus === `film:${deep.id}`,
    `and where they were scrolled to: ${yWas}px down, the film page opens at the top, Back returns to ${yBack.y}px`);

  // From the cold-start rail there are no results behind the film, so Back
  // says, and goes, one step: to the field.
  await toField();
  await page.fill('#pq', '');
  await page.waitForTimeout(320);
  const railId = Number(await page.locator('#pickbelow [data-pickfilm]').first().getAttribute('data-pickfilm'));
  await page.locator('#pickbelow [data-pickfilm]').first().click();
  await page.waitForTimeout(260);
  const fromRail = await pickNow();
  const railBack = await goBack();
  check(fromRail.step === 'film' && fromRail.back && fromRail.back.text === 'Search'
    && railBack.step === 'field' && railBack.focus === `film:${railId}`,
    'a film taken from the rail goes Back to the field it came from, and says so ("Search")');

  /* RELOADING MID-FLOW lands on the step it left, and Back still knows the
     way. The state is the step: nothing about where you are lives only in
     the page. */
  const godId = godRow.id;
  await pickSeed({ q: 'godfather', searched: 'godfather', film: godId, y: 0 });
  await page.waitForTimeout(200);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(450);
  const rlFilm = await pickNow();
  check(rlFilm.step === 'film' && /Godfather/.test(rlFilm.filmName) && rlFilm.back && rlFilm.back.text === 'Results',
    'a reload on a film page comes back to it');
  const rlRes = await goBack();
  check(rlRes.step === 'results' && rlRes.heading === '“godfather”',
    'and Back still leads to the results it was found in');
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(450);
  const rlRes2 = await pickNow();
  check(rlRes2.step === 'results' && rlRes2.heading === '“godfather”' && rlRes2.films.length > 0,
    'a reload on the results comes back to the results');
  await goBack();
  await typeIn('zombie com');
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(450);
  const rlField = await pickNow();
  check(rlField.step === 'field' && rlField.field === 'zombie com' && rlField.sugs.length > 0,
    `and a reload mid-word keeps the words and their suggestions (${rlField.sugs.slice(0, 2).map(s => s.text).join(', ')})`);

  /* A picker saved by the build before this one: { q, tags, film }. Its film
     keeps its page with the words it was found by behind it, and its chips
     become the words they stood for. */
  await pickSeed({ q: 'godfather', tags: [], film: godId });
  await page.waitForTimeout(200);
  const oldFilm = await pickNow();
  const oldFilmBack = await goBack();
  await pickSeed({ q: '', tags: ['genre:Crime', 'decade:1970'], film: null });
  await page.waitForTimeout(200);
  const oldChips = await pickNow();
  check(oldFilm.step === 'film' && oldFilmBack.step === 'results' && oldFilmBack.heading === '“godfather”'
    && oldChips.step === 'results' && oldChips.lists[0] && oldChips.lists[0].name === 'Crime Movies of the 70s',
    `a picker saved by the old build reopens on a step: its film, or its chips as words ("${oldChips.lists[0] && oldChips.lists[0].name}")`);

  /* THE INVARIANT: every room offered actually contains the film. A rule that
     builds roots from shapes rather than from the film's own tags could pass
     every other check here and still offer a list the film is not in. */
  const containsIt = await page.evaluate(() => {
    const out = [];
    for (const name of ['The Godfather', 'Spirited Away', 'Mad Max: Fury Road',
                        'Pulp Fiction', 'Alien', 'Parasite']) {
      const f = window.CAT.find(x => x.t === name);
      if (!f) continue;
      for (const r of window.rootsForTitle(f, 'movie')) {
        const topic = window.tagsTopic(r.tags, 'movie');
        out.push({ film: name, list: topic.title,
                   holdsIt: window.inTopic(f, topic),
                   n: r.n,
                   kinds: r.tags.map(t => t.kind).sort().join('+') });
      }
    }
    return out;
  });
  check(containsIt.length > 30, `swept ${containsIt.length} offers across six films`);
  check(containsIt.every(o => o.holdsIt),
    'every list offered from a film really contains that film');

  /* The two rules that turned nonsense into lists. */
  check(containsIt.every(o => o.kinds !== 'keyword+keyword'),
    'no list pairs two keywords — two subjects in one name collide rather than refine');
  check(containsIt.every(o => o.n >= 15),
    `and none is one tagging decision from not existing (worst ${Math.min(...containsIt.map(o => o.n))})`);

  // Taking one opens that list's page, and Make your Top 10 there starts it.
  await pickSeed({ q: 'godfather', searched: 'godfather', film: godId, y: 0 });
  await page.waitForTimeout(250);
  const want = (await pickNow()).filmLists[0].name;
  await page.locator('.filmlists [data-topicpage]').first().click();
  await page.waitForTimeout(300);
  const page1 = await page.evaluate(() => ({ scene: window.S.scene,
    title: (document.querySelector('.topbar h1') || {}).textContent.trim() }));
  check(page1.scene === 'topic' && page1.title === want,
    `taking one opens that list's page ("${page1.title}")`);
  const fromFilm = await page.evaluate(() => { const b = document.querySelector('[data-act="topicback"]');
    return { text: b.textContent.trim(), label: b.getAttribute('aria-label') }; });
  check(fromFilm.text === 'The Godfather' && fromFilm.label === 'Back to The Godfather',
    `and its Back names the film it came from ("${fromFilm.text}", read as "${fromFilm.label}")`);
  await page.locator('[data-topic]').first().click();
  await page.waitForTimeout(300);
  const opened = await page.evaluate(() => ({
    scene: window.S.scene,
    title: (document.querySelector('.topbar h1') || {}).textContent.trim(),
    holds: window.supply(window.S.topic),
  }));
  check(opened.scene === 'build' && opened.title === want,
    `and Make your Top 10 there opens the build screen on it ("${opened.title}")`);
  check(opened.holds >= 10, `with ${opened.holds} to choose from`);

  // A film name too long to sit beside the chevron falls back to "Back" -
  // and is read as "Back", never "Back to Back" (2026-12-02).
  const longFilm = await page.evaluate(() => { const f = CAT.find(x => x.t.length > 18 && x.t.startsWith('Lock, Stock'))
    || CAT.find(x => x.t.length > 24); return f && f.id; });
  await pickSeed({ q: 'lock stock', searched: 'lock stock', film: longFilm, y: 0 });
  await page.waitForTimeout(250);
  await page.locator('.filmlists [data-topicpage]').first().click();
  await page.waitForTimeout(300);
  const longBack = await page.evaluate(() => { const b = document.querySelector('[data-act="topicback"]');
    return { text: b.textContent.trim(), label: b.getAttribute('aria-label') }; });
  check(longBack.text === 'Back' && longBack.label === 'Back',
    `a long film name falls back to "Back", read as "Back" ("${longBack.text}", "${longBack.label}")`);  // 10, not TEN: that constant lives in the page, not here

  /* ── Every list in the pool is one the wall can actually carry ──────────
     The wall shows four of six, and which four rotates per visit, so four of
     them are never on the first screen anybody sees. A rule that happens to
     hold for the four that are is not a rule — the mini tiles were shipped
     with exactly that bug on 2026-11-17, where a label that clipped was only
     reachable after tapping twice.

     So every list in the pool is put on the wall in turn and measured there:
     its name fits its plate, it is a name the namer really produced, and the
     ten behind it are ten. The topics are checked as an IDENTITY against
     WALL_LISTS rather than by counting rows, because a count passes while
     showing the same list four times. */
  console.log('\n── Every list the wall can show ────────────────');
  const wallAt = n => page.evaluate(i => {
    localStorage.clear();
    S.scene = 'intro'; S.seen = false; S.introSeen = i; save(); render();
  }, n);
  const wallState = () => page.evaluate(PLATE_FITS_SRC => ({
    rows: [...document.querySelectorAll('.wallrow')].map(r => {
      const plateFits = eval(PLATE_FITS_SRC);
      const plate = r.querySelector('.plate');
      const n = plate.querySelector('.n'), b = plate.getBoundingClientRect();
      return {
        name: n.textContent.trim(),
        // Measured on the element, not inferred from the string: a clamp, an
        // ellipsis and a plain overflow all read the same to a reader and
        // only the box catches all three.
        clipped: !plateFits(plate),
        tall: Math.round(b.height),
        posters: r.querySelectorAll('.poster').length,
      };
    }),
  }), PLATE_FITS);
  const pool = await page.evaluate(() =>
    WALL_LISTS.map(c => window.makeTopic(c).title.replace(/^Top 10 /, '')));
  const poolSupply = await page.evaluate(() =>
    WALL_LISTS.map(c => window.supply(window.makeTopic(c))));
  check(poolSupply.every(n => n >= 10),
    `every list in the pool is one the catalog can fill (${poolSupply.join(', ')})`);
  const seenOnWall = new Set();
  let clippedNames = [], shortPosters = [];
  for (let i = 0; i < pool.length; i++) {
    await wallAt(i);
    await page.waitForTimeout(200);
    for (const r of (await wallState()).rows) {
      seenOnWall.add(r.name);
      if (r.clipped) clippedNames.push(r.name);
      if (r.posters !== 20) shortPosters.push(`${r.name} ${r.posters}`);
    }
  }
  check(pool.every(n => seenOnWall.has(n)) && seenOnWall.size === pool.length,
    `every list in the pool reaches the wall (${[...seenOnWall].join(' · ')})`);
  check(clippedNames.length === 0,
    'and none of their names is cut off' + (clippedNames.length ? ` — ${clippedNames.join(', ')}` : ''));
  check(shortPosters.length === 0,
    'and every row carries a full ten, twice'
    + (shortPosters.length ? ` — ${shortPosters.join(', ')}` : ''));
  /* The rotation is what makes the pool bigger than the wall worth anything:
     a second visit has to be a different four, or six lists is just four
     lists with two never shown. */
  await wallAt(0); await page.waitForTimeout(160);
  const firstVisit = (await wallState()).rows.map(r => r.name).join('|');
  await wallAt(1); await page.waitForTimeout(160);
  const secondVisit = (await wallState()).rows.map(r => r.name).join('|');
  check(firstVisit !== secondVisit,
    `a second visit is a different wall (${firstVisit} -> ${secondVisit})`);

  /* ── Hold a poster to reorder, tap to open the list ─────────────────────
     Mischa, 2026-11-18: "rearranging your order should be done by holding and
     dragging the mini posters around... need a persistent 'drag to
     rearrange' tip while also having an easy way to enter a vertical
     arranging mode."

     Three separate promises, so three separate checks: the tip is there and
     says the domain's own word, the drag moves the thing it was given, and
     the two gestures do not collide - a drag must not also open the sheet,
     and a tap must still open it. The collision is the one that actually
     broke in development: the first implementation armed a one-shot click
     suppressor at the end of a drag, and because a drag that ends on another
     slot fires no click at all, the suppressor stayed armed and ate the next
     tap instead. */
  console.log('\n── Hold a poster to reorder ────────────────────');
  const dockSetup = async () => {
    await page.evaluate(() => {
      localStorage.clear();
      document.querySelectorAll('.sheet, .scrim, .coach, .coachscrim, .vault').forEach(n => n.remove());
      S.scene = 'build'; S.seen = true; S.tipDone = true;
      S.tray = [680, 155, 13, 550, 27205]; save(); render();
    });
    await page.waitForTimeout(350);
    await page.evaluate(() => document.querySelectorAll('.coach, .coachscrim').forEach(n => n.remove()));
  };
  const trayNames = () => page.evaluate(() => window.S.tray.map(id => window.byId.get(id).t));
  const holdDrag = async (from, slots) => {
    const box = await page.locator(`.slotmini[data-slot="${from}"]`).boundingBox();
    const step = await page.evaluate(() => window.dockStep());
    const y = box.y + box.height / 2, x0 = box.x + box.width / 2;
    await page.mouse.move(x0, y);
    await page.mouse.down();
    await page.waitForTimeout(300);                  // past the hold threshold
    for (let k = 1; k <= 10; k++) { await page.mouse.move(x0 + step * slots * k / 10, y); await page.waitForTimeout(16); }
    await page.mouse.up();
    await page.waitForTimeout(260);
  };

  await dockSetup();
  check(/hold a poster to reorder/i.test(await page.locator('.dock-top .hint').innerText()),
    `the drag tip is on screen and stays there ("${await page.locator('.dock-top .hint').innerText()}")`);
  check(!(await page.locator('.dock-top .btn').isDisabled()),
    'Arrange opens from two picks, not only from ten');

  const dragWas = await trayNames();
  await holdDrag(0, 2);
  const dragNow = await trayNames();
  check(dragNow[2] === dragWas[0] && dragNow[0] === dragWas[1],
    `holding the first poster and dragging it two along moves it there `
    + `(${dragWas[0]} → position ${dragNow.indexOf(dragWas[0]) + 1})`);
  check(await page.locator('#tenlist').count() === 0,
    'and a drag does not also open the vertical list on top of it');

  await holdDrag(4, -3);
  const dragBack = await trayNames();
  check(dragBack[1] === dragNow[4],
    `and it drags the other way too (${dragNow[4]} → position ${dragBack.indexOf(dragNow[4]) + 1})`);

  await dockSetup();
  // Read the order BEFORE the tap. Reading it twice afterwards and comparing
  // the two compares a value with itself, which is a check that cannot fail.
  const tapWas = await trayNames();
  await page.locator('.slotmini[data-slot="1"]').click();
  await page.waitForTimeout(350);
  check(await page.locator('#tenlist').count() === 1,
    'a tap on a poster still opens the vertical list');
  check((await trayNames()).join('|') === tapWas.join('|'),
    'and a tap never reorders anything by itself');
  await page.evaluate(() => document.querySelectorAll('.sheet, .scrim').forEach(n => n.remove()));

  await dockSetup();
  await page.locator('.dock-top .btn').click();
  await page.waitForTimeout(350);
  check(await page.locator('#tenlist').count() === 1,
    'the Arrange button opens the same vertical list — the non-drag way to reorder');
  await page.evaluate(() => document.querySelectorAll('.sheet, .scrim').forEach(n => n.remove()));

  /* ── What to make next: today, this week, rising ────────────────────────
     Mischa asked for these on 2026-11-18, and the condition he put on them
     when they were deferred was about CADENCE, so that is what is asserted:
     today's changes with the day and this week's with the week, both are
     stable while their period lasts, and the two never offer the same thing.

     Every pick also has to be a list somebody could actually finish, which
     is the oldest rule on this screen - a criteria name promises ten entries
     and the collection has to have them. */
  console.log('\n── What to make next ───────────────────────');
  await page.evaluate(() => {
    localStorage.clear();
    document.querySelectorAll('.sheet, .scrim, .coach, .coachscrim, .vault').forEach(n => n.remove());
    S.seen = true; S.tipDone = true;
    const crime = CAT.filter(f => (f.g || []).includes('Crime') && f.y >= 1990 && f.y <= 1999)
      .sort((a, b) => (b.vc || 0) - (a.vc || 0)).slice(0, 10);
    const t = makeTopic({ genre: 'Crime', decade: 1990 });
    S.done = [{ topicId: t.id, title: t.title, domain: 'movie',
      ranked: crime.map(f => f.id) }];
    S.scene = 'discover'; save(); render();
  });
  await page.waitForTimeout(300);

  const nextPicks = await page.evaluate(() => {
    const t = todaysPick(), w = thisWeeksPick();
    return {
      today: t && { title: t.topic.title, id: t.topic.id, supply: supply(t.topic), why: t.why },
      week: w && { title: w.topic.title, id: w.topic.id, supply: supply(w.topic), why: w.why,
        person: !!(w.topic.director || w.topic.actor) },
      mine: (S.done || []).map(d => d.topicId),
      pool: topicPool().length,
    };
  });
  check(!!nextPicks.today && !!nextPicks.week,
    `a pick for today and one for the week (from a pool of ${nextPicks.pool})`);
  check(nextPicks.today.supply >= 10 && nextPicks.week.supply >= 10,
    `both are lists the collection can actually fill `
    + `(smallest ${Math.min(nextPicks.today.supply, nextPicks.week.supply)})`);
  check(!nextPicks.mine.includes(nextPicks.today.id) && !nextPicks.mine.includes(nextPicks.week.id),
    'and neither suggests a topic you have already made');
  check(nextPicks.today.id !== nextPicks.week.id && !nextPicks.week.person,
    `today and this week are different, and the weekly one is broad rather than a person `
    + `("${nextPicks.today.title}" / "${nextPicks.week.title}")`);
  // The daily reason is read off YOUR lists, so it has to name a real count.
  check(/Because 10 of your picks were crime movies\./.test(nextPicks.today.why),
    `the reason is drawn from your own ten ("${nextPicks.today.why}")`);

  /* Cadence. A pick that moved between two renders of the same screen would
     be a slot machine rather than a suggestion, and one that did not move
     when the day did would not be a daily anything. Both directions. */
  const pickAgain = await page.evaluate(() => {
    render();
    return { today: todaysPick().topic.id, week: thisWeeksPick().topic.id };
  });
  check(pickAgain.today === nextPicks.today.id && pickAgain.week === nextPicks.week.id,
    'a re-render does not reshuffle either pick');
  const pickMoved = await page.evaluate(() => {
    const out = { days: new Set(), weeks: new Set() };
    // Seven consecutive days and four consecutive weeks, through the same
    // code path the screen uses.
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.UTC(2026, 10, 18 + i));
      out.days.add(todaysPick(d).topic.id);
    }
    for (let i = 0; i < 4; i++) {
      const d = new Date(Date.UTC(2026, 10, 18 + i * 7));
      out.weeks.add(thisWeeksPick(d).topic.id);
    }
    return { days: out.days.size, weeks: out.weeks.size };
  });
  check(pickMoved.days >= 5, `seven days give ${pickMoved.days} different topics`);
  check(pickMoved.weeks >= 3, `four weeks give ${pickMoved.weeks} different topics`);

  /* WHERE IT SITS (2026-11-20). The cadence above is Mischa's decision and
     is unchanged. What changed is the place: Today, This week and a row of
     genre chips were the top 62% of a page called "Other Top 10 Lists", in
     three shapes with three kinds of reason. They are now one section AFTER
     the lists, in the same row shape as every other topic. */
  const order = await page.evaluate(() => {
    const secs = [...document.querySelectorAll('.bsec')];
    const ids = secs.map(x => x.getAttribute('aria-labelledby'));
    const next = document.querySelector('[aria-labelledby="b-next"]');
    const slot = document.querySelector('.today-slot');
    const tRow = slot && slot.querySelector('.trow');
    const firstSec = secs[0];
    const firstList = document.querySelector('.yours, .lrow');
    /* Every topic row on the page: where its count sits relative to its
       name. The count used to sit at the right edge on short names and drop
       under long ones, so it moved from row to row. */
    const drift = [...document.querySelectorAll('.trow')].map(r => {
      const n = r.querySelector('.tname').getBoundingClientRect();
      const c = r.querySelector('.tcount').getBoundingClientRect();
      return { name: r.querySelector('.tname').textContent.trim(), dx: Math.round(c.left - n.left),
        below: c.top >= n.bottom - 1 };
    });
    return { ids, drift,
      today: tRow && { eb: tRow.querySelector('.teyebrow').textContent.trim(),
        name: tRow.querySelector('.tname').textContent.trim(),
        why: (tRow.querySelector('.why') || {}).textContent || '',
        h: Math.round(tRow.getBoundingClientRect().height),
        beforeLists: !!firstSec && !!(slot.compareDocumentPosition(firstSec) & Node.DOCUMENT_POSITION_FOLLOWING) },
      firstListTop: firstList ? Math.round(firstList.getBoundingClientRect().top + scrollY) : -1,
      rows: next ? [...next.querySelectorAll('.trow')].map(r => ({
        eb: (r.querySelector('.teyebrow') || {}).textContent || '',
        name: r.querySelector('.tname').textContent.trim(),
        count: r.querySelector('.tcount').textContent.trim(),
        why: (r.querySelector('.why') || {}).textContent || '',
        crit: JSON.parse(r.dataset.topicpage) })) : [],
      because: (next && next.querySelector('.because') || {}).textContent || '' };
  });
  /* THE STATE THE OLD SWEEP NEVER SAW. The jargon sweep only looked at
     Browse with NO finished lists, where the relation sentence cannot exist —
     which is how "You and the crowd agree on 10 of 10" reached a reader with
     a green suite behind it. Here you have made Crime of the 90s, two lists
     on it are on screen, and both relation sentences are live. */
  await noJargon('Browse, with a list of your own');
  /* Since 2026-12-02 neither kind carries a sentence: a comparison row is one
     line, and its meta is one phrase for a person and a ranking alike, so a
     rule is still never given a mind ("You and the crowd agree"). */
  const onMine = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-labelledby="b-yours"] .lrow')].map(r => ({
      src: r.dataset.src, line: (r.querySelector('.lline') || {}).textContent || '',
      count: (r.querySelector('.lcount') || {}).textContent || '', text: r.innerText })));
  const ruleLines = onMine.filter(l => l.src === 'rule'), personLines = onMine.filter(l => l.src === 'person');
  check(ruleLines.length >= 1 && personLines.length >= 1,
    `your own topic carries both a person and a ranking to compare against (${personLines.length} + ${ruleLines.length})`);
  check(onMine.every(l => /^(\d|10) of 10 in common$/.test(l.count.trim()) && l.line === ''
                          && !/agree|in it\./i.test(l.text)),
    `a person and a ranking say how much they share in one phrase, and no sentence `
    + `("${personLines[0] && personLines[0].count}" / "${ruleLines[0] && ruleLines[0].count}")`);
  const firstList = order.ids.findIndex(i => i === 'b-yours' || i === 'b-more');
  check(firstList === 0 && order.ids.indexOf('b-next') > firstList,
    `the page opens on lists, and what to make comes after them (${order.ids.join(' \u2192 ')})`);
  /* TODAY IS BACK ON TOP, AS ONE SLIM ROW (2026-11-21, Mischa, from the
     review: "Back on top, as one slim row"). The daily reason to open the app
     was below every list after the 11-20 rework; it now sits above them, small
     enough that your lists still start on the first screen. */
  check(!!order.today && order.today.beforeLists && order.today.eb === 'Today'
    && order.today.name === nextPicks.today.title,
    `Today sits above the lists, the same topic as before ("${order.today && order.today.name}")`);
  check(order.today.why === nextPicks.today.why, 'carrying its reason, word for word');
  check(order.today.h <= 96, `as one slim row (${order.today.h}px tall)`);
  check(order.firstListTop > 0 && order.firstListTop < 659,
    `and your first list still starts on the first screen (${order.firstListTop}px down a 659px screen)`);
  check(!order.rows.some(r => r.eb === 'Today'), 'and it is not offered twice on one page');
  check(order.rows[0] && order.rows[0].eb === 'This week' && order.rows[0].name === nextPicks.week.title,
    'This week leads What to make next');
  /* Its reason (Mischa: "Animated 2010 doesn't have a context statement").
     Read off your picks like Today's, or the size of the topic with none. */
  check(!!nextPicks.week.why && order.rows[0].why === nextPicks.week.why
    && /^(\d+ films you have ranked are in it|1 film you have ranked is in it|\d[\d,]*\+? to choose from)\.$/.test(nextPicks.week.why),
    `and says why, like Today does ("${order.rows[0] && order.rows[0].why}")`);
  /* "Be the first jumps around" (Mischa). The count is first on the line
     under the name on EVERY topic row, short name or long. */
  const drifted = order.drift.filter(d => d.dx !== 0 || !d.below);
  check(order.drift.length >= 4 && drifted.length === 0,
    `the count sits in the same place on all ${order.drift.length} topic rows`
    + (drifted.length ? ` — not on ${drifted.length}, e.g. "${drifted[0].name}" (${drifted[0].dx}px over)` : ''));

  /* TOPICS LIKE THE ONE YOU MADE. The heading names the list, and every
     topic under it has to earn its place from that list's own picks — the
     same evidence Today uses — not from a name that merely sounds related. */
  const like = order.rows.slice(1);
  check(/^Because of your Top 10 Crime Movies of the 90s$/.test(order.because.trim()),
    `the reason names the list it comes from ("${order.because.trim()}")`);
  const likeCheck = await page.evaluate(rows => {
    const d = S.done[S.done.length - 1];
    const picks = d.ranked.map(id => byId.get(id));
    const mine = new Set(S.done.map(x => x.topicId));
    return rows.map(r => { const t = makeTopic(r.crit);
      return { name: r.name, hit: picks.filter(f => inTopic(f, t)).length,
        why: r.why, made: mine.has(t.id), fill: supply(t), count: r.count, lists: listsOnTopic(t.id) }; });
  }, like);
  check(likeCheck.length >= 3, `${likeCheck.length} topics like it (${likeCheck.map(x => x.name.replace(/^Top 10 /, '')).join(' / ')})`);
  check(likeCheck.every(x => x.hit >= 3 && !x.made && x.fill >= 10),
    `each holds at least three of your picks, is not yours, and can be filled (fewest ${Math.min(...likeCheck.map(x => x.hit))})`);
  check(likeCheck.every(x => x.why === (x.hit === 10 ? 'All 10 of yours are in it.' : `${x.hit} of your 10 are in it.`)),
    'and says exactly how many — the count on screen is the count in the data');
  check(likeCheck.every(x => x.count === (x.lists === 0 ? 'Be the first' : x.lists === 1 ? '1 Top 10' : `${x.lists} Top 10s`)),
    `the one number on each is the real number of lists on it ("${likeCheck[0].count}")`);

  // And the offer still ends in building the topic it offered — through the
  // topic page now, which is the browse gesture every topic on Browse makes.
  await page.locator('.today-slot .trow').click();
  await page.waitForTimeout(300);
  check(await page.evaluate(() => S.scene) === 'topic',
    'tapping Today opens its topic, like every topic on this page');
  await page.locator('.endbar .btn').click();
  await page.waitForTimeout(350);
  check(await page.evaluate(() => window.S.scene) === 'build',
    'and Make yours there goes to the build screen');
  check(await page.evaluate(() => window.S.topic.title) === nextPicks.today.title,
    `building the topic that was offered ("${nextPicks.today.title}")`);
  await page.evaluate(() => { S.scene = 'discover'; save(); render(); });
  await page.waitForTimeout(250);

  /* ── Your lists, compared (2026-11-20, Mischa) ────────────────────────────
     "Topics seem like lists. Shouldn't we just clearly say these are your
     lists and show some related lists that other users made related to yours
     and your picks where they disagree?"

     Three lists seeded so every branch is live: Crime of the 90s as a person
     would make it (others disagree with it), Animated of the 2000s as the
     most-rated ten (close to the ranking on it), and Westerns, which nobody
     else has made. Every number on screen is checked against the data. */
  console.log('\n── Your lists, compared ─────────────────────────');
  await page.evaluate(() => {
    localStorage.clear();
    document.querySelectorAll('.sheet, .scrim, .coach, .coachscrim, .vault').forEach(n => n.remove());
    S.seen = true; S.tipDone = true; S.tray = [];
    const make = (crit, spread) => {
      const t = makeTopic(crit);
      const pool = CAT.filter(f => inTopic(f, t)).sort((a, b) => (b.vc || 0) - (a.vc || 0)).slice(0, 24);
      const ten = (spread ? [0, 3, 1, 6, 9, 4, 13, 17, 11, 21] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).map(i => pool[i]);
      return { topicId: t.id, title: listName(ten, t), domain: t.domain, ranked: ten.map(f => f.id) };
    };
    S.done = [make({ genre: 'Crime', decade: 1990 }, true), make({ genre: 'Animation', decade: 2000 }, false),
              make({ genre: 'Western' }, false)];
    S.tab = 'browse'; S.scene = 'discover'; save(); render();
  });
  await page.waitForTimeout(350);

  const ylc = await page.evaluate(() => {
    const sec = document.querySelector('[aria-labelledby="b-yours"]');
    return {
      first: document.querySelector('.bsec').getAttribute('aria-labelledby'),
      heading: sec && sec.querySelector('.section-h').textContent.trim(),
      blocks: sec ? [...sec.querySelectorAll('.cmp')].map(c => {
        const y = c.querySelector('.yours'), kids = [...c.children];
        const keys = [...c.querySelectorAll('.dimkey')];
        const firstRow = c.querySelector('.lrow.vs');
        return {
          mine: y.dataset.mine, name: y.querySelector('.lname').textContent.trim(),
          said: y.querySelector('.lwho b').textContent.trim(),
          filled: getComputedStyle(y.querySelector('.src-mark.you')).backgroundColor,
          alone: (c.querySelector('.alone') || {}).textContent || '',
          keys: keys.map(k => k.textContent.trim()),
          keyPlace: keys.length === 1 && kids.indexOf(keys[0]) === kids.indexOf(y) + 1
            && !!firstRow && kids.indexOf(keys[0]) === kids.indexOf(firstRow) - 1,
          rows: [...c.querySelectorAll('.lrow.vs')].map(r => {
            const head = r.querySelector('.lhead'), who = r.querySelector('.lwho b');
            const count = r.querySelector('.lcount');
            const px = el => parseFloat(getComputedStyle(el).fontSize);
            return {
              id: r.dataset.other, label: r.getAttribute('aria-label') || '', text: r.innerText,
              firstIsWho: r.firstElementChild === head && head.querySelector('.lwho') !== null,
              names: r.querySelectorAll('.lname').length,
              whoPx: px(who), countPx: px(count), count: count.textContent.trim(),
              oneLine: count.getBoundingClientRect().left >= who.getBoundingClientRect().right
                && count.getBoundingClientRect().top < who.getBoundingClientRect().bottom,
              films: [...r.querySelectorAll('.tengrid .mini')].map(m => ({
                id: Number(m.dataset.film), shared: m.classList.contains('shared'),
                dim: parseFloat(getComputedStyle(m.querySelector('img')).opacity),
                plate: parseFloat(getComputedStyle(m).opacity),
                rank: parseFloat(getComputedStyle(m.querySelector('b')).opacity),
                check: !!m.querySelector('.also') })),
            };
          }),
        };
      }) : [],
      everyList: [...document.querySelectorAll('.lrow')].map(r => r.dataset.other),
      keysOnPage: document.querySelectorAll('.dimkey').length,
      keysInRows: document.querySelectorAll('.lrow .dimkey, .yours .dimkey').length,
      retired: document.querySelectorAll('#app .diff, #app .split, #app .plus, #app .lrole').length,
      text: document.body.innerText,
    };
  });
  /* TEN POSTERS, FIVE AND FIVE (2026-12-02, Mischa: "Why are we listing 7 on
     the first line and 3 on the next, it looks uneven. Why not 5 and 5 and
     make the posters bigger to be able to see them?").

     Measured as LAYOUT, not as a class. Every ten on Browse - yours, theirs
     and in More Top 10s - is ten posters in exactly two rows of five, every
     poster the same width, the five filling the row edge to edge, at 2:3.
     Without artwork (CI's world) a broken image has no natural size, so a
     poster sized by its image collapses rather than balloons; sizing comes
     from the grid and aspect-ratio, and that is what is checked. The
     2026-11-20 fault - a strip whose posters drew at their natural 370px
     because the rule was scoped to one container - fails "two rows of five"
     as surely as 7 + 3 does. Measured at a 393pt phone: 40px before. */
  const tens = await page.evaluate(() => [...document.querySelectorAll('#app .tengrid')].map(g => {
    const kids = [...g.children], gb = g.getBoundingClientRect();
    const box = g.parentElement, bs = getComputedStyle(box), bb = box.getBoundingClientRect();
    const inner = { left: bb.left + parseFloat(bs.paddingLeft) + parseFloat(bs.borderLeftWidth),
                    right: bb.right - parseFloat(bs.paddingRight) - parseFloat(bs.borderRightWidth) };
    const rects = kids.map(k => k.getBoundingClientRect());
    const rows = [...new Set(rects.map(r => Math.round(r.top)))];
    return { n: kids.length, minis: g.querySelectorAll(':scope > .mini').length,
      perRow: rows.map(t => rects.filter(r => Math.round(r.top) === t).length),
      widths: rects.map(r => r.width), ratio: rects.map(r => r.height / r.width),
      fills: Math.abs(rects[0].left - inner.left) <= 1 && Math.abs(rects[4].right - inner.right) <= 1
        && Math.abs(gb.width - (inner.right - inner.left)) <= 1,
      where: g.closest('.yours') ? 'yours' : g.closest('.lrow.vs') ? 'theirs' : 'more' };
  }));
  const allW = tens.flatMap(t => t.widths);
  const tenBad = tens.filter(t => t.n !== 10 || t.minis !== 10 || t.perRow.join('+') !== '5+5' || !t.fills
    || Math.max(...t.widths) - Math.min(...t.widths) > 0.5 || t.ratio.some(r => Math.abs(r - 1.5) > 0.03));
  check(tens.length >= 6 && ['yours', 'theirs', 'more'].every(w => tens.some(t => t.where === w))
        && tenBad.length === 0 && Math.min(...allW) >= 52,
    `every ten on Browse is five and five, filling the column — yours, theirs and in More Top 10s `
    + `(${tens.length} tens, posters ${Math.min(...allW).toFixed(1)}px wide at a ${await page.evaluate(() => innerWidth)}pt phone, from 40)`
    + (tenBad.length ? ` — ${tenBad.length} are not, e.g. ${tenBad[0].where}: ${tenBad[0].perRow.join('+')}` : ''));
  const strayMinis = await page.evaluate(() =>
    [...document.querySelectorAll('#app .mini')].filter(m => !m.closest('.tengrid')).length);
  check(strayMinis === 0, `and no poster on Browse sits outside a ten (${strayMinis} do)`);
  check(ylc.first === 'b-yours' && ylc.heading === 'Your Top 10s, compared',
    `the page opens on your lists, said plainly ("${ylc.heading}")`);
  check(ylc.blocks.length === 3 && ylc.blocks.every(b => b.said === 'Your Top 10'),
    `each of your three lists is an anchor, labelled Your Top 10 (${ylc.blocks.map(b => b.name.replace(/^Top 10 /, '')).join(' / ')})`);
  check(ylc.blocks.every(b => b.filled !== 'rgba(0, 0, 0, 0)'),
    'with a filled mark — a third shape, so yours is never read as one more list in the feed');
  check(ylc.blocks[ylc.blocks.length - 1].rows.length === 0
        && ylc.blocks.slice(0, -1).every(b => b.rows.length > 0),
    'lists somebody else has also made come first; the one nobody has comes last');
  check(/^Nobody else has made a Top 10 for this list yet\.$/.test(ylc.blocks[2].alone.trim()),
    `and says so rather than showing an empty box ("${ylc.blocks[2].alone.trim()}")`);

  /* THE TITLE OF A ROW IS WHATEVER TELLS THE ROWS APART (2026-12-02). Under
     one of your Top 10s every row is for the same list, so the list's name is
     said ONCE, as the group's heading, and each row leads with who made it:
     the who line is the row's first thing, nothing in the row repeats the
     list's name, and who is set larger than the meta beside it. */
  const ylRows = ylc.blocks.flatMap(b => b.rows.map(r => ({ ...r, list: b.name })));
  check(ylRows.length >= 3 && ylRows.every(r => r.firstIsWho && r.names === 0 && !r.text.includes(r.list)
                                           && r.whoPx >= r.countPx * 1.15),
    `under your Top 10 the list's name is the group's heading, said once, and each row leads with who `
    + `(${ylRows.length} rows; who ${ylRows[0] && ylRows[0].whoPx}px over a ${ylRows[0] && ylRows[0].countPx}px meta)`);
  check(ylRows.every(r => r.oneLine),
    'and who and "N of 10 in common" share one line');

  /* THE ARGUMENT, CHECKED AGAINST THE DATA. Every row shows their whole ten
     in their order; the posters dimmed are exactly the ones also in your Top
     10, no more and no fewer; the count beside who is that number; and
     VoiceOver hears the same fact the dimming shows, poster by poster. */
  const ylTruth = await page.evaluate(blocks => blocks.map(b => {
    const d = S.done.find(x => x.topicId === b.mine), mine = new Set(d.ranked);
    return b.rows.map(r => {
      const src = SOURCES.find(x => x.id === r.id), t = theirTen(src);
      return { onTopic: src.topic.id === d.topicId, ids: t.ranked.map(f => f.id),
        shared: t.ranked.filter(f => mine.has(f.id)).map(f => f.id),
        spoken: t.ranked.map((f, i) => `${i + 1}, ${f.t}${mine.has(f.id) ? ', also in yours' : ''}`).join('. ') + '.',
        r };
    });
  }), ylc.blocks);
  const ylAll = ylTruth.flat();
  check(ylAll.length >= 3 && ylAll.every(x => x.onTopic),
    `every Top 10 under one of yours is for that same list (${ylAll.length} compared)`);
  check(ylAll.every(x => JSON.stringify(x.r.films.map(f => f.id)) === JSON.stringify(x.ids)),
    'each shows their whole ten, in their order');
  check(ylAll.every(x => JSON.stringify(x.r.films.filter(f => f.shared).map(f => f.id)) === JSON.stringify(x.shared)),
    `the dimmed posters are exactly the ones also in your Top 10 (${ylAll.map(x => x.shared.length).join(', ')} shared)`);
  check(ylAll.every(x => x.r.count === `${x.shared.length} of 10 in common`),
    `and the count beside who is that number ("${ylAll.map(x => x.r.count).join('", "')}")`);
  check(ylAll.every(x => x.r.films.every(f => f.shared
      ? (f.dim <= 0.5 && f.check && f.rank === 1 && f.plate === 1)
      : (f.dim === 1 && !f.check))),
    `a shared poster is dimmed (${(ylAll.flatMap(x => x.r.films).find(f => f.shared) || {}).dim}) and checked, `
    + 'its rank still at full strength; the rest are untouched');
  check(ylAll.every(x => x.r.label.endsWith(' ' + x.spoken)),
    `VoiceOver names every poster in order, and each dimmed one as also in yours `
    + `("…${(ylAll.find(x => x.shared.length) || ylAll[0]).r.label.split('. ').slice(2, 4).join('. ')}…")`);
  check(ylAll.some(x => x.shared.length > 0 && x.shared.length < 10) && ylAll.some(x => x.shared.length === 10),
    'and the seed puts a partial overlap and a full one on screen, so none of this passes on an empty set');

  /* THE KEY, ONCE PER GROUP, IN MISCHA'S WORDS ("'dimmed: also in yours' is
     confusing wording, why not ... 'Dimmed posters are in your Top 10 too'").
     Between your Top 10 and its first comparison; never inside a row, never
     repeated on every row, and absent where there is nothing dimmed. */
  const withRows = ylc.blocks.filter(b => b.rows.length);
  check(withRows.length >= 2 && withRows.every(b => b.keys.length === 1
          && b.keys[0] === 'Dimmed posters are in your Top 10 too.' && b.keyPlace)
        && ylc.blocks.filter(b => !b.rows.length).every(b => b.keys.length === 0)
        && ylc.keysOnPage === withRows.length && ylc.keysInRows === 0,
    `the key is said once per group, above its first comparison ("${withRows[0] && withRows[0].keys[0]}", `
    + `${ylc.keysOnPage} on the page for ${withRows.length} groups)`);

  /* What the row used to carry, gone with it: the sentence, the "Not in
     yours" strip and the "Biggest split" line. */
  check(ylc.retired === 0 && !/Not in yours|Biggest split|agree on|also in yours/i.test(ylc.text),
    'and the sentence, "Not in yours" and "Biggest split" are gone from Browse');

  /* THE COUNT NEVER MOVES (2026-11-21, held for the new row). Every row puts
     "N of 10 in common" in the same place - at the right edge of the who
     line, centred on it - whether who is "Mischa" or "Most popular by Top
     Ten". When the text is too large for one line, every row's count moves
     under its name together, and is then flush with the name. Measured at
     the default size and at two accessibility sizes. */
  for (const root of [0, 24, 32]) {
    const pos = await page.evaluate(px => {
      if (px) document.documentElement.style.fontSize = px + 'px';
      const out = [...document.querySelectorAll('.lrow.vs')].map(r => {
        const c = r.querySelector('.lcount').getBoundingClientRect(), h = r.querySelector('.lhead').getBoundingClientRect();
        const w = r.querySelector('.lwho b').getBoundingClientRect(), rb = r.getBoundingClientRect();
        const pr = parseFloat(getComputedStyle(r).paddingRight);
        return { below: c.top >= w.bottom - 1, right: Math.round(rb.right - pr - c.right),
          mid: Math.round((c.top + c.bottom) / 2 - (h.top + h.bottom) / 2), dx: Math.round(c.left - w.left),
          who: r.querySelector('.lwho b').textContent.trim() };
      });
      document.documentElement.style.fontSize = '';
      return out;
    }, root);
    const mode = new Set(pos.map(p => p.below));
    const still = mode.size === 1 && (pos[0].below
      ? pos.every(p => p.dx === 0)
      : pos.every(p => p.right === 0 && Math.abs(p.mid) <= 1));
    check(pos.length >= 3 && still && (root === 0 ? !pos[0].below : pos[0].below),
      `the count sits in the same place on all ${pos.length} comparison rows at `
      + `${root ? root + 'px' : 'the default'} root text — ${pos[0].below ? 'under the name, flush with it' : 'at the right edge of the who line'}`
      + (still ? '' : ` — not: ${JSON.stringify(pos.map(p => [p.who, p.below, p.right, p.mid, p.dx]))}`));
  }

  await noGenreDirectory('Browse, with three Top 10s of your own');
  await noJargon('Browse, with your Top 10s compared');
  const ylSources = await page.evaluate(() => SOURCES.map(s => s.id));
  check(ylSources.every(id => ylc.everyList.filter(x => x === id).length === 1)
        && ylc.everyList.length === ylSources.length,
    `every list on Browse appears exactly once — compared under yours, or in More lists (${ylc.everyList.length})`);

  // The anchor is the way into your own list, and that page shows the same
  // comparison, not a promise to "read it and see where you disagree".
  await page.locator('[aria-labelledby="b-yours"] .yours').first().click();
  await page.waitForTimeout(300);
  const ylMine = await page.evaluate(() => ({
    scene: S.scene, mine: S.mine,
    heads: [...document.querySelectorAll('.section-h')].map(h => h.textContent.trim()),
    vs: document.querySelectorAll('.lrow.vs').length,
    keys: [...document.querySelectorAll('.dimkey')].map(k => k.textContent.trim()),
    keyFirst: (() => { const k = document.querySelector('.dimkey'), r = document.querySelector('.lrow.vs');
      return !!k && !!r && !!(k.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING); })(),
    text: document.body.innerText }));
  check(ylMine.scene === 'mine' && ylMine.mine === ylc.blocks[0].mine,
    'tapping your list opens your list');
  check(ylMine.heads.includes('Where others disagree') && ylMine.vs === ylc.blocks[0].rows.length,
    `and it shows the same comparison rows (${ylMine.vs})`);
  check(ylMine.keys.length === 1 && ylMine.keys[0] === 'Dimmed posters are in your Top 10 too.' && ylMine.keyFirst,
    `with the same key, once, above them (${ylMine.keys.length})`);
  check(!/on this topic on this|badges? opened/i.test(ylMine.text),
    'without the garbled heading or the retired gate’s "your badge opened" that the old block carried');
  await noJargon('one of your own, with lists to compare');

  console.log('\n\u2500\u2500 A books shelf speaks like one \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  const BOOK_SCREENS = [
    ['browsing', () => { S.scene = 'build'; S.seen = true; S.tipDone = true; S.tray = []; save(); render(); }],
    ['a title page', () => {
      const f = CAT.filter(x => inTopic(x, S.topic)).sort((a, b) => (b.vc || 0) - (a.vc || 0))[0];
      S.title = f.id; S.back = 'build'; S.scene = 'title'; save(); render();
    }],
  ];
  for (const [where, fn] of BOOK_SCREENS) {
    await page.evaluate(() => {
      localStorage.clear();
      document.querySelectorAll('.sheet, .scrim, .vault, .coach, .coachscrim').forEach(n => n.remove());
      S.topic = makeTopic({ domain: 'book' }); save();
    });
    await page.evaluate(fn);
    await page.waitForTimeout(350);
    await page.evaluate(() => {
      document.querySelectorAll('.coach, .coachscrim').forEach(n => n.remove());
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(100);
    const { said, own } = await page.evaluate(DOMAIN_SPEECH);
    const ownSet = new Set(own);
    const bad = said.filter(t => {
      if (!FILM_WORDS.test(t)) return false;
      const low = t.toLowerCase();
      if (ownSet.has(low)) return false;            // a real title or author
      return !own.some(o => o.length > 3 && low.includes(o));
    });
    check(bad.length === 0,
      `${where} a books shelf says nothing only a film shelf would`
      + (bad.length ? ` \u2014 ${bad.length}: ${bad.slice(0, 3).map(t => JSON.stringify(t.slice(0, 40))).join(', ')}` : ''));
  }

  check(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  console.log('\nALL CHECKS PASSED');
  await browser.close();
/* A crash is a FAILURE and has to look like one. This read `console.error`
   of the bare message, so a run that died two checks from the end printed
   no line matching FAILED, no line matching ALL CHECKS PASSED, and - piped
   through a filter, where the exit status is the filter's - looked exactly
   like a clean run. It cost a round trip. The prefix makes any grep that
   looks for failures find it, and the stack names the line. */
})().catch(e => {
  console.error('\nFAILED: the suite crashed before reaching the end \u2014 ' + e.message);
  if (e.stack) console.error(e.stack.split('\n').slice(1, 4).join('\n'));
  process.exit(1);
});
