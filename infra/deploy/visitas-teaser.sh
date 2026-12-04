#!/usr/bin/env bash
# Visitas a la página de espera de planta14.com (PLANTA14_TEASER=on), leídas del registro de accesos de Caddy
# (teaser-access.log y sus copias rotadas). Saca, por día (hora de Madrid):
#   - visitas: páginas pedidas por un navegador (GET con respuesta 200 que pide HTML), sin robots;
#   - visitantes distintos aproximados: IPs truncadas distintas (IPv4 a /24, IPv6 a /48);
#   - procedencia según el referer: LinkedIn, Google, Facebook, X, otras webs, directo (sin referer);
#   - proporción de móvil y ordenador;
# y aparte las peticiones de robots conocidos (buscadores, vistas previas de redes, monitores, escáneres), que no
# cuentan como visitas. No escribe ningún archivo y no muestra ninguna IP: se truncan al leerlas y solo se cuentan.
#
# Se lanza en el servidor (docs/INSTALAR-V2-TEASER.md):
#   bash infra/deploy/visitas-teaser.sh [--dias 14] [--log-dir /var/log/planta14/caddy] [--env-file infra/.env.production]
# o con un archivo de registro concreto: bash infra/deploy/visitas-teaser.sh --archivo teaser-access.log
set -Eeuo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
infra=$(cd "$here/.." && pwd)
days=14 log_dir="" env_file=$infra/.env.production file=""
while (($#)); do
  case $1 in
    --dias) days=${2:?}; shift 2 ;;
    --log-dir) log_dir=${2:?}; shift 2 ;;
    --env-file) env_file=${2:?}; shift 2 ;;
    --archivo) file=${2:?}; shift 2 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "Opción no reconocida: $1 (ver --help)" >&2; exit 2 ;;
  esac
done
[[ $days =~ ^[0-9]+$ ]] || { echo "--dias debe ser un número" >&2; exit 2; }
command -v python3 >/dev/null || { echo "Falta python3" >&2; exit 1; }

# Carpeta del registro: la del .env (CADDY_LOG_DIR) o la de siempre.
if [[ -z $log_dir ]]; then
  [[ -r $env_file ]] && log_dir=$(sed -n 's/^CADDY_LOG_DIR=//p' "$env_file" | tail -1 | tr -d "'\"")
  log_dir=${log_dir:-/var/log/planta14/caddy}
fi

