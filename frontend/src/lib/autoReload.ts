/**
 * Reload the page when a new frontend build has been deployed.
 *
 * Vite gives each build a new hashed main bundle name. index.html is served
 * with no-cache headers, so after Home Assistant comes back (e.g. after
 * deploy.sh restarts it) we fetch a fresh index.html and compare its main
 * bundle with the one this page is running. If they differ, reload.
 */
const MAIN_SCRIPT_RE = /src="([^"]*\/assets\/main-[^"]+\.js)"/;

function currentMainScript(): string | null {
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/main-"]');
  if (!el) return null;
  return new URL(el.getAttribute("src") ?? "", window.location.href).pathname;
}

let checking = false;

export async function reloadIfNewBuild(): Promise<void> {
  if (checking) return;
  const running = currentMainScript();
  if (!running) return; // dev server (vite) or unknown layout: do nothing
  checking = true;
  try {
    const base = running.replace(/assets\/main-[^/]+\.js$/, "");
    const res = await fetch(`${base}index.html?_=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const match = MAIN_SCRIPT_RE.exec(await res.text());
    if (!match) return;
    const latest = new URL(match[1], window.location.href).pathname;
    if (latest !== running) {
      console.info("[SkyDark] New build detected, reloading", { running, latest });
      window.location.reload();
    }
  } catch (err) {
    console.debug("[SkyDark] Build check failed", err);
  } finally {
    checking = false;
  }
}
