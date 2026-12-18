
// ThemeBeautifire - safer, namespaced, production-ready
(function () {
  const NS = "themebuilder"; // namespace prefix for storage & IDs
  const STORAGE = {
    themeCSS: `${NS}_themeCSS`,
    userTheme: `userTheme`,
    selectedTheme: `${NS}_selectedTheme`,
    agn: `agn`
  };
 
  try { localStorage.setItem(STORAGE.agn, agn); } catch (e) { /* ignore storage failures */ }

  // ---- Utilities ----
  function log(...args) { /*toggle console debug here*/ console.debug("[ThemeBeautifire]", ...args); }
  function safeJsonParse(s) { try { return JSON.parse(s); } catch (e) { return null; } }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
  // ---- Fetch/apply remote CSS JSON ----
  async function applyCSSFile() {

    const url = (() => {
      try { return decodeBase64Utf8(remoteEncoded || remoteEncoded === undefined ? remoteEncoded : remoteEncoded); } catch (e) { return atob(remoteEncoded); }
    })();

    // fallback: try decode remoteEncoded directly
    let decodedUrl;
    try { decodedUrl = decodeBase64Utf8(remoteEncoded); } catch (_) { decodedUrl = null; }
    const finalUrl = decodedUrl || (function () { try { return atob(remoteEncoded); } catch (e) { return null; } })();
    if (!finalUrl) {
      console.error("[ThemeBeautifire] invalid remote URL");
      return;
    }

    const cachedCSS = localStorage.getItem(STORAGE.themeCSS);
    if (cachedCSS) {
      const text = decodeBase64Utf8(cachedCSS);
      if (text) injectCSS(text);
    }

    try {
      const res = await fetch(finalUrl, { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const css = json.css || "";
      const themeData = json.themeData || {};
      const selectedtheme = json.selectedTheme || "";
      if (themeData && themeData["--custom-logo-url"]) {
        changeFavicon(themeData["--custom-logo-url"]);
      } else {
        changeFavicon('');
      }

      const cssText = decodeBase64Utf8(css);
      try { localStorage.setItem(STORAGE.themeCSS, css); } catch (e) { /* ignore storage quota */ }
      try { localStorage.setItem(STORAGE.selectedTheme, selectedtheme); } catch (e) { /* ignore */ }
      if (!cachedCSS && cssText) injectCSS(cssText);

      // merge theme data safely
      applySidebarLogoFromTheme();
      const savedRaw = localStorage.getItem(STORAGE.userTheme);
      const saved = safeJsonParse(savedRaw) || {};
      const merged = { ...(saved.themeData || {}), ...themeData };
      injectThemeData(merged);

      // restore UI changes
      restoreHiddenMenus();
      applyHiddenMenus();
      log("Theme applied from remote");
    } catch (err) {
      console.error("[ThemeBeautifire] Failed to fetch theme:", err);
    }
  }
/**
 * Update Sidebar Logo from CSS Variable
 * Reads: --agency-logo-url (raw URL)
 * Fallback: --agency-logo (url("..."))
 */
function applySidebarLogoFromTheme() {
    try {
        const root = document.documentElement;
        const img = document.querySelector(".agency-logo");
        if (!img) return;

        // First check --agency-logo-url (raw clean URL)
        let url = getComputedStyle(root)
            .getPropertyValue("--agency-logo-url")
            .trim()
            .replace(/^"|"$/g, ""); // remove quotes

        if (!url) {
            // fallback to --agency-logo: url("...")
            let cssUrl = getComputedStyle(root)
                .getPropertyValue("--agency-logo")
                .trim()
                .replace(/^"|"$/g, "");

            const match = cssUrl.match(/url\(['"]?(.*?)['"]?\)/);
            if (match) {
                url = match[1];
            }
        }

        if (!url) return;

        img.src = url;
        img.style.objectFit = "contain";

        // Optional: apply dynamic width & height from vars
        const w = getComputedStyle(root).getPropertyValue("--logo-width").trim();
        const h = getComputedStyle(root).getPropertyValue("--logo-height").trim();
        if (w) img.style.width = w;
        if (h) img.style.height = h;

        console.debug("[ThemeBeautifire] Sidebar logo updated →", url);
    } catch (e) {
        console.error("[ThemeBeautifire] Failed applying sidebar logo", e);
    }
}

  function decodeBase64Utf8(base64) {
    try {
      const binary = atob(base64);
      const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
      const decoder = new TextDecoder("utf-8");
      return decoder.decode(bytes);
    } catch (e) {
      console.warn("[ThemeBeautifire] decodeBase64Utf8 failed:", e);
      return "";
    }
  }

  // ---- DOM/CSS helpers ----
  function injectCSS(cssText) {
    if (!cssText) return;
    const id = `${NS}-css`;
    const old = document.getElementById(id);
    if (old) old.remove();
    const style = document.createElement("style");
    style.id = id;
    style.innerHTML = cssText;
    (document.head || document.getElementsByTagName("head")[0] || document.documentElement).appendChild(style);
    log("Injected CSS");
  }

  function changeFavicon(url) {
    if (!url) return;
    const head = document.head || document.getElementsByTagName('head')[0];
    if (!head) return;
    const existing = head.querySelectorAll("link[rel*='icon']");
    existing.forEach(e => e.remove());
    const link = document.createElement('link');
    link.type = 'image/x-icon';
    link.rel = 'shortcut icon';
    link.href = url;
    head.appendChild(link);
    log("Favicon changed:", url);
  }
  const SUBACCOUNT_ORDER_MAP = {
              "sb_launchpad": "launchpad",
              "sb_dashboard": "dashboard",
              "sb_conversations": "conversations",
              "sb_opportunities": "opportunities",
              "sb_calendars": "calendars",
              "sb_contacts": "contacts",
              "sb_payments": "payments",
              "sb_reporting": "reporting",
              "sb_email-marketing": "marketing",
              "sb_automation": "automation",
              "sb_sites": "sites",
              "sb_app-media": "media-storage",
              "sb_memberships": "memberships",
              "sb_reputation": "reputation",
              "sb_app-marketplace": "app-marketplace",
              "sb_location-mobile-app": "mobile-app"
            };
 (function applySavedSubAccountOrderOnLoad() {
            if (!location.pathname.includes("/location/")) return;

            const saved = JSON.parse(localStorage.getItem("userTheme") || "{}");
            const order = saved.themeData?.["--subMenuOrder"]
                ? JSON.parse(saved.themeData["--subMenuOrder"])
                : [];

            if (!order.length) return;

            // Apply CSS order
            order.forEach((menuId, index) => {
                const cssKey = SUBACCOUNT_ORDER_MAP[menuId];
                if (!cssKey) return;

                document.documentElement.style.setProperty(
                    `--${cssKey}-order`,
                    index
                );
            });
        })();
  function updateElementText(selector, newText, attempt = 1) {
    const el = document.querySelector(selector);
    if (!el && attempt < 20) return setTimeout(() => updateElementText(selector, newText, attempt + 1), 300);
    if (el) el.textContent = newText;
  }
  function stripQuotes(str) {
      if (!str) return str;
      return str.replace(/^"(.*)"$/, "$1");  // remove first+last quote ONLY
  }
  // ---- Theme data injection ----
  function injectThemeData(themeData) {
    if (!themeData || typeof themeData !== "object") return;
    // Save merged version
    const savedRaw = localStorage.getItem(STORAGE.userTheme);
    const saved = safeJsonParse(savedRaw) || {};
    const mergedTheme = { ...(saved.themeData || {}), ...themeData };

    try { localStorage.setItem(STORAGE.userTheme, JSON.stringify({ themeData: mergedTheme })); } catch (e) { /* ignore */ }

    const root = document.documentElement;
    Object.keys(mergedTheme).forEach(key => {
      if (key.startsWith("--") && typeof mergedTheme[key] === "string") {
        try { root.style.setProperty(key, mergedTheme[key]); } catch (e) { /* ignore */ }
      }
    });

    // Optional text updates
  //  if (mergedTheme["--login-button-text"]) {const cleanText = stripQuotes(mergedTheme["--login-button-text"]);updateElementText("button.hl-btn.bg-curious-blue-500", cleanText);}
  //  if (mergedTheme["--login-headline-text"]) {const cleanText = stripQuotes(mergedTheme["--login-headline-text"]);updateElementText("h2.heading2", cleanText);}
  //  if (mergedTheme["--forgetpassword-text"]) {const cleanText = stripQuotes(mergedTheme["--forgetpassword-text"]);updateElementText("#forgot_passowrd_btn", cleanText);}
  }

// ---- Hidden/Locked menus ----

// Function to get current location ID from URL
function getCurrentLocationId() {
  const path = window.location.pathname;
  const parts = path.split('/');
  const locationIndex = parts.indexOf('location');
  if (locationIndex !== -1 && parts.length > locationIndex + 1) {
    return parts[locationIndex + 1];
  }
  return null; // No location ID in URL (agency level)
}
  function restoreHiddenMenus() {
  const savedRaw = localStorage.getItem("userTheme"); // Changed from STORAGE.userTheme
  const saved = JSON.parse(savedRaw) || {}; // Changed from safeJsonParse
  if (!saved.themeData) return;

  const locationId = getCurrentLocationId();
  
  if (locationId) {
    // Location-specific mode - use --hiddenMenus
    if (!saved.themeData["--hiddenMenus"]) return;
    let hiddenMenus;
    try { hiddenMenus = JSON.parse(saved.themeData["--hiddenMenus"]); } catch (e) { console.warn("[ThemeBeautifire] invalid --hiddenMenus"); return; }
    if (!hiddenMenus || typeof hiddenMenus !== "object" || !hiddenMenus[locationId]) return;
    
    Object.keys(hiddenMenus[locationId]).forEach(menuId => {
      const menuEl = document.getElementById(menuId);
      const toggleEl = document.getElementById("hide-" + menuId);
      if (!menuEl) return;
      
      const menuConfig = hiddenMenus[locationId][menuId];
      const hidden = !!(menuConfig && menuConfig.hidden);
      
      menuEl.style.setProperty("display", hidden ? "none" : "flex", "important");
      if (toggleEl) toggleEl.checked = hidden;
    });
  } else {
    // Global mode - use --agencyLockedHideMenus
    if (!saved.themeData["--agencyLockedHideMenus"]) return;
    let agencyData;
    try { agencyData = JSON.parse(saved.themeData["--agencyLockedHideMenus"]); } catch (e) { console.warn("[ThemeBeautifire] invalid --agencyLockedHideMenus"); return; }
    if (!agencyData || typeof agencyData !== "object") return;
    
    let globalHidden = agencyData.hidden || {};
    Object.keys(globalHidden).forEach(menuId => {
      const menuEl = document.getElementById(menuId);
      const toggleEl = document.getElementById("hide-" + menuId);
      if (!menuEl) return;
      
      const menuConfig = globalHidden[menuId];
      const hidden = !!(menuConfig && menuConfig.hidden);
      
      menuEl.style.setProperty("display", hidden ? "none" : "flex", "important");
      if (toggleEl) toggleEl.checked = hidden;
    });
  }
}

function applyHiddenMenus() { 
  restoreHiddenMenus(); 
}
    function showPreviewPopup(type) {
            document.getElementById("tb-preview-popup")?.remove();

            const overlay = document.createElement("div");
            overlay.id = "tb-preview-popup";
            overlay.style = `
                position: fixed;
                top:0; left:0;
                width:100%; height:100%;
                background: rgba(0,0,0,0.5);
                display:flex;
                align-items:center;
                justify-content:center;
                z-index:200000;
            `;

            const popup = document.createElement("div");
            popup.style = `
                background:#fff;
                padding:20px;
                border-radius:10px;
                max-width:350px;
                text-align:center;
            `;

            let content = "";

            if (type === "simple") {
                content = `
                    <h3>Access Denied</h3>
                    <p>You cannot access this feature.</p>
                `;
            }

            if (type === "upgrade") {
                content = `
                    <h3>Upgrade Required 🚀</h3>
                    <p>This feature is available in Premium Plan.</p>
                    <button style="margin-top:10px;padding:6px 12px;background:#28a745;color:#fff;border:none;border-radius:5px;">Upgrade</button>
                `;
            }

            if (type === "contact") {
                content = `
                    <h3>Restricted</h3>
                    <p>Please contact admin to get access.</p>
                    <button style="margin-top:10px;padding:6px 12px;background:#007bff;color:#fff;border:none;border-radius:5px;">Contact</button>
                `;
            }

            popup.innerHTML = content;

            const closeBtn = document.createElement("button");
            closeBtn.textContent = "Close";
            closeBtn.style.marginTop = "15px";
            closeBtn.onclick = () => overlay.remove();

            popup.appendChild(closeBtn);
            overlay.appendChild(popup);
            document.body.appendChild(overlay);
        }

function applyLockedMenus() {
  const savedRaw = localStorage.getItem("userTheme");
  const saved = JSON.parse(savedRaw) || {};
  if (!saved.themeData) return;

  const locationId = getCurrentLocationId();
  
  if (locationId) {
    // Location-specific mode - use --lockedMenus
    if (!saved.themeData["--lockedMenus"]) return;
    let lockedMenus;
    try { lockedMenus = JSON.parse(saved.themeData["--lockedMenus"]); } catch (e) { console.warn("[ThemeBeautifire] invalid --lockedMenus"); return; }
    if (!lockedMenus || typeof lockedMenus !== "object" || !lockedMenus[locationId]) return;
    
    // Select all sidebar menus
    const allMenus = document.querySelectorAll("a[id^='sb_'], .hl_nav-header a");
    allMenus.forEach(menu => {
      const menuId = menu.id?.trim();
      if (!menuId) return;
      
      const lockData = lockedMenus[locationId][menuId];
      const isLocked = lockData && typeof lockData === 'object' ? lockData.locked : !!lockData;
      
      if (isLocked) {
        if (!menu.querySelector(".tb-lock-icon")) {
          const lockIcon = document.createElement("i");
          lockIcon.className = "tb-lock-icon fas fa-lock ml-2";
          lockIcon.style.color = "#F54927";
          lockIcon.style.setProperty("display", "inline-block", "important");
          lockIcon.style.setProperty("visibility", "visible", "important");
          lockIcon.style.setProperty("opacity", "1", "important");
          lockIcon.style.setProperty("position", "relative", "important");
          lockIcon.style.setProperty("z-index", "9999", "important");
          menu.appendChild(lockIcon);
        }
        menu.style.setProperty("opacity", "0.6", "important");
        menu.style.setProperty("cursor", "not-allowed", "important");
        // Extract the popup type stored for this menu
                const lockData = locationId
                    ? lockedMenus[locationId]?.[menuId]
                    : lockedMenus[menuId];
                const popupType = (lockData && typeof lockData === "object" && lockData.popupType)
                    ? lockData.popupType
                    : "simple"; // fallback for old entries that stored just `true`
                if (menu.dataset.tbLockBound !== "1") {
                    menu.addEventListener("click", (e) => {
                        blockMenuClick(e, menuId);
                        showPreviewPopup(popupType);
                    }, true);
                    menu.dataset.tbLockBound = "1";
                }
      } else {
        const icon = menu.querySelector(".tb-lock-icon");
        if (icon) {
          icon.remove();
        }
        menu.style.setProperty("opacity", "1", "important");
        menu.style.setProperty("cursor", "auto", "important");
        if (menu.dataset.tbLockBound === "1") {
          menu.removeEventListener("click", blockMenuClick, true);
          delete menu.dataset.tbLockBound;
        }
      }
    });
  } else {
    // Global mode - use --agencyLockedHideMenus
    if (!saved.themeData["--agencyLockedHideMenus"]) return;
    let agencyData;
    try { agencyData = JSON.parse(saved.themeData["--agencyLockedHideMenus"]); } catch (e) { console.warn("[ThemeBeautifire] invalid --agencyLockedHideMenus"); return; }
    if (!agencyData || typeof agencyData !== "object") return;
    
    let globalLocked = agencyData.locked || {};
    
    // Select all sidebar menus
    const allMenus = document.querySelectorAll("a[id^='sb_'], .hl_nav-header a");
    allMenus.forEach(menu => {
      const menuId = menu.id?.trim();
      if (!menuId) return;
      
      const lockData = globalLocked[menuId];
      const isLocked = lockData && typeof lockData === 'object' ? lockData.locked : !!lockData;
      
      if (isLocked) {
        if (!menu.querySelector(".tb-lock-icon")) {
          const lockIcon = document.createElement("i");
          lockIcon.className = "tb-lock-icon fas fa-lock ml-2";
          lockIcon.style.color = "#F54927";
          lockIcon.style.setProperty("display", "inline-block", "important");
          lockIcon.style.setProperty("visibility", "visible", "important");
          lockIcon.style.setProperty("opacity", "1", "important");
          lockIcon.style.setProperty("position", "relative", "important");
          lockIcon.style.setProperty("z-index", "9999", "important");
          menu.appendChild(lockIcon);
        }
        menu.style.setProperty("opacity", "0.6", "important");
        menu.style.setProperty("cursor", "not-allowed", "important");
        // Extract the popup type stored for this menu
                const lockData = locationId
                    ? lockedMenus[locationId]?.[menuId]
                    : lockedMenus[menuId];
                const popupType = (lockData && typeof lockData === "object" && lockData.popupType)
                    ? lockData.popupType
                    : "simple"; // fallback for old entries that stored just `true`
                if (menu.dataset.tbLockBound !== "1") {
                    menu.addEventListener("click", (e) => {
                        blockMenuClick(e, menuId);
                        showPreviewPopup(popupType);
                    }, true);
                    menu.dataset.tbLockBound = "1";
                }
      } else {
        const icon = menu.querySelector(".tb-lock-icon");
        if (icon) {
          icon.remove();
        }
        menu.style.setProperty("opacity", "1", "important");
        menu.style.setProperty("cursor", "auto", "important");
        if (menu.dataset.tbLockBound === "1") {
          menu.removeEventListener("click", blockMenuClick, true);
          delete menu.dataset.tbLockBound;
        }
      }
    });
  }
}

function blockMenuClick(e, menuId) {
  e.preventDefault();
  e.stopPropagation();
  
  // Get popupType from localStorage
  const savedRaw = localStorage.getItem("userTheme");
  const saved = JSON.parse(savedRaw) || {};
  const lockedMenus = saved.themeData && saved.themeData["--lockedMenus"] ? JSON.parse(saved.themeData["--lockedMenus"]) : {};
  const agencyData = saved.themeData && saved.themeData["--agencyLockedHideMenus"] ? JSON.parse(saved.themeData["--agencyLockedHideMenus"]) : {};
  const locationId = getCurrentLocationId();

  let popupType = "simple"; // default
  if (locationId) {
    const lockData = lockedMenus[locationId]?.[menuId];
    if (lockData && typeof lockData === 'object') {
      popupType = lockData.popupType || "simple";
    }
  } else {
    const lockData = agencyData.locked?.[menuId];
    if (lockData && typeof lockData === 'object') {
      popupType = lockData.popupType || "simple";
    }
  }

  showPreviewPopup(popupType);
}

// Call on page load
document.addEventListener('DOMContentLoaded', function() {
  applyHiddenMenus();
  applyLockedMenus();
});

// Also call when localStorage changes (if settings are updated dynamically)
// Polling fallback for iframe updates (checks every 500ms)
setInterval(() => {
  const current = localStorage.getItem("userTheme"); // Changed from STORAGE.userTheme
  if (current !== window.lastUserTheme) {
    window.lastUserTheme = current;
    applyHiddenMenus();
    applyLockedMenus();
  }
}, 500);
  
  async function applyAgencyLogo(attempt = 1) {
    const savedRaw = localStorage.getItem(STORAGE.userTheme);
    const saved = safeJsonParse(savedRaw) || {};
    const themeVars = saved.themeData || {};
    let logoUrl = themeVars["--login-company-logo"] || themeVars["--custom-logo-url"];
    if (logoUrl) {
      logoUrl = logoUrl.replace(/^url\(["']?/, "").replace(/["']?\)$/, "");
    }
    const logoImg = document.querySelector(".agency-logo");
    if (logoImg && logoUrl) {
      logoImg.src = logoUrl;
      log("Applied agency logo");
      return;
    }
    if (attempt < 20) {
      await sleep(300);
      return applyAgencyLogo(attempt + 1);
    }
    log("Agency logo not found after retries");
  }
// ✅ ---- Sidebar Titles Restore ----
function applyStoredSidebarTitles() {
  try {
    const saved = JSON.parse(localStorage.getItem("userTheme") || "{}");
    if (!saved.themeData || !saved.themeData["--sidebarTitles"]) return;

    // Parse the stored sidebar title data
    const titles = JSON.parse(saved.themeData["--sidebarTitles"]);

    Object.entries(titles).forEach(([varName, newLabel]) => {
      // Extract metaKey from variable name, e.g. "--sites-new-name" → "sites"
      const metaKey = varName.replace(/^--| -new-name$/g, "").replace(/-new-name$/, "");
      const cleanMetaKey = metaKey.replace(/^--/, "").replace(/-new-name$/, "");

      // Inject style if missing
      if (!document.querySelector(`style[data-meta="${cleanMetaKey}"]`)) {
        const style = document.createElement("style");
        style.dataset.meta = cleanMetaKey;
        style.innerHTML = `
          a[meta="${cleanMetaKey}"] .nav-title,
          a#${cleanMetaKey} .nav-title {
            visibility: hidden !important;
            position: relative !important;
          }
          a[meta="${cleanMetaKey}"] .nav-title::after,
          a#${cleanMetaKey} .nav-title::after {
            content: var(${varName}, "${cleanMetaKey}");
            visibility: visible !important;
            position: absolute !important;
            left: 0;
          }
        `;
        document.head.appendChild(style);
      }

      // Apply live CSS variable
      document.documentElement.style.setProperty(varName, `"${newLabel}"`);
    });
  } catch (err) {
    console.error("❌ Failed to apply stored sidebar titles:", err);
  }
}

  // ---- Mutation observer (throttled) ----
  function observeSidebarMutations(sidebar) {
    if (!sidebar) return;
    let timer;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        ThemeBeautifire._doReapplyTheme();
      }, 500);
    });
    observer.observe(sidebar, { childList: true, subtree: true });
    // store observer reference if you want to disconnect later
    return observer;
  }

  // ---- Wait for sidebar then re-apply ----
  async function waitForSidebarAndReapply(retries = 60) {
    for (let attempt = 0; attempt < retries; attempt++) {
      const sidebar = document.querySelector(".hl_nav-header nav");
      const menuItems = sidebar?.querySelectorAll("li, a, div[id^='sb_']") || [];
      if (sidebar && menuItems.length > 5) {
        ThemeBeautifire._doReapplyTheme();
        observeSidebarMutations(sidebar);
        return true;
      }
      await sleep(300);
    }
    console.warn("[ThemeBeautifire] Sidebar not found within retry window");
    return false;
  }
  function reorderMenu(order, containerSelector) {
      // Try the exact selector first (keeps agency behavior unchanged)
      let container = document.querySelector(containerSelector);
  
      // If selector not found, attempt to infer the container from the first existing menu item
      if (!container) {
          for (let i = 0; i < order.length; i++) {
              const id = order[i];
              const el = document.getElementById(id);
              if (el && el.parentElement) {
                  container = el.parentElement;
                  break;
              }
          }
      }
  
      // If still not found, try a common sub-account selector (safe fallback)
      if (!container) {
          container = document.querySelector(".hl_nav-header nav") || document.querySelector(".hl_nav-header");
      }
  
      if (!container) return;
  
      order.forEach(id => {
          const el = document.getElementById(id);
          if (el) container.appendChild(el);
      });
  }
  // ---- Core reapply logic ----
  function _doReapplyTheme() {
    const savedRaw = localStorage.getItem(STORAGE.userTheme);
    const saved = safeJsonParse(savedRaw) || {};
    if (!saved.themeData) {
      log("No theme data found");
      return;
    }
    injectThemeData(saved.themeData);
    applySidebarLogoFromTheme();
    restoreHiddenMenus();
    applyHiddenMenus();
    applyLockedMenus();

    try {
      if (saved.themeData["--agencyMenuOrder"]) {
        const order = JSON.parse(saved.themeData["--agencyMenuOrder"]);
        reorderMenu(order, "#agencySidebar");
        // const agencyOrder = safeJsonParse(saved.themeData["--agencyMenuOrder"]) || [];
        // reorderAgencyFromOrder(agencyOrder.filter(m => m && m.trim() !== "sb_agency-accounts"));
      }
    } catch (e) { console.error("[ThemeBeautifire] reorder agency menus failed", e); }
  }
async function waitForStableSidebar(selector = '#sidebar-v2 nav.flex-1.w-full', timeout = 5000) {
  const start = Date.now();
  let lastHTML = '';
  while (Date.now() - start < timeout) {
    const el = document.querySelector(selector);
    if (!el) {
      await new Promise(r => setTimeout(r, 300));
      continue;
    }
    const currentHTML = el.innerHTML;
    if (currentHTML === lastHTML && currentHTML.length > 0) {
      // Sidebar content hasn't changed between two checks → stable
      return true;
    }
    lastHTML = currentHTML;
    await new Promise(r => setTimeout(r, 300));
  }
  console.warn('[ThemeBeautifire] Sidebar did not stabilize within timeout.');
  return false;
}

  // ---- SPA detection (history) ----
  (function () {
    const _push = history.pushState;
    history.pushState = function () { const res = _push.apply(this, arguments); window.dispatchEvent(new Event("locationchange")); return res; };
    const _replace = history.replaceState;
    history.replaceState = function () { const res = _replace.apply(this, arguments); window.dispatchEvent(new Event("locationchange")); return res; };
    window.addEventListener("popstate", () => window.dispatchEvent(new Event("locationchange")));
  })();

  // ---- exposed API and internal flags ----
  const ThemeBeautifire = {
    _doReapplyTheme,
    applyCSSFile,
    applyAgencyLogo,
    reapply: () => {
      if (ThemeBeautifire._reapplyLock) return;
      ThemeBeautifire._reapplyLock = true;
        (async () => {
        await waitForStableSidebar();
        await waitForSidebarAndReapply();
        setTimeout(() => { ThemeBeautifire._reapplyLock = false; }, 800);
      })();
    },
    _reapplyLock: false
  };
function fixSidebarCursor() {
  const navLinks = document.querySelectorAll('.hl_nav-header a, .hl_nav-header [tabindex], .hl_nav-header [role="menuitem"]');
  navLinks.forEach(el => {
    el.style.removeProperty('cursor');
  });
}

// Run on load
fixSidebarCursor();

// Re-run when GHL dynamically updates the sidebar
const sidebarObserver = new MutationObserver(() => {
  fixSidebarCursor();
});

const sidebar = document.querySelector('.hl_nav-header');
if (sidebar) {
  sidebarObserver.observe(sidebar, {
    childList: true,
    subtree: true,
    attributeFilter: ['style']
  });
} else {
  // If sidebar not ready yet, wait for it
  const bodyObserver = new MutationObserver(() => {
    const s = document.querySelector('.hl_nav-header');
    if (s) {
      fixSidebarCursor();
      sidebarObserver.observe(s, { childList: true, subtree: true, attributeFilter: ['style'] });
      bodyObserver.disconnect();
    }
  });
  bodyObserver.observe(document.body, { childList: true, subtree: true });
}
  // ---- Listen to SPA location changes ----
  window.addEventListener("locationchange", () => {
    ThemeBeautifire.reapply();
    ThemeBeautifire.applyAgencyLogo();
    setTimeout(() => {
      applyStoredSidebarTitles();
    }, 1200);
  });

  // ---- Initial bootstrap ----
  // Run applyCSSFile (fetch + inject)
  try { ThemeBeautifire.applyCSSFile(); } catch (e) { console.error("[ThemeBeautifire] initial apply failed", e); }
  // Apply locked menus a bit later (gives DOM a chance)
  setTimeout(() => { try { applyLockedMenus(); } catch (e) {} }, 3000);
  setTimeout(() => { ThemeBeautifire.reapply(); }, 400);
  ThemeBeautifire.applyAgencyLogo();

    // ✅ Run once on initial load
  setTimeout(() => {
    applyStoredSidebarTitles();
  }, 1500);
  // Expose to global for manual debugging
  window.ThemeBeautifire = ThemeBeautifire;
  window.ThemeBuilder = ThemeBeautifire; // Backward compatibility for existing integrations.
  log("ThemeBeautifire initialized");
})();

window.addEventListener("load", () => {
  console.log('Loader related It is working');
  document.body.classList.add("loaded");
  document.querySelectorAll("#app + .app-loader, #app > .hl-loader-container")
    .forEach(l => l.remove());
});



