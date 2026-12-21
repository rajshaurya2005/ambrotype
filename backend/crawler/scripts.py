READINESS_OBSERVER_JS = r"""
(() => {
    if (window.__spReadiness) return;
    try {
        const now = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const state = {
            inflight: 0,
            lastNetworkStartMs: 0,
            lastNetworkEndMs: 0,
            lastMutationMs: now(),
            fontsReady: !document.fonts,
        };

        Object.defineProperty(window, '__spReadiness', {
            value: state,
            writable: false,
            enumerable: false,
            configurable: false,
        });

        if (document.fonts && typeof document.fonts.ready?.then === 'function') {
            document.fonts.ready.then(
                () => { state.fontsReady = true; },
                () => { state.fontsReady = true; }
            );
        }

        if (typeof MutationObserver === 'function') {
            const mo = new MutationObserver(() => {
                state.lastMutationMs = now();
            });
            mo.observe(document, {
                childList: true,
                subtree: true,
                characterData: true,
            });
        }

        const markStart = () => {
            state.inflight += 1;
            state.lastNetworkStartMs = now();
        };
        const markEnd = () => {
            state.inflight = Math.max(0, state.inflight - 1);
            state.lastNetworkEndMs = now();
        };

        if (typeof window.fetch === 'function') {
            const origFetch = window.fetch;
            window.fetch = function(...args) {
                markStart();
                let res;
                try {
                    res = origFetch.apply(this, args);
                } catch (err) {
                    markEnd();
                    throw err;
                }
                if (res && typeof res.then === 'function') {
                    return res.then(
                        (v) => { markEnd(); return v; },
                        (e) => { markEnd(); throw e; }
                    );
                }
                markEnd();
                return res;
            };
        }

        if (typeof XMLHttpRequest === 'function' && XMLHttpRequest.prototype) {
            const origSend = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.send = function(...args) {
                let done = false;
                const finish = () => {
                    if (done) return;
                    done = true;
                    markEnd();
                };
                markStart();
                try {
                    this.addEventListener('loadend', finish, { once: true });
                    return origSend.apply(this, args);
                } catch (err) {
                    finish();
                    throw err;
                }
            };
        }
    } catch (_) {}
})();
"""

READINESS_PROBE_JS = r"""
const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
const href = String((typeof location !== 'undefined' && location.href) ? location.href : '');
const lowerHref = href.toLowerCase();
const isChromeError =
    lowerHref.startsWith('chrome-error://') ||
    lowerHref.startsWith('data:text/html,chromewebdata') ||
    lowerHref.startsWith('chrome://');

let responseStatus = 0;
try {
    const navEntries = performance.getEntriesByType('navigation');
    if (navEntries && navEntries.length > 0 && typeof navEntries[0].responseStatus === 'number') {
        responseStatus = navEntries[0].responseStatus;
    }
} catch (_) {}

let errorText = '';
if (isChromeError) {
    try {
        const codeEl = document.querySelector('.error-code, #error-code');
        if (codeEl && codeEl.textContent) {
            errorText = codeEl.textContent.trim().slice(0, 120);
        }
        if (!errorText && document.body && document.body.innerText) {
            const firstLine = document.body.innerText.split('\n').map(s => s.trim()).find(Boolean);
            if (firstLine) errorText = firstLine.slice(0, 120);
        }
    } catch (_) {}
}

let hasContent = false;
let pendingMedia = false;

const isElementVisible = (el) => {
    try {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
    } catch (_) {
        return false;
    }
};

try {
    if (document.body) {
        const text = (document.body.innerText || '').trim();
        if (text.length > 0) {
            hasContent = true;
        }
    }
    const imgs = document.querySelectorAll('img');
    for (let i = 0; i < imgs.length; i++) {
        const img = imgs[i];
        const hasSrc = Boolean(
            img.getAttribute('src') || img.currentSrc || img.getAttribute('srcset') ||
            (img.dataset && (img.dataset.src || img.dataset.srcset))
        );
        if (!hasSrc) continue;
        if (img.complete && img.naturalWidth > 0 && isElementVisible(img)) {
            hasContent = true;
        } else if (!img.complete) {
            const style = window.getComputedStyle(img);
            if (style.display !== 'none' && style.visibility !== 'hidden') {
                pendingMedia = true;
            }
        }
    }
    if (!hasContent) {
        const mediaEls = document.querySelectorAll('svg, canvas, video, iframe, embed, object');
        for (let i = 0; i < mediaEls.length; i++) {
            if (isElementVisible(mediaEls[i])) {
                hasContent = true;
                break;
            }
        }
    }
    if (!hasContent && document.body) {
        const all = document.body.querySelectorAll('*');
        const limit = Math.min(all.length, 250);
        for (let i = 0; i < limit; i++) {
            const el = all[i];
            if (!isElementVisible(el)) continue;
            const bg = window.getComputedStyle(el).backgroundImage;
            if (bg && bg !== 'none') {
                hasContent = true;
                break;
            }
        }
    }
} catch (_) {}

const state = window.__spReadiness || null;
const inflight = state ? Math.max(0, Number(state.inflight || 0)) : 0;
const sinceLastMutationMs = state ? Math.max(0, now - state.lastMutationMs) : now;
const sinceLastNetworkStartMs = state
    ? (state.lastNetworkStartMs > 0 ? Math.max(0, now - state.lastNetworkStartMs) : now)
    : now;
const sinceLastNetworkEndMs = state
    ? (state.lastNetworkEndMs > 0 ? Math.max(0, now - state.lastNetworkEndMs) : now)
    : now;
let fontsReady = true;
try {
    if (document.fonts) {
        fontsReady = Boolean((state && state.fontsReady) || document.fonts.status === 'loaded');
    }
} catch (_) {
    fontsReady = true;
}

return {
    href,
    readyState: String(document.readyState || ''),
    responseStatus,
    isChromeError,
    errorText,
    hasContent,
    pendingMedia,
    inflight,
    sinceLastMutationMs,
    sinceLastNetworkStartMs,
    sinceLastNetworkEndMs,
    fontsReady,
    hasProbe: Boolean(state),
    pageAgeMs: now,
};
"""

