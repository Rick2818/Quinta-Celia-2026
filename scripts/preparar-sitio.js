// Prepara _site/ para GitHub Pages con una LISTA DE PERMITIDOS (Prompt Maestro §8):
// solo se publica lo que está aquí; cualquier archivo nuevo en dist/ queda fuera por defecto.
// Además detiene la publicación si aparece un correo que no esté en la lista de permitidos
// o un mapa de código fuente / bundle del servidor.
import fs from 'fs';
import path from 'path';

const DIST = path.resolve('dist');
const SITE = path.resolve('_site');

const ARCHIVOS_PERMITIDOS = [
  'index.html',
  '404.html',
  '.nojekyll',
  'manifest.json',
  'Terrenos Ricardo.html',
  'Terrenos-Ricardo-120-Meses.html',
];
const EXTENSIONES_ASSETS = new Set(['.js', '.css', '.svg', '.png', '.webp', '.ico', '.woff2']);

// Correos que pueden aparecer en páginas públicas (contacto del negocio y datos de ejemplo).
const CORREOS_PERMITIDOS = [/@ejemplo\.com$/i, /@correo\.com$/i, /@example\.(com|org)$/i, /@fincacelia\.com$/i, /^terrenos\.ricardo\.sv@gmail\.com$/i];

function fallar(msg) {
  console.error(`✗ preparar-sitio: ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(DIST)) fallar('no existe dist/. Ejecuta primero npm run build.');
fs.rmSync(SITE, { recursive: true, force: true });
fs.mkdirSync(path.join(SITE, 'assets'), { recursive: true });

const publicados = [];
for (const nombre of ARCHIVOS_PERMITIDOS) {
  const origen = path.join(DIST, nombre);
  if (fs.existsSync(origen)) {
    fs.copyFileSync(origen, path.join(SITE, nombre));
    publicados.push(nombre);
  }
}
const assetsDir = path.join(DIST, 'assets');
if (fs.existsSync(assetsDir)) {
  for (const f of fs.readdirSync(assetsDir)) {
    if (EXTENSIONES_ASSETS.has(path.extname(f).toLowerCase())) {
      fs.copyFileSync(path.join(assetsDir, f), path.join(SITE, 'assets', f));
      publicados.push(`assets/${f}`);
    }
  }
}
if (!publicados.includes('index.html')) fallar('falta index.html');

// Aviso: archivos de dist/ que NO se publican (para añadirlos a la lista si de verdad hacen falta)
const todos = [];
(function recorrer(dir, rel = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) recorrer(path.join(dir, e.name), r); else todos.push(r);
  }
})(DIST);
for (const r of todos) if (!publicados.includes(r)) console.warn(`  (no se publica) ${r}`);

// Comprobaciones de seguridad sobre lo que se va a publicar
const correoRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
for (const rel of publicados) {
  if (/\.map$|server\.c?js$/i.test(rel)) fallar(`archivo prohibido en el sitio: ${rel}`);
  if (!/\.(html|js|css|json)$/i.test(rel)) continue;
  const texto = fs.readFileSync(path.join(SITE, rel), 'utf8');
  if (/sb_secret_|service_role"?\s*:|AIza[0-9A-Za-z_-]{30,}/.test(texto)) fallar(`posible clave secreta en ${rel}`);
  const correos = new Set(texto.match(correoRe) || []);
  for (const c of correos) {
    if (/\.(png|svg|js|css|webp)$/i.test(c)) continue; // nombres de archivo tipo icono@2x.png
    if (!CORREOS_PERMITIDOS.some(re => re.test(c))) fallar(`correo no permitido en ${rel}: ${c.replace(/^(.).*(@.*)$/, '$1***$2')}`);
  }
}
console.log(`✓ _site/ listo con ${publicados.length} archivos permitidos.`);