read_logs() {
  if [[ -n $file ]]; then gzip -cdf -- "$file"; return; fi
  local -a files=()
  shopt -s nullglob
  files=("$log_dir"/teaser-access*.log*)
  shopt -u nullglob
  if ((${#files[@]})) && [[ -r ${files[0]} ]]; then
    gzip -cdf -- "${files[@]}"
  else
    # Los archivos los escribe Caddy dentro de su contenedor: si no se pueden leer desde fuera, se leen desde él.
    local container
    container=$(docker ps --filter label=com.docker.compose.service=caddy --format '{{.Names}}' 2>/dev/null | head -1 || true)
    [[ -n $container ]] || { echo "No hay registro en $log_dir ni contenedor de Caddy en marcha" >&2; exit 1; }
    docker exec "$container" sh -c 'for f in /var/log/caddy/teaser-access*.log*; do [ -f "$f" ] && gzip -cdf "$f"; done; true'
  fi
}

read_logs | python3 -I -c '
import ipaddress, json, re, sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
try:
    from zoneinfo import ZoneInfo
    madrid = ZoneInfo("Europe/Madrid")
except Exception:
    madrid = timezone.utc
days = int(sys.argv[1])
since = (datetime.now(madrid) - timedelta(days=max(days - 1, 0))).date()

BOTS = [  # (nombre, patrón del User-Agent)
    ("Google", r"googlebot|google-inspectiontool|googleother|google-site-verification|adsbot-google|mediapartners-google|storebot-google|feedfetcher-google|google-read-aloud|apis-google"),
    ("Bing", r"bingbot|bingpreview|msnbot|adidxbot"),
    ("LinkedIn (vista previa)", r"linkedinbot"),
    ("Facebook/Meta (vista previa)", r"facebookexternalhit|facebookcatalog|meta-externalagent|meta-externalfetcher"),
    ("X (vista previa)", r"twitterbot"),
    ("WhatsApp/Telegram (vista previa)", r"whatsapp|telegrambot"),
    ("Otras vistas previas", r"slackbot|discordbot|skypeuripreview|pinterest|redditbot|iframely|embedly|vkshare|mastodon|bluesky|cardyb"),
    ("Apple", r"applebot"),
    ("IA", r"gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|anthropic-ai|ccbot|perplexitybot|bytespider|amazonbot|cohere-ai|diffbot|youbot|meta-externalagent"),
    ("Otros buscadores", r"yandex|baiduspider|duckduckbot|duckassistbot|sogou|seznambot|petalbot|qwantbot|ecosia|mojeek"),
    ("SEO", r"ahrefs|semrush|mj12bot|dotbot|rogerbot|serpstat|dataforseo|blexbot|barkrowler|seokicks|siteauditbot|screaming frog"),
    ("Monitores", r"uptimerobot|betterstack|better uptime|pingdom|statuscake|site24x7|freshping|hetrixtools|uptime-kuma|updown\.io"),
    ("Herramientas y escáneres", r"curl|wget|python|go-http-client|httpclient|java/|okhttp|libwww|aiohttp|axios|node-fetch|undici|headless|lighthouse|pagespeed|gtmetrix|scrapy|zgrab|masscan|censys|expanse|nmap|nuclei|httpx|l9explore|internetmeasurement|paloalto|leakix|netcraft"),
    ("Otros robots", r"bot\b|bot/|crawler|spider|crawl|slurp|fetcher|scanner|checker|preview|monitor"),
]
BOTS = [(n, re.compile(p, re.I)) for n, p in BOTS]
MOBILE = re.compile(r"mobi|android|iphone|ipad|ipod|windows phone|silk/|kindle", re.I)
NOT_PAGE = re.compile(r"^/(favicon\.ico|robots\.txt|apple-touch-icon[^/]*|sitemap[^/]*|ads\.txt|\.well-known/.*)$", re.I)
SCAN = re.compile(r"\.(php|asp|aspx|jsp|cgi|env|git|sql|bak|zip|ya?ml|ini|xml)\b|/wp-|/wordpress|/xmlrpc|/admin|/phpmyadmin|/\.", re.I)

def origin(ref):
    if not ref: return "Directo"
    m = re.match(r"^[a-z][a-z0-9+.-]*://([^/:?#]+)", ref, re.I)
    host = (m.group(1) if m else "").lower()
    if not host: return "Directo"
    if host in ("planta14.com", "www.planta14.com"): return "Directo"
    if host.endswith("linkedin.com") or host == "lnkd.in" or "linkedin" in ref.lower(): return "LinkedIn"
    if re.search(r"(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$", host) or host == "com.google.android.googlequicksearchbox": return "Google"
    if re.search(r"(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$", host) or host == "com.facebook.katana": return "Facebook"
    if host in ("t.co", "x.com", "twitter.com", "mobile.twitter.com", "mobile.x.com") or host == "com.twitter.android": return "X"
    return "Otras webs"

def truncated(ip):
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return None
    if a.version == 6 and a.ipv4_mapped: a = a.ipv4_mapped
    return str(ipaddress.ip_network(f"{a}/{24 if a.version == 4 else 48}", strict=False))

def first(headers, name):
    for k, v in (headers or {}).items():
        if k.lower() == name: return (v[0] if isinstance(v, list) and v else v) or ""
    return ""

visits = defaultdict(Counter)       # día → contadores
visitors = defaultdict(set)         # día → IPs truncadas (solo en memoria)
bots = defaultdict(Counter)         # día → robot → peticiones
others = defaultdict(int)           # día → peticiones que no son visitas ni robots (iconos, escaneos, redirecciones)
sites = Counter()                   # dominios de «otras webs»
lines = bad = 0
for line in sys.stdin:
    line = line.strip()
    if not line.startswith("{"): continue
    try:
        e = json.loads(line)
    except ValueError:
        bad += 1; continue
    r = e.get("request") or {}
    host = (r.get("host") or "").split(":")[0].lower()
    if host not in ("planta14.com", "www.planta14.com"): continue
    lines += 1
    try:
        day = datetime.fromtimestamp(float(e.get("ts")), madrid).date()
    except (TypeError, ValueError):
        continue
    if day < since: continue
    h = r.get("headers") or {}
    ua = first(h, "user-agent")
    bot = next((n for n, p in BOTS if p.search(ua)), None) if ua else "Sin identificar (sin navegador)"
    if bot:
        bots[day][bot] += 1; continue
    uri = (r.get("uri") or "/").split("?")[0]
    page = (r.get("method") == "GET" and e.get("status") == 200 and host == "planta14.com"
            and "text/html" in first(h, "accept") and not NOT_PAGE.match(uri) and not SCAN.search(uri))
    if not page:
        others[day] += 1; continue
    ref = first(h, "referer")
    src = origin(ref)
    if src == "Otras webs":
        m = re.match(r"^[a-z][a-z0-9+.-]*://([^/:?#]+)", ref, re.I)
        sites[(m.group(1) if m else "?").lower().removeprefix("www.")] += 1
    c = visits[day]
    c["visitas"] += 1; c[src] += 1; c["Móvil" if MOBILE.search(ua) else "Ordenador"] += 1
    ip = truncated(r.get("client_ip") or r.get("remote_ip") or "")
    if ip: visitors[day].add(ip)

alldays = sorted(set(visits) | set(bots) | set(others))
SRC = ["LinkedIn", "Google", "Facebook", "X", "Otras webs", "Directo"]
def pct(a, b): return f"{round(100 * a / b)} %" if b else "—"
def table(head, rows):
    w = [max(len(str(x)) for x in col) for col in zip(head, *rows)]
    out = ["| " + " | ".join(str(x).ljust(w[i]) for i, x in enumerate(head)) + " |",
           "|" + "|".join("-" * (n + 2) for n in w) + "|"]
    out += ["| " + " | ".join(str(x).rjust(w[i]) if i else str(x).ljust(w[i]) for i, x in enumerate(r)) + " |" for r in rows]
    return "\n".join(out)

print(f"Página de espera de planta14.com · últimos {days} días (hora de Madrid) · {lines} peticiones leídas")
print()
if not alldays:
    print("Sin peticiones en el periodo. ¿Está PLANTA14_TEASER=on y el registro en su sitio?"); sys.exit(0)
rows, tot, allv = [], Counter(), set()
for d in alldays:
    c = visits[d]; tot.update(c); allv |= visitors[d]
    rows.append([d.isoformat(), c["visitas"], len(visitors[d])] + [c[s] for s in SRC] + [pct(c["Móvil"], c["visitas"]), pct(c["Ordenador"], c["visitas"])])
rows.append(["Total", tot["visitas"], len(allv)] + [tot[s] for s in SRC] + [pct(tot["Móvil"], tot["visitas"]), pct(tot["Ordenador"], tot["visitas"])])
print("Visitas (sin robots)")
print(table(["Día", "Visitas", "Visitantes aprox.", *SRC, "Móvil", "Ordenador"], rows))
print()
print("Visitantes aprox.: direcciones IP truncadas distintas (varias personas tras la misma red cuentan como una).")
print("Directo: sin procedencia (enlace escrito, favoritos, correo o apps que no la envían; LinkedIn y WhatsApp a menudo).")
if sites:
    print("Otras webs: " + ", ".join(f"{s} ({n})" for s, n in sites.most_common(8)))
print()
names = [n for n, _ in BOTS] + ["Sin identificar (sin navegador)"]
used = [n for n in names if any(bots[d][n] for d in alldays)]
print("Robots conocidos (no cuentan como visitas)")
if used:
    brows = [[d.isoformat(), sum(bots[d].values())] + [bots[d][n] for n in used] for d in alldays]
    brows.append(["Total", sum(sum(bots[d].values()) for d in alldays)] + [sum(bots[d][n] for d in alldays) for n in used])
    print(table(["Día", "Peticiones", *used], brows))
else:
    print("Ninguno.")
print()
print(f"Otras peticiones no contadas (iconos, robots.txt, redirecciones de www, escaneos, errores): {sum(others.values())}")
if bad: print(f"Líneas ilegibles: {bad}")
' "$days"