PROMOTE_LAZY_IMAGES_JS = r"""
document.querySelectorAll('picture source[data-srcset]').forEach(source => {
    const val = source.getAttribute('data-srcset');
    if (val && source.getAttribute('srcset') !== val) {
        source.srcset = val;
    }
});
document.querySelectorAll('img').forEach(img => {
    img.loading = 'eager';
    if (img.dataset && img.dataset.src && img.getAttribute('src') !== img.dataset.src) {
        img.src = img.dataset.src;
    }
    if (img.dataset && img.dataset.srcset && img.getAttribute('srcset') !== img.dataset.srcset) {
        img.srcset = img.dataset.srcset;
    }
});
"""

CHECK_IMAGES_READY_JS = r"""
const imgs = document.querySelectorAll('img');
let pending = 0;
let decoding = 0;
for (let i = 0; i < imgs.length; i++) {
    const img = imgs[i];
    const hasSrc = Boolean(img.getAttribute('src') || img.currentSrc || img.getAttribute('srcset'));
    if (!hasSrc) continue;
    let style;
    try {
        style = window.getComputedStyle(img);
    } catch (_) {
        continue;
    }
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    if (!img.complete) {
        pending += 1;
        continue;
    }
    if (img.naturalWidth > 0 && typeof img.decode === 'function' && !img.__spDecodeDone) {
        if (!img.__spDecodeStarted) {
            img.__spDecodeStarted = true;
            img.decode().then(
                () => { img.__spDecodeDone = true; },
                () => { img.__spDecodeDone = true; }
            );
        }
        decoding += 1;
    }
}
return { pending, decoding };
"""

INSTANT_ANIMATION_CSS_JS = r"""
if (document.head && !document.getElementById('__sp-no-anim')) {
    const style = document.createElement('style');
    style.id = '__sp-no-anim';
    style.textContent = `
        * {
            animation-duration: 0.001s !important;
            animation-delay: 0s !important;
            transition-duration: 0.001s !important;
            transition-delay: 0s !important;
        }
    `;
    document.head.appendChild(style);
}
"""

FLATTEN_FIXED_STICKY_JS = r"""
document.querySelectorAll('*').forEach(el => {
    const style = window.getComputedStyle(el);
    if (style.position === 'fixed' || style.position === 'sticky') {
        el.style.position = 'static';
    }
});
"""
