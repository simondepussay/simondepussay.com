// Langue de la page + mesure d'audience anonyme. Chargé dans le <head> : la bonne langue est choisie avant l'affichage.
(() => {
  const racine = document.documentElement;
  const script = document.currentScript;
  const lire = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
  const ecrire = (cle, v) => { try { localStorage.setItem(cle, v); } catch { /* navigation privée */ } };
  const params = new URLSearchParams(location.search);

  // --- Langue : lien ?lang=en, sinon dernier choix, sinon langue du navigateur (japonais ou anglais) ---
  const demandee = params.get('lang');
  const navigateur = (navigator.language || '').toLowerCase().startsWith('ja') ? 'ja' : 'en';
  const imposee = script.dataset.langue; // page qui n'existe qu'en japonais
  const valide = (l) => (l === 'ja' || l === 'en' ? l : null);
  let langue = imposee || valide(demandee) || valide(lire('langue')) || navigateur;
  if (!imposee && valide(demandee)) ecrire('langue', demandee);

  function appliquer(l) {
    langue = l;
    racine.lang = l;
    racine.dataset.lang = l;
    document.querySelectorAll('.langue button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.l === l)));
    document.dispatchEvent(new CustomEvent('langue', { detail: l }));
  }
  appliquer(langue);

  document.addEventListener('DOMContentLoaded', () => {
    appliquer(langue);
    document.querySelectorAll('.langue button').forEach((b) => b.addEventListener('click', () => {
      ecrire('langue', b.dataset.l);
      // Un ancien ?lang= dans l'adresse ne doit pas annuler le nouveau choix au rechargement
      if (params.has('lang')) history.replaceState(null, '', location.pathname + location.hash);
      appliquer(b.dataset.l);
    }));
  });

  // --- Audience : Azure Application Insights, sans cookie ni identifiant durable ---
  // Simon ouvre une fois le site avec ?moi=1 sur chaque appareil pour ne pas compter ses propres visites (?moi=0 annule).
  if (params.has('moi')) ecrire('ne-pas-compter', params.get('moi') === '0' ? '' : '1');
  const CLE = 'c0b71844-bf70-40ce-817d-9548a2d39fc0';
  const local = !/(^|\.)simondepussay\.com$/.test(location.hostname);
  if (local || navigator.webdriver || lire('ne-pas-compter')) return;

  // Le numéro de visite disparaît à la fermeture de l'onglet
  let visite = Math.random().toString(36).slice(2);
  try { visite = sessionStorage.getItem('visite') || visite; sessionStorage.setItem('visite', visite); } catch { /* rien */ }

  let origine = '';
  try { const h = new URL(document.referrer).hostname; if (!h.endsWith('simondepussay.com')) origine = h; } catch { /* accès direct */ }
  const page = location.pathname.replace(/\/index\.html$/, '/');
  const source = (params.get('utm_source') || '').slice(0, 40);

  function envoyer(type, donnees) {
    const corps = JSON.stringify({
      time: new Date().toISOString(),
      iKey: CLE,
      name: `Microsoft.ApplicationInsights.${type === 'PageviewData' ? 'Pageview' : 'Event'}`,
      tags: { 'ai.session.id': visite, 'ai.operation.name': page },
      data: { baseType: type, baseData: { ver: 2, ...donnees } },
    });
    fetch('https://eastasia-0.in.applicationinsights.azure.com/v2/track', { method: 'POST', body: corps, keepalive: true }).catch(() => {});
  }
  const appareil = innerWidth < 600 ? 'mobile' : innerWidth < 1000 ? 'tablette' : 'ordinateur';
  envoyer('PageviewData', {
    name: page, url: location.origin + page,
    properties: { origine, source, langue, navigateur: navigator.language || '', appareil },
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (a && a.origin !== location.origin) envoyer('EventData', { name: 'clic', properties: { lien: a.href.slice(0, 200), page } });
    else if (e.target.closest('#ask-ai')) envoyer('EventData', { name: 'clic', properties: { lien: 'chat IA', page } });
  });
})();
