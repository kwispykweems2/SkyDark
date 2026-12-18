/**
 * SkyDark sidebar panel for Home Assistant (registered as a custom panel).
 *
 * Shows the SkyDark app (index.html) in a full-size iframe. Unlike HA's
 * built-in iframe panel there is no HA title bar on wide screens, so SkyDark
 * gets the full height. On narrow screens (phones), where HA hides its
 * sidebar, the usual bar with HA's menu button and the panel title is shown,
 * so the HA menu stays reachable exactly as before.
 *
 * Plain JS on purpose: HA loads this file directly; it is not part of the
 * Vite bundle (Vite copies it from public/ into www/ unchanged).
 */
class SkydarkPanel extends HTMLElement {
  constructor() {
    super();
    this._hass = null;
    this._narrow = false;
    this._panel = null;
    this._built = false;
  }

  set hass(hass) {
    this._hass = hass;
    if (this._menuButton) this._menuButton.hass = hass;
  }

  set narrow(narrow) {
    this._narrow = !!narrow;
    this._update();
  }

  set panel(panel) {
    this._panel = panel;
    this._update();
  }

  connectedCallback() {
    this._build();
    this._update();
  }

  _build() {
    if (this._built) return;
    this._built = true;
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        /* HA gives the panel element no fixed height, so height: 100% collapsed the
           iframe to its 150px default. Size to the viewport instead (HA's own title
           bar is gone, so the panel owns the full height; the narrow toolbar is inside). */
        /* HA leaves the system bars to us (handle_safe_area). The bottom one is handled inside the iframe. */
        :host {
          display: flex; flex-direction: column; box-sizing: border-box; height: 100vh; height: 100dvh; overflow: hidden;
          padding-top: var(--safe-area-inset-top, 0px);
          padding-left: var(--safe-area-content-inset-left, var(--safe-area-inset-left, 0px));
          padding-right: var(--safe-area-content-inset-right, var(--safe-area-inset-right, 0px));
        }
        :host([narrow]) { padding-top: 0; }
        .toolbar {
          display: none; align-items: center; box-sizing: border-box; flex-shrink: 0;
          height: calc(var(--header-height, 56px) + var(--safe-area-inset-top, 0px));
          padding: var(--safe-area-inset-top, 0px) 12px 0 4px;
          background-color: var(--app-header-background-color, var(--primary-color));
          color: var(--app-header-text-color, var(--text-primary-color, #fff));
          border-bottom: var(--app-header-border-bottom, none);
          font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
        }
        :host([narrow]) .toolbar { display: flex; }
        .title {
          margin-left: 12px; font-size: 20px; font-weight: 400;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .fallback {
          width: 48px; height: 48px; border: 0; padding: 12px; background: none;
          color: inherit; cursor: pointer; border-radius: 50%;
        }
        iframe { flex: 1; width: 100%; min-height: 0; border: 0; display: block; }
      </style>
      <div class="toolbar"><span class="menu"></span><div class="title"></div></div>
      <iframe
        sandbox="allow-forms allow-popups allow-pointer-lock allow-same-origin allow-scripts allow-modals allow-downloads"
        allow="fullscreen"
      ></iframe>`;

    // Use HA's own menu button (same look, notification dot) when it is available.
    const slot = root.querySelector(".menu");
    if (customElements.get("ha-menu-button")) {
      this._menuButton = document.createElement("ha-menu-button");
      this._menuButton.hass = this._hass;
      this._menuButton.narrow = true;
      slot.appendChild(this._menuButton);
    } else {
      const btn = document.createElement("button");
      btn.className = "fallback";
      btn.setAttribute("aria-label", "Home Assistant menu");
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z"/></svg>';
      btn.addEventListener("click", () =>
        this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }))
      );
      slot.appendChild(btn);
    }
  }

  _update() {
    if (!this._built) return;
    this.toggleAttribute("narrow", this._narrow);
    if (this._menuButton) this._menuButton.narrow = this._narrow;
    const config = (this._panel && this._panel.config) || {};
    this.shadowRoot.querySelector(".title").textContent =
      config.title || (this._panel && this._panel.title) || "Skydark Calendar";
    const iframe = this.shadowRoot.querySelector("iframe");
    const url = config.url || "/skydark/index.html";
    // Set once: reassigning src would reload SkyDark on every HA update.
    if (iframe.getAttribute("src") !== url) iframe.setAttribute("src", url);
  }
}

if (!customElements.get("skydark-panel")) customElements.define("skydark-panel", SkydarkPanel);
