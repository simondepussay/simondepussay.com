// Zoom sur les 図 : un clic ouvre le diagramme en plein écran.
// Molette ou pincement pour zoomer (vers le doigt / la souris), glisser pour se déplacer,
// double-clic (ou double-tap) pour zoomer ×2,5 ou revenir ; Échap, × ou clic sur le fond pour fermer.
(() => {
  const MIN = 1, MAX = 8;
  const boite = document.createElement("div");
  boite.className = "zoom";
  boite.hidden = true;
  boite.setAttribute("role", "dialog");
  boite.setAttribute("aria-modal", "true");
  boite.innerHTML = `
    <div class="zoom-scene"><img alt=""></div>
    <div class="zoom-barre">
      <button type="button" data-z="-" aria-label="縮小">−</button>
      <button type="button" data-z="0" aria-label="全体を表示">全体</button>
      <button type="button" data-z="+" aria-label="拡大">＋</button>
      <button type="button" data-z="x" aria-label="閉じる">×</button>
    </div>
    <p class="zoom-aide">ドラッグで移動・ホイールまたはピンチで拡大・ダブルクリックで拡大／戻す</p>`;
  document.body.append(boite);
  const scene = boite.querySelector(".zoom-scene");
  const img = scene.querySelector("img");

  let k = 1, x = 0, y = 0;           // échelle et décalage (en px, depuis le centre)
  let base = { w: 0, h: 0 };         // taille de l'image quand elle tient dans l'écran
  let ouvreur = null;

  function ajuster() {
    const r = scene.getBoundingClientRect();
    const ratio = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight, 1.5);
    base = { w: img.naturalWidth * ratio, h: img.naturalHeight * ratio };
    img.style.width = base.w + "px";
    img.style.height = base.h + "px";
  }
  function borner() {
    const r = scene.getBoundingClientRect();
    const mx = Math.max(0, (base.w * k - r.width) / 2);
    const my = Math.max(0, (base.h * k - r.height) / 2);
    x = Math.min(mx, Math.max(-mx, x));
    y = Math.min(my, Math.max(-my, y));
  }
  function appliquer(anime) {
    borner();
    img.style.transition = anime ? "transform .2s ease" : "none";
    img.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    scene.style.cursor = k > 1 ? "grab" : "zoom-in";
  }
  // Zoomer en gardant immobile le point (px, py) de l'écran
  function zoomVers(nk, px, py, anime) {
    nk = Math.min(MAX, Math.max(MIN, nk));
    const r = scene.getBoundingClientRect();
    const cx = px - (r.left + r.width / 2), cy = py - (r.top + r.height / 2);
    x = cx - (cx - x) * (nk / k);
    y = cy - (cy - y) * (nk / k);
    k = nk;
    appliquer(anime);
  }
  function centre() {
    const r = scene.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  function ouvrir(lien) {
    ouvreur = lien;
    const source = lien.querySelector("img");
    img.alt = source.alt;
    img.src = lien.href;
    boite.hidden = false;
    document.documentElement.style.overflow = "hidden";
    k = 1; x = 0; y = 0;
    const pret = () => { ajuster(); appliquer(false); };
    img.complete ? pret() : img.addEventListener("load", pret, { once: true });
    boite.querySelector('[data-z="x"]').focus();
  }
  function fermer() {
    boite.hidden = true;
    document.documentElement.style.overflow = "";
    ouvreur?.focus();
  }

  document.querySelectorAll(".diagramme a").forEach((a) => {
    a.addEventListener("click", (e) => { e.preventDefault(); ouvrir(a); });
    a.setAttribute("aria-label", "図を拡大して見る");
  });

  boite.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const [px, py] = centre();
    if (b.dataset.z === "+") zoomVers(k * 1.6, px, py, true);
    if (b.dataset.z === "-") zoomVers(k / 1.6, px, py, true);
    if (b.dataset.z === "0") { k = 1; x = 0; y = 0; appliquer(true); }
    if (b.dataset.z === "x") fermer();
  });
  document.addEventListener("keydown", (e) => {
    if (boite.hidden) return;
    const [px, py] = centre();
    if (e.key === "Escape") fermer();
    if (e.key === "+" || e.key === "=") zoomVers(k * 1.6, px, py, true);
    if (e.key === "-") zoomVers(k / 1.6, px, py, true);
  });
  addEventListener("resize", () => { if (!boite.hidden) { ajuster(); appliquer(false); } });

  scene.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoomVers(k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX, e.clientY, false);
  }, { passive: false });

  // Souris, doigt, stylet : un pointeur déplace, deux pointeurs pincent
  const pointeurs = new Map();
  let pince = null, glisse = null, aBouge = false, dernierTap = 0;
  scene.addEventListener("pointerdown", (e) => {
    scene.setPointerCapture(e.pointerId);
    pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
    aBouge = false;
    if (pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      pince = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k };
      glisse = null;
    } else {
      glisse = { px: e.clientX, py: e.clientY, x, y };
      if (k > 1) scene.style.cursor = "grabbing";
    }
  });
  scene.addEventListener("pointermove", (e) => {
    if (!pointeurs.has(e.pointerId)) return;
    pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pince && pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomVers(pince.k * d / pince.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, false);
      aBouge = true;
    } else if (glisse) {
      const dx = e.clientX - glisse.px, dy = e.clientY - glisse.py;
      if (Math.abs(dx) + Math.abs(dy) > 4) aBouge = true;
      x = glisse.x + dx; y = glisse.y + dy;
      appliquer(false);
    }
  });
  const fin = (e) => {
    pointeurs.delete(e.pointerId);
    if (pointeurs.size < 2) pince = null;
    if (pointeurs.size === 1) {
      const [p] = [...pointeurs.values()];
      glisse = { px: p[0], py: p[1], x, y };
    } else if (pointeurs.size === 0) {
      glisse = null;
      appliquer(false);
      // Double-clic / double-tap : ×2,5 vers ce point, ou retour à l'ensemble
      if (!aBouge && e.type === "pointerup") {
        // Clic sur le fond sombre, hors du diagramme : on ferme
        const ri = img.getBoundingClientRect();
        if (e.clientX < ri.left || e.clientX > ri.right || e.clientY < ri.top || e.clientY > ri.bottom) { fermer(); return; }
        const t = performance.now();
        if (t - dernierTap < 320) {
          if (k > 1.05) { k = 1; x = 0; y = 0; appliquer(true); }
          else zoomVers(2.5, e.clientX, e.clientY, true);
          dernierTap = 0;
        } else dernierTap = t;
      }
    }
  };
  scene.addEventListener("pointerup", fin);
  scene.addEventListener("pointercancel", fin);
})();
