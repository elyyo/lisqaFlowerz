// Lecteur de musique : lit les dossiers musique/1, musique/2, ... dans l'ordre.
// Chaque dossier contient info.json ({ titre, artiste, fichier }), cover.png et le son.
// Les navigateurs interdisent le son avant un premier geste : si le lancement automatique
// est refusé, la musique démarre au premier toucher / clic / touche du clavier.

const MAX = 99;

async function loadPlaylist(base) {
  const tracks = [];
  for (let i = 1; i <= MAX; i++) {
    const dir = `${base}/${i}/`;
    let info;
    try {
      const r = await fetch(dir + 'info.json', { cache: 'no-store' });
      if (!r.ok) break;
      info = await r.json();
    } catch (e) {
      console.warn(`musique/${i}/info.json illisible :`, e.message);
      break;
    }
    if (!info.fichier) { console.warn(`musique/${i}/info.json : "fichier" manquant`); continue; }
    tracks.push({
      titre: info.titre || `Son ${i}`,
      artiste: info.artiste || '',
      src: dir + encodeURIComponent(info.fichier),
      cover: dir + 'cover.png',
    });
  }
  return tracks;
}

const ICONS = {
  prev: '<svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M4 9h4l5-4v14l-5-4H4z"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.6"/></svg>',
};

// autostart = false : la musique attend qu'on appelle start() (au toucher de l'écran d'ouverture)
export async function createPlayer(root, { base = 'musique', autostart = true } = {}) {
  const tracks = await loadPlaylist(base);
  if (!tracks.length) { root.remove(); return null; } // pas de musique : pas de lecteur

  root.innerHTML = `
    <img class="cover" alt="">
    <div class="meta"><div class="title"></div><div class="artist"></div></div>
    <button class="prev" aria-label="Son précédent">${ICONS.prev}</button>
    <button class="toggle" aria-label="Lecture / pause">${ICONS.play}</button>
    <button class="next" aria-label="Son suivant">${ICONS.next}</button>
    <div class="bar"><div class="fill"></div></div>
    <div class="volume">
      <button class="mute" aria-label="Couper le son">${ICONS.vol}</button>
      <input class="vol" type="range" min="0" max="1" step="0.01" aria-label="Volume">
    </div>`;
  const $ = (s) => root.querySelector(s);
  const cover = $('.cover'), title = $('.title'), artist = $('.artist'), toggle = $('.toggle'), fill = $('.fill');

  const audio = new Audio();
  audio.preload = 'auto';

  // Volume (affiché seulement sur ordinateur ; sur téléphone ce sont les boutons du téléphone)
  const vol = $('.vol'), mute = $('.mute');
  const saved = parseFloat(localStorage.getItem('fleurs-volume'));
  audio.volume = Number.isFinite(saved) ? saved : 0.7;
  vol.value = audio.volume;
  const showVol = () => { mute.innerHTML = audio.muted || audio.volume === 0 ? ICONS.mute : ICONS.vol; };
  vol.addEventListener('input', () => {
    audio.volume = parseFloat(vol.value);
    audio.muted = false;
    localStorage.setItem('fleurs-volume', vol.value);
    showVol();
  });
  mute.addEventListener('click', () => { audio.muted = !audio.muted; showVol(); });
  showVol();
  let index = 0;

  function load(i) {
    index = (i + tracks.length) % tracks.length;
    const t = tracks[index];
    audio.src = t.src;
    title.textContent = t.titre;
    artist.textContent = t.artiste;
    cover.style.visibility = 'visible';
    cover.src = t.cover;
    fill.style.width = '0%';
  }
  cover.addEventListener('error', () => { cover.style.visibility = 'hidden'; });

  let wantPlay = true; // la musique doit-elle tourner ? (vrai dès l'ouverture)
  const play = () => audio.play().catch(() => {});
  const go = (d) => { load(index + d); if (wantPlay) play(); };

  toggle.addEventListener('click', () => {
    wantPlay = audio.paused;
    if (wantPlay) play(); else audio.pause();
  });
  $('.prev').addEventListener('click', () => (audio.currentTime > 3 ? (audio.currentTime = 0) : go(-1)));
  $('.next').addEventListener('click', () => go(1));
  audio.addEventListener('play', () => { toggle.innerHTML = ICONS.pause; root.classList.add('playing'); });
  audio.addEventListener('pause', () => { toggle.innerHTML = ICONS.play; root.classList.remove('playing'); });
  audio.addEventListener('ended', () => { load(index + 1); play(); });
  audio.addEventListener('error', () => console.warn('son introuvable :', tracks[index].src));
  audio.addEventListener('timeupdate', () => {
    if (audio.duration) fill.style.width = `${(audio.currentTime / audio.duration) * 100}%`;
  });
  // toucher la barre de progression pour avancer dans le son
  $('.bar').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (audio.duration) audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration;
  });

  load(0);
  root.hidden = false;

  // Lancement : tout de suite si le navigateur l'autorise, sinon au premier geste
  // iPhone / Android : le son ne peut partir qu'au premier geste. On réessaie à chaque geste
  // (toucher, relâcher, clic, touche) jusqu'à ce que la lecture démarre vraiment.
  const GESTURES = ['pointerdown', 'mousedown', 'touchend', 'pointerup', 'click', 'keydown'];
  const stop = () => GESTURES.forEach((ev) => removeEventListener(ev, kick, true));
  function kick(e) {
    if (!audio.paused || !wantPlay) { stop(); return; }
    if (root.contains(e.target)) return; // un bouton du lecteur fait lui-même ce qu'il faut
    audio.play().then(stop).catch(() => {});
  }
  const start = () => { wantPlay = true; audio.play().catch(() => GESTURES.forEach((ev) => addEventListener(ev, kick, true))); };
  if (autostart) start();
  return { start };
}
