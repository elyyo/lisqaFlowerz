const RELAIS = '';

const IPHONES = {
  '320x568@2': 'SE 1', '375x667@2': '6/7/8/SE 2/SE 3', '414x736@3': '6/7/8 Plus',
  '375x812@3': 'X/XS/11 Pro/12 mini/13 mini', '414x896@2': 'XR/11', '414x896@3': 'XS Max/11 Pro Max',
  '390x844@3': '12/12 Pro/13/13 Pro/14/16e', '428x926@3': '12 Pro Max/13 Pro Max/14 Plus',
  '393x852@3': '14 Pro/15/15 Pro/16', '430x932@3': '14 Pro Max/15 Plus/15 Pro Max/16 Plus',
  '402x874@3': '16 Pro/17/17 Pro', '440x956@3': '16 Pro Max/17 Pro Max', '420x912@3': 'Air',
};

const ua = navigator.userAgent;
const cotes = [screen.width, screen.height].sort((a, b) => a - b).join('x');
const ecran = `${cotes}@${Math.round(devicePixelRatio * 100) / 100}`;

async function appareil() {
  if (/iPhone/.test(ua)) return IPHONES[ecran] ? `iPhone (${IPHONES[ecran]})` : 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) {
    const infos = await navigator.userAgentData?.getHighEntropyValues(['model']).catch(() => null);
    const modele = infos?.model || ua.match(/Android[^;)]*; ([^;)]+)/)?.[1];
    return modele && modele !== 'K' ? `Android (${modele})` : 'Android';
  }
  if (/Windows/.test(ua)) return 'PC Windows';
  if (/Macintosh/.test(ua)) return 'Mac';
  return /Linux/.test(ua) ? 'PC Linux' : 'inconnu';
}

function navigateur() {
  const noms = [
    [/Instagram/, 'Instagram'], [/FBAN|FBAV/, 'Facebook'], [/Snapchat/, 'Snapchat'], [/SamsungBrowser/, 'Samsung Internet'],
    [/Edg/, 'Edge'], [/OPR/, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari'],
  ];
  return noms.find(([r]) => r.test(ua))?.[1] || 'inconnu';
}

function estMoi() {
  try {
    if (new URLSearchParams(location.search).has('moi')) localStorage.setItem('fleurs-moi', '1');
    return localStorage.getItem('fleurs-moi') === '1';
  } catch { return false; }
}

const moi = estMoi();
if (RELAIS) {
  navigator.sendBeacon(RELAIS, JSON.stringify({
    moi, appareil: await appareil(), navigateur: navigateur(), ecran, langue: navigator.language,
  }));
}
