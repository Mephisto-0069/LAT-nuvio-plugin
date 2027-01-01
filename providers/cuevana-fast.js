// Cuevana Fast v3.1.0 — 2-hop Turbo + Doodstream sin corte + Cache en segundo plano (ES5 Universal)
// Compatible con NuvioMobile QuickJS, NuvioTV (sin timers), NuvioTVSmart y NuvioDesktop.

var CryptoJS = null;
try { CryptoJS = require("crypto-js"); } catch (e) { CryptoJS = null; }

var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
var HUELLA = {
  "User-Agent": UA,
  "Accept": "*/*",
  "Accept-Language": "es-MX,es;q=0.9,en;q=0.8"
};

var FUENTE = "Cuevana";
var TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
var BASE_CUEVANA3 = "https://wv3.cuevana3.eu";
var ESPEJO_MX = "https://www.cuevana-3.mx";
var CUEVANA2_BASES = ["https://www.cuevana2.lat", "https://www.cuevana2.run"];

// Tiempos y limites (Modo Turbo: 1er stream no-Doodstream al instante)
var API_TIMEOUT_MS = 3200;
var EMBED_TIMEOUT_MS = 3600;
var FALLBACK_TIMEOUT_MS = 3600;
var COLLECT_GRACE_MS = 0;
var COLLECT_MAX_MS = 4500;
var MIN_FAST_STREAMS = 1;
var MAX_EMBEDS_TO_TRY = 10;
var MAX_RESULTS = 8;

// Opcion 2: Cache en memoria para guardar resultados que terminan de fondo
var STREAM_CACHE = {};
var CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos
var MAX_CACHE_KEYS = 25;

var HAS_TIMERS = typeof setTimeout === "function" && typeof clearTimeout === "function";
var TELE = typeof __plugin_sleep !== "function" && typeof __cheerio_load === "function";
var B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Doodstream NO esta bloqueado aqui (se permite, pero no dispara el corte rapido)
var EVITAR = /netu|waaw|hqq|jetload|mixdrop|fembed|streamsb|plustream|1fichier|uptobox|powvideo|streamplay|filemoon|moonplayer|kerapoxy|byse|f16px|filemooon|1azayf|smdfs40r/i;
var ES_DOOD = /dood|d0000d|d000d|ds2play|ds2video|dooood|doods|do0od|vide0|vidply|all3do|d-s\.io|dsvplay|myvidplay|playmogo|do7go/i;

var ENTIDADES = {
  amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ",
  ntilde: "ñ", Ntilde: "Ñ", aacute: "á", eacute: "é", iacute: "í",
  oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É", Iacute: "Í",
  Oacute: "Ó", Uacute: "Ú", uuml: "ü", iexcl: "¡", iquest: "¿"
};

var RELLENO = {
  ver: 1, online: 1, gratis: 1, latino: 1, castellano: 1, subtitulado: 1,
  espanol: 1, audio: 1, hd: 1, full: 1, completa: 1, pelicula: 1, serie: 1
};
var VACIAS = {
  the: 1, and: 1, of: 1, a: 1, el: 1, la: 1, los: 1, las: 1,
  de: 1, del: 1, y: 1, en: 1, un: 1, una: 1
};

var CALIDADES_URLSET = {
  vimeos: { h: "720p", n: "480p" },
  goodstream: { x: "1080p", h: "720p", n: "480p", l: "360p" },
  vidhide: { n: "720p", l: "480p" },
  wish: { x: "1080p", h: "1080p", n: "720p", l: "480p" },
  voe: { n: "720p", l: "360p" }
};

function nowMs() {
  return Date.now ? Date.now() : new Date().getTime();
}

function extend(base, extra) {
  var out = {};
  var k;
  if (base) {
    for (k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    }
  }
  if (extra) {
    for (k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
    }
  }
  return out;
}

function isDoodStream(stream) {
  if (!stream) return false;
  return /dood/i.test(stream.servidor || "") || ES_DOOD.test(stream.url || "");
}

// ── Gestion de cache en segundo plano (Opcion 2) ──

function getFromCache(cacheKey) {
  var entry = STREAM_CACHE[cacheKey];
  if (!entry) return null;
  if (nowMs() - entry.ts >= CACHE_TTL_MS || !entry.items || !entry.items.length) {
    delete STREAM_CACHE[cacheKey];
    return null;
  }
  return entry;
}

function saveToCache(cacheKey, titulo, items) {
  if (!cacheKey || !items || !items.length) return;
  var now = nowMs();
  var entry = STREAM_CACHE[cacheKey];
  if (!entry || (now - entry.ts >= CACHE_TTL_MS)) {
    var keys = Object.keys(STREAM_CACHE);
    if (keys.length >= MAX_CACHE_KEYS) {
      var oldestKey = keys[0];
      var oldestTs = STREAM_CACHE[oldestKey] ? STREAM_CACHE[oldestKey].ts : now;
      for (var k = 1; k < keys.length; k++) {
        if (STREAM_CACHE[keys[k]] && STREAM_CACHE[keys[k]].ts < oldestTs) {
          oldestKey = keys[k];
          oldestTs = STREAM_CACHE[keys[k]].ts;
        }
      }
      delete STREAM_CACHE[oldestKey];
    }
    entry = { ts: now, titulo: titulo || FUENTE, items: [] };
    STREAM_CACHE[cacheKey] = entry;
  } else {
    entry.ts = now;
    if (titulo && titulo !== FUENTE && entry.titulo === FUENTE) {
      entry.titulo = titulo;
    }
  }

  var existing = {};
  for (var i = 0; i < entry.items.length; i++) {
    existing[entry.items[i].url] = true;
  }
  for (var j = 0; j < items.length; j++) {
    var s = items[j];
    if (s && s.url && !existing[s.url]) {
      existing[s.url] = true;
      entry.items.push(s);
    }
  }
}

function withTimeout(promise, ms, fallback) {
  if (!HAS_TIMERS) {
    return Promise.resolve(promise).catch(function () { return fallback; });
  }
  return new Promise(function (resolve) {
    var done = false;
    var timer = setTimeout(function () {
      if (!done) {
        done = true;
        resolve(fallback);
      }
    }, ms);
    Promise.resolve(promise).then(function (v) {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(v);
      }
    }, function () {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(fallback);
      }
    });
  });
}

// Colector rapido:
// - Doodstream se guarda en collected pero NO suma a fastCount (no dispara el corte)
// - Lo que termine despues de devolver se envia a onLate para guardarse en cache de fondo
function collectFast(promises, minStreams, graceMs, maxWaitMs, onLate) {
  if (!promises || !promises.length) return Promise.resolve([]);
  if (!HAS_TIMERS) {
    return Promise.all(promises).then(function (lists) {
      var all = [];
      for (var i = 0; i < lists.length; i++) {
        if (lists[i] && lists[i].length) all = all.concat(lists[i]);
      }
      return all;
    });
  }
  return new Promise(function (resolve) {
    var collected = [];
    var fastCount = 0;
    var pending = promises.length;
    var done = false;
    var graceTimer = null;
    var maxTimer = setTimeout(finish, maxWaitMs || COLLECT_MAX_MS);

    function finish() {
      if (done) return;
      done = true;
      if (graceTimer) clearTimeout(graceTimer);
      clearTimeout(maxTimer);
      resolve(collected);
    }

    for (var i = 0; i < promises.length; i++) {
      Promise.resolve(promises[i]).then(function (items) {
        if (done) {
          if (items && items.length && typeof onLate === "function") {
            onLate(items);
          }
          return;
        }
        if (items && items.length) {
          for (var j = 0; j < items.length; j++) {
            if (items[j] && items[j].url) {
              collected.push(items[j]);
              if (!isDoodStream(items[j])) {
                fastCount++;
              }
            }
          }
          if (fastCount >= minStreams) {
            finish();
            return;
          }
          if (!graceTimer && fastCount > 0 && graceMs > 0) {
            graceTimer = setTimeout(finish, graceMs);
          }
        }
        pending--;
        if (pending <= 0) finish();
      }, function () {
        if (done) return;
        pending--;
        if (pending <= 0) finish();
      });
    }
  });
}

// ── Red compatible con __native_fetch (Nuvio) y fetch estandar ──

var caidos = {};

function traerCrudo(url, opciones) {
  var o = extend({}, opciones);
  var metodo = String(o.method || "GET").toUpperCase();
  var hdrs = extend({
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-MX,es;q=0.9,en;q=0.8"
  }, o.headers);

  if (typeof __native_fetch === "function") {
    var strHeaders = {};
    var k;
    for (k in hdrs) {
      if (Object.prototype.hasOwnProperty.call(hdrs, k)) strHeaders[k] = String(hdrs[k]);
    }
    var cuerpo = (o.body === undefined || o.body === null) ? null : String(o.body);
    return Promise.resolve().then(function () {
      return __native_fetch(
        url,
        metodo,
        JSON.stringify(strHeaders),
        cuerpo === null ? "none" : "text",
        cuerpo || "",
        o.redirect !== "manual"
      );
    }).then(function (raw) {
      var d = JSON.parse(raw);
      return {
        ok: !!d.ok,
        status: d.status || 0,
        url: d.url || url,
        body: d.body || ""
      };
    });
  }

  var fetchOpts = { method: metodo, headers: hdrs };
  if (o.body !== undefined && o.body !== null) fetchOpts.body = String(o.body);
  return fetch(url, fetchOpts).then(function (r) {
    return r.text().then(function (txt) {
      return {
        ok: !!r.ok,
        status: r.status || 0,
        url: r.url || url,
        body: txt || ""
      };
    });
  });
}

function pedir(url, opciones, ms) {
  var host = dominio(url);
  if (!host || caidos[host]) return Promise.resolve(null);
  var t0 = nowMs();
  var req = traerCrudo(url, opciones).then(function (r) {
    if (!r || !r.status) {
      caidos[host] = true;
      return null;
    }
    r.ms = Math.round(nowMs() - t0);
    return r;
  }).catch(function () {
    caidos[host] = true;
    return null;
  });
  return withTimeout(req, ms || EMBED_TIMEOUT_MS, null);
}

function texto(url, opciones, ms) {
  return pedir(url, opciones, ms).then(function (r) {
    return (r && r.ok) ? r.body : "";
  });
}

function json(url, opciones, ms) {
  return texto(url, opciones, ms).then(function (t) {
    if (!t) return null;
    try { return JSON.parse(t); } catch (e) { return null; }
  });
}

// ── Utilidades de texto, URL y Base64 (ES5 puro) ──

function origen(url) {
  var m = String(url || "").match(/^(https?:\/\/[^/?#]+)/i);
  return m ? m[1] : "";
}

function dominio(url) {
  var m = String(url || "").match(/^(?:https?:)?\/\/([^/?#:]+)/i);
  return m ? m[1].toLowerCase() : "";
}

function entidades(t) {
  return String(t || "")
    .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
    .replace(/&([a-z]+);/gi, function (x, n) {
      return Object.prototype.hasOwnProperty.call(ENTIDADES, n) ? ENTIDADES[n] : x;
    });
}

function absoluta(url, base) {
  if (!url) return "";
  var u = entidades(String(url).trim().replace(/\\\//g, "/"));
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.indexOf("/") === 0) return origen(base) + u;
  var b = String(base || "").replace(/[?#].*$/, "");
  return (/^https?:\/\/[^/]+$/i.test(b) ? (b + "/") : b.replace(/[^/]*$/, "")) + u;
}

function limpiarHtml(t) {
  return entidades(String(t || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function normalizar(t) {
  var s = String(t || "");
  if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return s.toLowerCase().replace(/&/g, " y ").replace(/[^a-z0-9]+/g, " ").trim();
}

function slug(t) {
  return normalizar(t).replace(/\s+/g, "-");
}

function safeAtob(str) {
  var s = String(str || "").replace(/\s+/g, "");
  if (!s) return "";
  if (typeof atob === "function") {
    try { return atob(s); } catch (e) {}
  }
  s = s.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  var out = "";
  var i = 0;
  while (i < s.length) {
    var c1 = B64_CHARS.indexOf(s.charAt(i++));
    var c2 = i < s.length ? B64_CHARS.indexOf(s.charAt(i++)) : -1;
    var c3 = i < s.length ? B64_CHARS.indexOf(s.charAt(i++)) : -1;
    var c4 = i < s.length ? B64_CHARS.indexOf(s.charAt(i++)) : -1;
    if (c1 < 0 || c2 < 0) break;
    out += String.fromCharCode(((c1 << 2) | (c2 >> 4)) & 255);
    if (c3 >= 0) {
      out += String.fromCharCode((((c2 & 15) << 4) | (c3 >> 2)) & 255);
      if (c4 >= 0) out += String.fromCharCode((((c3 & 3) << 6) | c4) & 255);
    }
  }
  return out;
}

function desempacar(html) {
  var salida = [];
  var patron = /eval\(function\(p,a,c,k,e,[a-z]\)\{[\s\S]*?\}\s*\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/g;
  var digitos = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  var m;
  while ((m = patron.exec(String(html || "")))) {
    var base = parseInt(m[2], 10);
    var palabras = m[4].split("|");
    salida.push(m[1].replace(/\\'/g, "'").replace(/\b\w+\b/g, function (tok) {
      var n = 0;
      for (var i = 0; i < tok.length; i++) {
        var v = digitos.indexOf(tok.charAt(i));
        if (v < 0 || v >= base) return tok;
        n = n * base + v;
      }
      return (n >= 0 && n < palabras.length && palabras[n]) ? palabras[n] : tok;
    }));
  }
  return salida.join("\n");
}

function calidadTexto(t) {
  var s = String(t || "");
  if (/2160|4k|uhd/i.test(s)) return "4K";
  var m = s.match(/(1440|1080|720|480|360|240)\s*p?/i);
  return m ? (m[1] + "p") : "";
}

function calidadUrlset(url) {
  var u = String(url || "");
  var familia = /vimeos/.test(u) ? "vimeos"
    : /goodstream/.test(u) ? "goodstream"
    : /cloudwindow-route/.test(u) ? "voe"
    : /minochinos|vidhide|dintezuvio|dramiyos/.test(u) ? "vidhide"
    : /premilkyway|hlswish|vibuxer|streamwish/.test(u) ? "wish" : "";
  var m = u.match(/_,([a-z,]+),\.urlset/);
  if (familia && m) {
    var partes = m[1].split(",");
    var orden = ["x", "o", "h", "n", "l"];
    for (var i = 0; i < orden.length; i++) {
      if (partes.indexOf(orden[i]) !== -1 && CALIDADES_URLSET[familia][orden[i]]) {
        return CALIDADES_URLSET[familia][orden[i]];
      }
    }
  }
  return calidadTexto((u.match(/[_\-/](\d{3,4})p/) || [])[0] || "");
}

function audioDe(t) {
  var s = normalizar(t);
  if (!s) return "";
  if (/latino|\blat\b|latam|mexic|\bmx\b|419|doblaje latino/.test(s)) return "Latino";
  if (/castellano|espana|\bcast\b|\besp\b|\bes es\b/.test(s)) return "Castellano";
  if (/subtitulad|\bvose\b|\bsub\b|\bsubs\b|\bvo\b|japones|ingles|english|original/.test(s)) return "Subtitulado";
  if (/espanol|spanish/.test(s)) return "Español";
  return "";
}

function audioCodigo(codigo) {
  var map = { LAT: "Latino", ESP: "Castellano", CAS: "Castellano", SUB: "Subtitulado", "0": "Latino", "1": "Castellano", "2": "Subtitulado" };
  return map[String(codigo || "").toUpperCase()] || "";
}

function pesoCalidad(c) {
  if (/4k/i.test(c)) return 2160;
  var m = String(c || "").match(/(\d{3,4})p/i);
  return m ? parseInt(m[1], 10) : 0;
}

function pesoAudio(a) {
  if (a === "Latino") return 3;
  if (a === "Español") return 2;
  if (a === "Castellano") return 1;
  return 0;
}

function enlace(url, servidor, headers, calidad, ms) {
  if (!url || !/^https?:\/\//i.test(url)) return [];
  return [{
    url: url,
    servidor: servidor,
    headers: headers || { "User-Agent": UA },
    calidad: calidad || calidadUrlset(url) || "",
    ms: ms || 0
  }];
}

function buscarVideo(t, base) {
  var fuentes = [
    /["']?hls[24]["']?\s*:\s*["']([^"']+)["']/i,
    /sources\s*:\s*\[\s*\{\s*(?:src|file)\s*:\s*["']([^"']+)["']/i,
    /file\s*:\s*["']([^"']+\.(?:m3u8|mp4|txt)[^"']*)["']/i,
    /["']file["']\s*:\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i,
    /sources\s*:\s*\[\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i,
    /src\s*:\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i,
    /["'](https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)["']/i,
    /["'](https?:\/\/[^"'\s]+\.mp4[^"'\s]*)["']/i
  ];
  var s = String(t || "");
  for (var i = 0; i < fuentes.length; i++) {
    var m = s.match(fuentes[i]);
    if (m && m[1]) return absoluta(m[1], base);
  }
  return "";
}

function conClases(html, clases) {
  var cuerpo = String(html || "");
  var inicios = [];
  var patron = /<[a-z][a-z0-9]*\b[^>]*?\bclass\s*=\s*["']([^"']*)["'][^>]*>/gi;
  var m;
  while ((m = patron.exec(cuerpo))) {
    var tiene = m[1].split(/\s+/);
    var ok = true;
    for (var i = 0; i < clases.length; i++) {
      if (tiene.indexOf(clases[i]) === -1) { ok = false; break; }
    }
    if (ok) inicios.push(m.index);
  }
  var res = [];
  for (var j = 0; j < inicios.length; j++) {
    res.push(cuerpo.slice(inicios[j], j + 1 < inicios.length ? inicios[j + 1] : cuerpo.length));
  }
  return res;
}

// ── Resolvers rapidos (sin PoW pesados) ──

function descifrarVoe(cifrado, ruidos) {
  var t = String(cifrado || "").replace(/[a-zA-Z]/g, function (c) {
    var tope = c <= "Z" ? 90 : 122;
    var n = c.charCodeAt(0) + 13;
    return String.fromCharCode(n <= tope ? n : n - 26);
  });
  var listaRuidos = ruidos || ["@$", "^^", "~@", "%?", "*~", "!!", "#&"];
  for (var i = 0; i < listaRuidos.length; i++) {
    t = t.split(listaRuidos[i]).join("");
  }
  var paso = safeAtob(t);
  if (!paso) return null;
  var movido = "";
  for (var j = 0; j < paso.length; j++) {
    movido += String.fromCharCode(paso.charCodeAt(j) - 3);
  }
  var finalTxt = safeAtob(movido.split("").reverse().join(""));
  try { return JSON.parse(finalTxt); } catch (e) { return null; }
}

function resolverVoe(url, referer) {
  var t0 = nowMs();
  function seguir(actual, intento) {
    var ref = (intento === 0 && referer) ? referer : actual;
    return pedir(actual, { headers: { Referer: ref } }, EMBED_TIMEOUT_MS).then(function (r) {
      if (!r || !r.ok || !r.body) return [];
      var html = r.body;
      var curUrl = r.url || actual;
      var salto = html.length < 4000 && html.match(/window\.location\.href\s*=\s*['"]([^'"]+)['"]/i);
      if (salto && intento < 2) {
        return seguir(absoluta(salto[1], curUrl), intento + 1);
      }
      if (/altcha-widget/i.test(html) && !/<script type="application\/json">/i.test(html)) {
        return [];
      }
      var bloque = html.match(/<script type="application\/json">([\s\S]*?)<\/script>(?:\s*<script[^>]*src=["']([^"']+)["'])?/i);
      if (bloque) {
        var cifrado = "";
        try {
          var dato = JSON.parse(bloque[1].trim());
          cifrado = Array.isArray(dato) ? dato[0] : dato;
        } catch (e) {}
        var datos = cifrado ? descifrarVoe(cifrado) : null;
        if (datos && (datos.source || datos.direct_access_url)) {
          return enlace(datos.source || datos.direct_access_url, "Voe", { Referer: curUrl, "User-Agent": UA }, "", Math.round(nowMs() - t0));
        }
        if (!datos && cifrado && bloque[2]) {
          return texto(absoluta(bloque[2], curUrl), { headers: { Referer: curUrl } }, 2200).then(function (js) {
            var lista = (js.match(/\[(?:\s*'[^']{1,10}'\s*,?){4,12}\]/) || js.match(/\[(?:\s*"[^"]{1,10}"\s*,?){4,12}\]/) || [])[0];
            if (!lista) return [];
            var tokens = (lista.match(/['"]([^'"]{1,10})['"]/g) || []).map(function (x) { return x.slice(1, -1); });
            var d2 = descifrarVoe(cifrado, tokens);
            var v2 = d2 && (d2.source || d2.direct_access_url);
            return enlace(v2, "Voe", { Referer: curUrl, "User-Agent": UA }, "", Math.round(nowMs() - t0));
          });
        }
      }
      var directo = html.match(/['"]hls['"]\s*:\s*['"]([^'"]+)['"]/i);
      if (directo && directo[1]) {
        var v = /^aHR0/.test(directo[1]) ? safeAtob(directo[1]) : directo[1];
        return enlace(v, "Voe", { Referer: curUrl, "User-Agent": UA }, "", Math.round(nowMs() - t0));
      }
      return enlace(buscarVideo(html, curUrl), "Voe", { Referer: curUrl, "User-Agent": UA }, "", Math.round(nowMs() - t0));
    });
  }
  return seguir(url, 0);
}

function extraerLinksEmpaquetado(html, url) {
  var codigo = desempacar(html) + "\n" + html;
  var links = codigo.match(/links\s*=\s*(\{[^}]+\})/);
  var video = "";
  if (links) {
    try {
      var o = JSON.parse(links[1].replace(/'/g, '"'));
      video = o.hls4 || o.hls3 || o.hls2 || o.hls || "";
    } catch (e) {}
  }
  if (!video) {
    var bloque = codigo.match(/\{[^{}]*["']?hls[234]["']?\s*:\s*["']([^"']+)["'][^{}]*\}/);
    if (bloque) {
      var opts = {};
      var par = /["']?(hls[234])["']?\s*:\s*["']([^"']+)["']/g;
      var m;
      while ((m = par.exec(bloque[0]))) opts[m[1]] = m[2];
      video = opts.hls4 || opts.hls3 || opts.hls2 || "";
    }
  }
  return absoluta(video || buscarVideo(codigo, url), url);
}

function resolverEmpaquetado(url, servidor, referer, siguiendo) {
  var t0 = nowMs();
  var propio = origen(url) + "/";
  var ref = referer || propio;
  return texto(url, { headers: extend(HUELLA, { Referer: ref }) }, EMBED_TIMEOUT_MS).then(function (html) {
    if (!html) return [];
    var video = extraerLinksEmpaquetado(html, url);
    if (video) {
      return enlace(video, servidor, extend(HUELLA, { Referer: propio, Origin: origen(url) }), "", Math.round(nowMs() - t0));
    }
    var marco = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    if (marco && !siguiendo) {
      return resolverEmpaquetado(absoluta(marco[1], url), servidor, url, true);
    }
    return [];
  });
}

function resolverStreamwish(url, referer) {
  var destino = url.replace("hglink.to", "vibuxer.com");
  var ref = referer || "https://embed69.org/";
  return resolverEmpaquetado(destino, "StreamWish", ref, false).then(function (res) {
    if (res && res.length) return res;
    if (destino !== url) return resolverEmpaquetado(url, "StreamWish", ref, true);
    var id = url.replace(/[?#].*$/, "").split("/").filter(Boolean).pop().replace(/\.html$/, "");
    if (!id) return [];
    var mirror = dominio(url) === "vibuxer.com" ? ("https://streamwish.to/e/" + id) : ("https://vibuxer.com/e/" + id);
    return resolverEmpaquetado(mirror, "StreamWish", ref, true);
  });
}

function resolverGoodstream(url) {
  var t0 = nowMs();
  return texto(url, { headers: { Referer: "https://goodstream.one" } }, EMBED_TIMEOUT_MS).then(function (html) {
    var m = html.match(/file:\s*"([^"]+)"/) || html.match(/file\s*:\s*'([^']+)'/);
    return enlace(m && m[1], "GoodStream", { Referer: url, Origin: "https://goodstream.one", "User-Agent": UA }, "", Math.round(nowMs() - t0));
  });
}

function resolverLacloud(url, referer) {
  var t0 = nowMs();
  return texto(url, { headers: { Referer: referer || (origen(url) + "/") } }, EMBED_TIMEOUT_MS).then(function (html) {
    var m = html.match(/const src\s*=\s*["']([^"']+)["']/);
    return enlace(m && m[1], "LaCloud", { Referer: url, "User-Agent": UA }, "", Math.round(nowMs() - t0));
  });
}

function resolverDood(url, referer) {
  var t0 = nowMs();
  var embed = url.replace("dsvplay.com", "d0000d.com").replace(/\/(d|f|download)\//, "/e/");
  return pedir(embed, { headers: extend(HUELLA, { Referer: referer || embed }) }, EMBED_TIMEOUT_MS).then(function (r) {
    if (!r || !r.ok || !r.body) return [];
    var m = r.body.match(/\/pass_md5\/[\w-]+\/([\w-]+)/);
    if (!m) return [];
    var finalUrl = r.url || embed;
    var base = origen(finalUrl);
    return texto(base + m[0], { headers: extend(HUELLA, { Referer: finalUrl }) }, 2500).then(function (prefijo) {
      prefijo = String(prefijo || "").trim();
      if (!/^https?:/.test(prefijo)) return [];
      var letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
      var azar = "";
      for (var i = 0; i < 10; i++) azar += letras.charAt(Math.floor(Math.random() * letras.length));
      return enlace(prefijo + azar + "?token=" + m[1] + "&expiry=" + nowMs(), "Doodstream", extend(HUELLA, { Referer: base + "/" }), "", Math.round(nowMs() - t0));
    });
  });
}

function resolverStreamtape(url) {
  var t0 = nowMs();
  return texto(url.replace("/v/", "/e/"), {}, EMBED_TIMEOUT_MS).then(function (html) {
    var m = html.match(/getElementById\(['"](?:robotlink|ideoooolink|botlink)['"]\)\.innerHTML\s*=\s*['"]([^'"]+)['"]\s*\+\s*\(?['"]([^'"]+)['"]\)?(?:\.substring\((\d+)\))?(?:\.substring\((\d+)\))?/);
    if (!m) return [];
    var resto = m[2];
    if (m[3]) resto = resto.substring(parseInt(m[3], 10));
    if (m[4]) resto = resto.substring(parseInt(m[4], 10));
    var video = ("https:" + m[1] + resto + "&stream=1").replace("https:https:", "https:");
    return enlace(video, "Streamtape", { Referer: "https://streamtape.com/", "User-Agent": UA }, "", Math.round(nowMs() - t0));
  });
}

function resolverUqload(url, referer) {
  var t0 = nowMs();
  var embed = /embed-/.test(url) ? url : url.replace(/\.(?:com|co|io|net|ws|to|cx|bz)\/(?!embed-)/, function (s) { return s + "embed-"; });
  return texto(embed, { headers: { Referer: referer || embed } }, EMBED_TIMEOUT_MS).then(function (html) {
    var m = html.match(/sources\s*:\s*\[\s*["']([^"']+)["']/);
    return enlace(m && m[1], "Uqload", { Referer: origen(embed) + "/", "User-Agent": UA }, "", Math.round(nowMs() - t0));
  });
}

function resolverOkru(url) {
  var t0 = nowMs();
  var id = (url.match(/(?:videoembed|video)\/([\d-]+)/) || [])[1];
  if (!id) return Promise.resolve([]);
  var cab = { Referer: "https://ok.ru/", "User-Agent": UA };
  return texto("https://ok.ru/videoembed/" + id, {}, EMBED_TIMEOUT_MS).then(function (html) {
    var m = html.match(/data-options=(["'])(\{[\s\S]+?\})\1/);
    if (!m) return [];
    var opciones;
    try { opciones = JSON.parse(entidades(m[2])); } catch (e) { return []; }
    if (opciones.isExternalPlayer) return [];
    var vars = opciones.flashvars || {};
    var metaPromise;
    if (vars.metadata) {
      try {
        metaPromise = Promise.resolve(typeof vars.metadata === "string" ? JSON.parse(vars.metadata) : vars.metadata);
      } catch (e) { return []; }
    } else if (vars.metadataUrl) {
      metaPromise = json(decodeURIComponent(vars.metadataUrl), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: "https://ok.ru/" },
        body: vars.location ? ("st.location=" + encodeURIComponent(vars.location)) : ""
      }, 2500);
    } else {
      return [];
    }
    return metaPromise.then(function (meta) {
      if (!meta) return [];
      var orden = { ultra: "4K", quad: "1440p", full: "1080p", hd: "720p", sd: "480p", low: "360p", lowest: "240p", mobile: "144p" };
      var videos = (meta.videos || []).filter(function (v) { return v.url && orden[v.name]; });
      if (videos.length) {
        videos.sort(function (a, b) { return pesoCalidad(orden[b.name]) - pesoCalidad(orden[a.name]); });
        return enlace(absoluta(videos[0].url, "https://ok.ru/"), "OK.ru", cab, orden[videos[0].name], Math.round(nowMs() - t0));
      }
      return enlace(meta.hlsManifestUrl || meta.ondemandHls, "OK.ru", cab, "", Math.round(nowMs() - t0));
    });
  });
}

function resolverVimeos(url, referer) {
  var t0 = nowMs();
  var embed = /embed-/.test(url) ? url : url.replace(/vimeos\.net\//, "vimeos.net/embed-");
  var casa = origen(embed);
  var cabeceras = { Referer: casa + "/", Origin: casa, "User-Agent": UA };
  return texto(embed, { headers: { Referer: referer || "https://la.movie/tv/" } }, EMBED_TIMEOUT_MS).then(function (html) {
    if (!html) return [];
    var formulario = html.match(/<form[^>]+id=["']playback["'][^>]*>([\s\S]*?)<\/form>/i);
    var paginaPromise;
    if (formulario) {
      var accion = (formulario[0].match(/action=["']([^"']+)["']/i) || [])[1] || embed;
      var campos = [];
      var entradas = formulario[1].match(/<input[^>]*>/gi) || [];
      for (var i = 0; i < entradas.length; i++) {
        var nombre = (entradas[i].match(/name=["']([^"']+)["']/i) || [])[1];
        if (nombre) {
          var val = (entradas[i].match(/value=["']([^"']*)["']/i) || [])[1] || "";
          campos.push(encodeURIComponent(nombre) + "=" + encodeURIComponent(val));
        }
      }
      paginaPromise = texto(absoluta(accion, embed), {
        method: "POST",
        body: campos.join("&"),
        headers: { Referer: embed, Origin: casa, "Content-Type": "application/x-www-form-urlencoded" }
      }, 2500).then(function (resp) { return resp || html; });
    } else {
      paginaPromise = Promise.resolve(html);
    }
    return paginaPromise.then(function (pag) {
      var cred = (pag.match(/XVSPlaybackGuard\.create\(\{[^}]*"credential"\s*:\s*"([0-9a-f]{64})"/) || [])[1];
      if (cred) cabeceras["X-XVS-Playback"] = cred;
      var codigo = desempacar(pag) + "\n" + pag;
      var video = (codigo.match(/XVSPlaybackGuard\.create\(\{[^}]*"url"\s*:\s*"([^"]+)"/) ||
        codigo.match(/file\s*:\s*["']([^"']+\.m3u8[^"']*)["']/) ||
        codigo.match(/["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/) || [])[1];
      return enlace(absoluta(video, embed), "Vimeos", cabeceras, "", Math.round(nowMs() - t0));
    });
  });
}

function resolverVidmoly(url) {
  var t0 = nowMs();
  return texto(url, { headers: { Referer: "https://vidmoly.me/" } }, EMBED_TIMEOUT_MS).then(function (html) {
    var marco = html.match(/<iframe[^>]+src=["']([^"']*(?:embed-|vidmoly\.biz)[^"']*)["']/i);
    var p = marco ? texto(absoluta(marco[1], url), { headers: { Referer: url } }, 2500) : Promise.resolve(html);
    return p.then(function (pag) {
      var m = pag.match(/file\s*:\s*["']([^"']+)["']/);
      return enlace(m && m[1], "VidMoly", { Referer: "https://vidmoly.me/", "User-Agent": UA }, "", Math.round(nowMs() - t0));
    });
  });
}

function resolverVidstack(url, referer) {
  if (!CryptoJS) return Promise.resolve([]);
  var t0 = nowMs();
  var base = origen(url);
  var id = url.indexOf("#") !== -1
    ? url.split("#").pop().replace(/^\//, "").split("&")[0]
    : ((url.match(/[?&]id=([^&#]+)/) || [])[1] || url.replace(/[?#].*$/, "").split("/").filter(Boolean).pop());
  var fija = CryptoJS.enc.Utf8.parse("kiemtienmua911ca");
  var cabeceras = { Referer: base + "/", Origin: base, "User-Agent": UA };

  function abrirHex(cifrado, ivStr) {
    try {
      var claro = CryptoJS.AES.decrypt(
        { ciphertext: CryptoJS.enc.Hex.parse(cifrado) },
        fija,
        { iv: CryptoJS.enc.Utf8.parse(ivStr), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
      ).toString(CryptoJS.enc.Utf8);
      return (claro && claro.indexOf("{") !== -1) ? claro : "";
    } catch (e) { return ""; }
  }

  return texto(base + "/api/v1/video?id=" + encodeURIComponent(id) + "&w=1920&h=1080&r=" + dominio(referer || ""), { headers: cabeceras }, EMBED_TIMEOUT_MS).then(function (hex) {
    hex = String(hex || "").trim();
    var claro = "";
    if (/^[0-9a-f]+$/i.test(hex)) {
      claro = abrirHex(hex, "1234567890oiuytr") || abrirHex(hex, "0123456789abcdef");
    }
    if (!claro) return [];
    var d = {};
    try { d = JSON.parse(claro); } catch (e) {
      d = { source: (claro.match(/"source"\s*:\s*"([^"]+)"/) || [])[1] || "" };
    }
    var src = d.source || d.cfNative || d.hlsVideoTiktok || d.url || (d.sources && d.sources[0] && d.sources[0].file);
    if (!src) return [];
    var u = absoluta(String(src).replace(/\\\//g, "/"), base);
    if (/\.txt(\?|$)/.test(u)) u += "#index.m3u8";
    return enlace(u, "Rpmvid", cabeceras, "", Math.round(nowMs() - t0));
  });
}

function leerEmbed69(html) {
  var bloque = String(html || "").match(/dataLink\s*=\s*(\[[\s\S]*?\]);/);
  if (!bloque) return [];
  var grupos = [];
  try { grupos = JSON.parse(bloque[1]); } catch (e) { return []; }
  var reto = (html.match(/POW_CHALLENGE\s*=\s*'([^']+)'/) || [])[1];
  if (reto) return [];
  var salida = [];
  for (var i = 0; i < grupos.length; i++) {
    var audio = audioCodigo(grupos[i].video_language);
    var embeds = grupos[i].sortedEmbeds || [];
    for (var j = 0; j < embeds.length; j++) {
      var e = embeds[j];
      if (!e.link || e.servername === "download" || EVITAR.test(e.link)) continue;
      if (/^https?:\/\//.test(e.link)) salida.push({ url: e.link, audio: audio });
    }
  }
  return salida;
}

function leerXupalace(html) {
  var salida = [];
  var patron = /go_to_player(?:Vast)?\('(https?:\/\/[^']+)'[^)]*\)[^<]*?(?:data-lang="(\d+)")?/g;
  var m;
  while ((m = patron.exec(String(html || "")))) {
    if (!EVITAR.test(m[1])) {
      salida.push({ url: m[1], audio: m[2] != null ? audioCodigo(m[2]) : "" });
    }
  }
  return salida;
}

function resolverGenerico(url, servidor, referer, profundidad) {
  var t0 = nowMs();
  return texto(url, { headers: extend(HUELLA, { Referer: referer || (origen(url) + "/") }) }, 2800).then(function (html) {
    if (!html) return [];
    if ((profundidad || 0) < 1 && /dataLink\s*=\s*\[/.test(html)) {
      return resolverAgregado(leerEmbed69(html), url, (profundidad || 0) + 1);
    }
    if ((profundidad || 0) < 1 && /go_to_player/.test(html)) {
      return resolverAgregado(leerXupalace(html), url, (profundidad || 0) + 1);
    }
    if (/<script type="application\/json">/i.test(html)) {
      return resolverVoe(url, referer);
    }
    var codigo = desempacar(html) + "\n" + html;
    var video = buscarVideo(codigo, url) || (html.match(/<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i) || [])[1];
    return enlace(absoluta(video, url), servidor, extend(HUELLA, { Referer: origen(url) + "/" }), "", Math.round(nowMs() - t0));
  });
}

// Tabla de servidores con prioridad (menor = mas rapido y preferido)
var SERVIDORES = [
  [/streamwish|swdyu|wishembed|playerwish|strwish|swhoi|wishfast|sfastwish|hlswish|embedwish|awish|dwish|streamhg|hglink|habetar|mwish|kswplayer|swiftplayers|hanerix|cdnwish|flaswish|obeywish|davioad|jodwish|ghbrisk|dhcplay|iplayerhls|cybervynx|dumbalag|wishonly|streamwishplayer|asnwish|nekowish|neko-stream|multimovies|streamhls|vibuxer|premilkyway/i, "StreamWish", 1, resolverStreamwish],
  [/vidhide|filelions|ryderjet|dintezuvio|mivalyo|dhtpre|peytonepre|smoothpre|vidhidepre|louishide|lylxan|movearnpre|kinoger|alions|azipcdn|nikaplayer|fviplions|vidhidevip|niikaplayerr|callistanise|dinisglows|vidhideplus|vidhidehub|dingtezuni|minochinos|dramiyos/i, "VidHide", 2, function (u, r) { return resolverEmpaquetado(u, "VidHide", r, false); }],
  [/voe\.sx|voe-unblock|voeunbl|voeun|v-o-e|voe\./i, "Voe", 3, resolverVoe],
  [/goodstream/i, "GoodStream", 4, function (u) { return resolverGoodstream(u); }],
  [/earnvids|earnl\.|vidnova|streamfort/i, "EarnVids", 4, function (u, r) { return resolverEmpaquetado(u, "EarnVids", r, true); }],
  [/lacloud/i, "LaCloud", 4, resolverLacloud],
  [/uqload|uqloads/i, "Uqload", 5, resolverUqload],
  [/streamtape|strtape|stape|tapecontent|streamta\.pe|strcloud|streamadblock/i, "Streamtape", 5, function (u) { return resolverStreamtape(u); }],
  [/fastream/i, "Fastream", 6, function (u, r) { return resolverEmpaquetado(u, "Fastream", r, true); }],
  [/rpmvid|rpmplay|rpmshare|upns\.|vidstack|cubeembed|uns\.bio|p2pplay|4meplayer|p2pstream|strp2p/i, "Rpmvid", 6, resolverVidstack],
  [/ok\.ru|odnoklassniki/i, "OK.ru", 7, function (u) { return resolverOkru(u); }],
  [/vimeos/i, "Vimeos", 7, resolverVimeos],
  [/vidmoly/i, "VidMoly", 7, function (u) { return resolverVidmoly(u); }],
  [/lulustream|luluvdo|lulu\.st|luluvid/i, "LuluStream", 7, function (u, r) { return resolverEmpaquetado(u, "LuluStream", r, true); }],
  [/upstream/i, "Upstream", 8, function (u, r) { return resolverEmpaquetado(u, "Upstream", r, true); }],
  [/mp4upload/i, "Mp4Upload", 8, function (u, r) { return resolverGenerico(u.replace(/mp4upload\.com\/(?!embed-)/, "mp4upload.com/embed-"), "Mp4Upload", r, 1); }],
  [/zilla-networks/i, "PlayerZilla", 3, function (u) { return Promise.resolve(enlace(u.replace("/play/", "/m3u8/"), "PlayerZilla", { Referer: "https://animeav1.com/", "User-Agent": UA }, "", 50)); }],
  [/pixeldrain/i, "Pixeldrain", 3, function (u) {
    var id = (u.match(/\/(?:u|l|api\/file)\/([\w-]+)/) || [])[1];
    return Promise.resolve(id ? enlace("https://pixeldrain.com/api/file/" + id + "?download", "Pixeldrain", { "User-Agent": UA }, "", 50) : []);
  }],
  [ES_DOOD, "Doodstream", 9, resolverDood]
];

function buscarServidor(host) {
  for (var i = 0; i < SERVIDORES.length; i++) {
    if (SERVIDORES[i][0].test(host)) return SERVIDORES[i];
  }
  return null;
}

function nombreServidor(url) {
  var h = dominio(url).replace(/^www\./, "");
  var s = buscarServidor(h);
  if (s) return s[1];
  var partes = h.split(".");
  var n = partes.length > 1 ? partes[partes.length - 2] : h;
  return n ? (n.charAt(0).toUpperCase() + n.slice(1)) : "Directo";
}

function prioridadEmbed(item) {
  var h = dominio(item.url);
  var s = buscarServidor(h);
  var srvRank = s ? s[2] : 8;
  var audioRank = 3 - pesoAudio(item.audio);
  return audioRank * 20 + srvRank;
}

function resolverAgregado(internos, origenUrl, profundidad) {
  var top = internos.slice(0, 4);
  var promesas = top.map(function (x) {
    return resolverUno(x.url, origenUrl, profundidad).then(function (lista) {
      return lista.map(function (s) {
        s.audio = s.audio || x.audio;
        return s;
      });
    });
  });
  return collectFast(promesas, 1, 0, 3200);
}

function resolverUno(url, referer, profundidad) {
  var nivel = profundidad || 0;
  if (!url || nivel > 1) return Promise.resolve([]);
  var u = absoluta(url, referer || "");
  if (!u || EVITAR.test(u)) return Promise.resolve([]);

  var uq = u.match(/uqlink\.php\?id=([A-Za-z0-9]+)/);
  if (uq) u = "https://uqload.com/embed-" + uq[1] + ".html";

  if (/\.(m3u8|mp4|mkv)(\?|#|$)/i.test(u)) {
    return Promise.resolve(enlace(u, nombreServidor(u), referer ? { Referer: referer, "User-Agent": UA } : { "User-Agent": UA }, "", 50));
  }

  var h = dominio(u);
  if (/embed69\./.test(h)) {
    return texto(u, { headers: { Referer: referer || "https://sololatino.net/" } }, 2800).then(function (html) {
      return resolverAgregado(leerEmbed69(html), u, nivel + 1);
    });
  }
  if (/xupalace\./.test(h) && /\/video\//.test(u)) {
    return texto(u, { headers: { Referer: "https://xupalace.org/" } }, 2800).then(function (html) {
      return resolverAgregado(leerXupalace(html), u, nivel + 1);
    });
  }

  var srv = buscarServidor(h);
  if (srv) {
    return srv[3](u, referer).catch(function () { return []; });
  }
  if (/^https?:\/\/[^/]+\/?#[\w-]+$/.test(u)) {
    return resolverVidstack(u, referer).catch(function () { return []; });
  }
  return resolverGenerico(u, nombreServidor(u), referer, nivel).catch(function () { return []; });
}

function resolverListaRapido(lista, onLate) {
  var vistos = {};
  var limpios = [];
  for (var i = 0; i < lista.length; i++) {
    var it = lista[i];
    if (!it || !it.url || EVITAR.test(it.url) || vistos[it.url]) continue;
    vistos[it.url] = true;
    limpios.push(it);
  }
  if (!limpios.length) return Promise.resolve([]);

  limpios.sort(function (a, b) { return prioridadEmbed(a) - prioridadEmbed(b); });
  var seleccionados = limpios.slice(0, MAX_EMBEDS_TO_TRY);

  var promesas = seleccionados.map(function (item) {
    return resolverUno(item.url, item.referer, 0).then(function (salida) {
      return salida.map(function (s) {
        return extend(s, {
          audio: s.audio || item.audio || "",
          calidad: s.calidad || item.calidad || ""
        });
      });
    }).catch(function () { return []; });
  });

  return collectFast(promesas, MIN_FAST_STREAMS, COLLECT_GRACE_MS, COLLECT_MAX_MS, onLate);
}

// ── Paso 1 (Rapido): API cuevana.unbuendato.com (1 sola llamada HTTP) ──

function metodoApi(id, esSerie, temporada, episodio) {
  var url = "https://cuevana.unbuendato.com/?id=" + encodeURIComponent(id);
  if (esSerie) url += "&season=" + temporada + "&episode=" + episodio;
  return json(url, { headers: { Referer: "https://cuevana.unbuendato.com/" } }, API_TIMEOUT_MS).then(function (r) {
    if (!r || !r.success || !r.languages) return [];
    var doblados = [];
    var subtitulados = [];
    var idiomas = Object.keys(r.languages);
    for (var i = 0; i < idiomas.length; i++) {
      var audio = audioDe(idiomas[i]);
      var servidores = r.languages[idiomas[i]] || {};
      var keys = Object.keys(servidores);
      for (var j = 0; j < keys.length; j++) {
        var link = servidores[keys[j]];
        if (!link || EVITAR.test(keys[j] + " " + link)) continue;
        var entry = { url: link, audio: audio || "Latino", referer: "https://cuevana.unbuendato.com/" };
        if (audio === "Subtitulado") subtitulados.push(entry);
        else doblados.push(entry);
      }
    }
    return doblados.length ? doblados : subtitulados;
  });
}

// ── Paso 2 (Solo en fallback): TMDB + cuevana-3.mx / wv3.cuevana3.eu / cuevana2 ──

function resolverImdbATmdb(rawId, esSerie) {
  var id = String(rawId || "").trim();
  if (!/^tt\d+$/.test(id)) return Promise.resolve(id);
  return json("https://api.themoviedb.org/3/find/" + id + "?api_key=" + TMDB_KEY + "&external_source=imdb_id", {}, 2500).then(function (f) {
    var r = f && (esSerie ? f.tv_results : f.movie_results);
    return (r && r[0] && r[0].id) ? String(r[0].id) : "";
  });
}

function datosTmdbLigero(id, esSerie) {
  var tipo = esSerie ? "tv" : "movie";
  var ruta = "https://api.themoviedb.org/3/" + tipo + "/" + id + "?api_key=" + TMDB_KEY;
  return Promise.all([
    json(ruta + "&language=es-MX", {}, 2200),
    json(ruta + "&language=en-US", {}, 2200)
  ]).then(function (res) {
    var a = res[0] || {};
    var b = res[1] || {};
    if (!res[0] && !res[1]) return null;
    return {
      id: id,
      titulo: a.title || a.name || b.title || b.name || "",
      ingles: b.title || b.name || "",
      original: a.original_title || a.original_name || b.original_title || b.original_name || "",
      anio: String(a.release_date || a.first_air_date || b.release_date || b.first_air_date || "").slice(0, 4)
    };
  });
}

function titulosPosibles(datos) {
  var vistos = {};
  var raw = [datos.titulo, datos.ingles, datos.original];
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var n = normalizar(raw[i]);
    if (n && !vistos[n]) {
      vistos[n] = true;
      out.push(raw[i]);
    }
  }
  return out;
}

function limpiarTitulo(t) {
  var n = normalizar(String(t || "").replace(/\([^)]*\)|\[[^\]]*\]/g, " "));
  var partes = n.split(" ").filter(function (p) { return !RELLENO[p]; });
  return partes.length ? partes.join(" ") : n;
}

function parecido(a, b) {
  var x = limpiarTitulo(a);
  var y = limpiarTitulo(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  var corto = x.length <= y.length ? x : y;
  var largo = x.length <= y.length ? y : x;
  var contiene = (" " + largo + " ").indexOf(" " + corto + " ") !== -1 ? (0.6 + (0.4 * corto.length) / largo.length) : 0;
  var px = {};
  var pxCount = 0;
  var arrX = x.split(" ");
  for (var i = 0; i < arrX.length; i++) {
    if (arrX[i] && !VACIAS[arrX[i]] && !px[arrX[i]]) { px[arrX[i]] = 1; pxCount++; }
  }
  var py = {};
  var pyCount = 0;
  var comunes = 0;
  var arrY = y.split(" ");
  for (var j = 0; j < arrY.length; j++) {
    if (arrY[j] && !VACIAS[arrY[j]] && !py[arrY[j]]) {
      py[arrY[j]] = 1;
      pyCount++;
      if (px[arrY[j]]) comunes++;
    }
  }
  var palabras = (pxCount && pyCount) ? (comunes / Math.max(pxCount, pyCount)) : 0;
  return Math.max(contiene, palabras);
}

function metodoMx(datos, esSerie, temporada, episodio) {
  var nombre = slug(datos.ingles || datos.titulo) || "ver";
  var pagina = esSerie
    ? (ESPEJO_MX + "/serie/" + datos.id + "/" + nombre + "/temporada/" + temporada + "/episodio/" + episodio)
    : (ESPEJO_MX + "/pelicula/" + datos.id + "/" + nombre);
  return texto(pagina, { headers: { Referer: ESPEJO_MX + "/" } }, FALLBACK_TIMEOUT_MS).then(function (html) {
    if (!html) return [];
    var marcas = [];
    var pm = />\s*((?:Espa\S*ol\s+)?Latino|Espa\S*ol|Castellano|Subtitulado|Ingl\S*s)\s*</gi;
    var m;
    while ((m = pm.exec(html))) {
      marcas.push({ pos: m.index, audio: audioDe(m[1]) });
    }
    var opciones = [];
    var pl = /<li\b[^>]*\bdata-tr=["']([^"']+)["'][^>]*>([\s\S]*?)<\/li>/gi;
    while ((m = pl.exec(html))) {
      var audio = "Latino";
      for (var i = 0; i < marcas.length; i++) {
        if (marcas[i].pos > m.index) break;
        if (marcas[i].audio) audio = marcas[i].audio;
      }
      var srvTxt = limpiarHtml(m[2]);
      var tr = entidades(m[1]);
      if (!EVITAR.test(srvTxt + " " + tr)) {
        opciones.push({ tr: absoluta(tr, ESPEJO_MX), audio: audio });
      }
    }
    if (!opciones.length) return [];
    return Promise.all(opciones.slice(0, 6).map(function (o) {
      return texto(o.tr, { headers: { Referer: pagina } }, 2800).then(function (h) {
        var u = (h.match(/(?:var|let|const)\s+url\s*=\s*['"]([^'"]+)['"]/) || [])[1];
        return (u && !EVITAR.test(u)) ? { url: absoluta(u, o.tr), audio: o.audio, referer: ESPEJO_MX + "/" } : null;
      });
    })).then(function (list) {
      return list.filter(Boolean);
    });
  });
}

function metodoSubmenu(titulos, esSerie, temporada, episodio) {
  function buscarIdx(idx) {
    if (idx >= titulos.length) return Promise.resolve(null);
    var titulo = titulos[idx];
    return texto(BASE_CUEVANA3 + "/search?q=" + encodeURIComponent(titulo), {}, FALLBACK_TIMEOUT_MS).then(function (html) {
      var mejor = null;
      var puntos = 0;
      var items = conClases(html, ["TPostMv"]);
      for (var i = 0; i < items.length; i++) {
        var href = (items[i].match(/<a[^>]+href=["']([^"']+)["']/) || [])[1];
        var nombre = limpiarHtml((items[i].match(/<span[^>]*class=["'][^"']*\bTitle\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/) || [])[1]);
        if (!href || !nombre) continue;
        if (esSerie !== /\/serie\//.test(href)) continue;
        var s = parecido(nombre, titulo);
        if (s > puntos) { puntos = s; mejor = absoluta(href, BASE_CUEVANA3); }
      }
      if (mejor && puntos >= 0.8) return mejor;
      return buscarIdx(idx + 1);
    });
  }

  return buscarIdx(0).then(function (pagina) {
    if (!pagina) return [];
    var pagPromise;
    if (esSerie) {
      pagPromise = texto(pagina, {}, 2800).then(function (htmlSerie) {
        var mNext = htmlSerie.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (mNext) {
          try {
            var d = JSON.parse(mNext[1]);
            var props = d.props && d.props.pageProps;
            var serie = props && (props.thisSerie || props.post);
            var temps = (serie && serie.seasons) || [];
            for (var i = 0; i < temps.length; i++) {
              if (Number(temps[i].number) !== temporada) continue;
              var eps = temps[i].episodes || [];
              for (var j = 0; j < eps.length; j++) {
                if (Number(eps[j].number) === episodio && eps[j].url && eps[j].url.slug) {
                  return BASE_CUEVANA3 + "/" + eps[j].url.slug.replace(/^\//, "").replace("series/", "serie/").replace("seasons/", "temporada/").replace("episodes/", "episodio/");
                }
              }
            }
          } catch (e) {}
        }
        var nombre = pagina.replace(/\/+$/, "").split("/").pop();
        return BASE_CUEVANA3 + "/episodio/" + nombre + "-temporada-" + temporada + "-episodio-" + episodio;
      });
    } else {
      pagPromise = Promise.resolve(pagina);
    }

    return pagPromise.then(function (pagFinal) {
      return texto(pagFinal, {}, FALLBACK_TIMEOUT_MS).then(function (html) {
        if (!html) return [];
        var tareas = [];
        var bloques = conClases(html, ["open_submenu"]);
        for (var i = 0; i < bloques.length; i++) {
          var audio = audioDe(limpiarHtml(bloques[i].slice(0, 300)).split(" ").slice(0, 3).join(" ")) || "Latino";
          var patron = /<li\b[^>]*>/gi;
          var m;
          while ((m = patron.exec(bloques[i]))) {
            var etq = m[0];
            if (!/class=["'][^"']*\bclili\b/.test(etq)) continue;
            var tr = (etq.match(/data-tr=["']([^"']+)["']/) || [])[1];
            if (!tr || EVITAR.test(tr)) continue;
            tareas.push({ marco: absoluta(entidades(tr), BASE_CUEVANA3), audio: audio });
          }
        }
        return Promise.all(tareas.slice(0, 6).map(function (t) {
          return texto(t.marco, { headers: { Referer: pagFinal } }, 2800).then(function (h) {
            var u = (h.match(/var url = '([^']+)'/) || [])[1];
            return (u && !EVITAR.test(u)) ? { url: u, audio: t.audio, referer: BASE_CUEVANA3 + "/" } : null;
          });
        })).then(function (list) { return list.filter(Boolean); });
      });
    });
  });
}

function metodoCuevana2(base, datos, titulos, esSerie, temporada, episodio) {
  var ruta = esSerie ? /\/serie\// : /\/pelicula\//;
  return texto(base + "/search?q=" + encodeURIComponent(titulos[0] || ""), { headers: { Referer: base + "/" } }, FALLBACK_TIMEOUT_MS).then(function (html) {
    if (!html) return [];
    var corte = html.search(/Top de la semana/i);
    var zona = corte > 0 ? html.slice(0, corte) : html;
    var arts = zona.split(/<article\b/i).slice(1);
    var mejor = null;
    var puntos = 0;
    for (var i = 0; i < arts.length; i++) {
      var href = (arts[i].match(/<a[^>]+href=["']([^"']+)["']/i) || [])[1];
      if (!href) continue;
      var u = absoluta(entidades(href), base);
      if (!ruta.test(u)) continue;
      var nombre = entidades((arts[i].match(/\balt=["']([^"']+)["']/i) || [])[1] || "") ||
        limpiarHtml((arts[i].match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i) || [])[1]);
      var anio = (arts[i].match(/<span[^>]*>\s*((?:19|20)\d{2})\s*<\/span>/) || [])[1] || "";
      var s = 0;
      for (var j = 0; j < titulos.length; j++) {
        s = Math.max(s, parecido(nombre, titulos[j]), parecido(nombre.split(/\s*[:|–—-]\s+/)[0], titulos[j]));
      }
      if (anio && datos.anio) s += Math.abs(Number(anio) - Number(datos.anio)) <= 1 ? 0.15 : -0.3;
      if (s > puntos) { puntos = s; mejor = u; }
    }
    if (!mejor || puntos < 0.8) return [];
    var pagUrl = mejor;
    if (esSerie) {
      var slugSerie = mejor.replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop();
      pagUrl = base + "/episodio/" + slugSerie + "-" + temporada + "x" + episodio;
    }
    return texto(pagUrl, { headers: { Referer: base + "/" } }, FALLBACK_TIMEOUT_MS).then(function (pagHtml) {
      if (!pagHtml) return [];
      var crudo = pagHtml.indexOf('\\"players\\"') !== -1 ? pagHtml.replace(/\\"/g, '"') : pagHtml;
      var pos = crudo.indexOf('"players"');
      if (pos < 0) return [];
      var zonaP = crudo.slice(pos, pos + 60000);
      var idiomas = ["latino", "spanish", "english"];
      var jugadores = [];
      for (var k = 0; k < idiomas.length; k++) {
        var bq = (zonaP.match(new RegExp('"' + idiomas[k] + '"\\s*:\\s*\\[([\\s\\S]*?)\\]')) || [])[1];
        if (!bq) continue;
        var objs = bq.match(/\{[^{}]*\}/g) || [];
        for (var q = 0; q < objs.length; q++) {
          var resU = (objs[q].match(/"result"\s*:\s*"([^"]*)"/) || [])[1];
          var srv = (objs[q].match(/"cyberlocker"\s*:\s*"([^"]*)"/) || [])[1] || "";
          var cal = (objs[q].match(/"quality"\s*:\s*"([^"]*)"/) || [])[1] || "";
          if (resU && !EVITAR.test(srv + " " + resU)) {
            jugadores.push({ url: resU.replace(/\\\//g, "/"), audio: audioDe(idiomas[k]) || "Latino", calidad: calidadTexto(cal) });
          }
        }
      }
      return Promise.all(jugadores.slice(0, 6).map(function (jg) {
        var u = absoluta(jg.url, pagUrl);
        if (dominio(u) !== dominio(pagUrl) && buscarServidor(dominio(u))) {
          return Promise.resolve({ url: u, audio: jg.audio, calidad: jg.calidad, referer: base + "/" });
        }
        return texto(u, { headers: { Referer: pagUrl } }, 2800).then(function (h) {
          var mUrl = h.match(/(?:var|let|const)\s+url\s*=\s*['"]([^'"]+)['"]/) || h.match(/\burl\s*=\s*'([^']+)'/) || h.match(/<iframe[^>]+src=["']([^"']+)["']/i);
          var dest = mUrl ? absoluta(entidades(mUrl[1]), u) : "";
          return (dest && !EVITAR.test(dest)) ? { url: dest, audio: jg.audio, calidad: jg.calidad, referer: base + "/" } : null;
        });
      })).then(function (list) { return list.filter(Boolean); });
    });
  });
}

// ── Formateador (no-Doodstream siempre arriba, prefijo ASCII 1. ⚡ para NuvioMobile) ──

function formatStreams(list, titulo) {
  var vistos = {};
  var unicos = [];
  for (var i = 0; i < list.length; i++) {
    var s = list[i];
    if (!s || !s.url || vistos[s.url]) continue;
    vistos[s.url] = true;
    unicos.push(s);
  }
  unicos.sort(function (a, b) {
    var aDood = isDoodStream(a) ? 1 : 0;
    var bDood = isDoodStream(b) ? 1 : 0;
    if (aDood !== bDood) return aDood - bDood;
    var pa = pesoAudio(a.audio) * 10000 + pesoCalidad(a.calidad);
    var pb = pesoAudio(b.audio) * 10000 + pesoCalidad(b.calidad);
    if (pb !== pa) return pb - pa;
    return (a.ms || 9999) - (b.ms || 9999);
  });

  var out = [];
  var lim = Math.min(unicos.length, MAX_RESULTS);
  for (var j = 0; j < lim; j++) {
    var item = unicos[j];
    var rank = j + 1;
    var prefix = rank + ". " + (j === 0 ? "⚡ " : "");
    var qLabel = item.calidad || "Auto";
    var isMp4 = /\.mp4(\?|#|$)/i.test(item.url);
    var fmt = isMp4 ? "MP4" : "HLS";
    var speedTag = fmt + (item.ms ? (" • " + item.ms + "ms") : "");
    var srvName = item.servidor || nombreServidor(item.url);
    var langLabel = item.audio || "Latino";

    var card = {
      name: prefix + FUENTE + " (" + srvName + ")",
      title: prefix + titulo + " • " + qLabel + " • " + langLabel + " • " + speedTag,
      url: item.url,
      quality: qLabel,
      size: speedTag,
      language: langLabel,
      provider: FUENTE,
      type: isMp4 ? "mp4" : "hls",
      headers: item.headers || { "User-Agent": UA }
    };
    if (TELE) {
      card.size = [qLabel, langLabel, speedTag].join(" • ");
      card.quality = card.name;
    }
    out.push(card);
  }
  return out;
}

// ── Entrypoint Nuvio ──

function getStreams(tmdbId, mediaType, season, episode) {
  caidos = {};
  var esSerie = mediaType === "tv" || mediaType === "series" || (season != null && episode != null);
  var t = Number(season) || 1;
  var e = Number(episode) || 1;
  var tituloBase = esSerie ? ("T" + t + " E" + e) : FUENTE;
  var cacheKey = [String(tmdbId || "").trim(), esSerie ? "tv" : "movie", t, e].join(":");

  // Si ya hay resultados en cache (incluyendo los que terminaron de fondo), devolver en 0ms
  var cached = getFromCache(cacheKey);
  if (cached) {
    return Promise.resolve(formatStreams(cached.items, cached.titulo));
  }

  function guardarDeFondo(titulo) {
    return function (lateItems) {
      saveToCache(cacheKey, titulo, lateItems);
    };
  }

  return resolverImdbATmdb(tmdbId, esSerie).then(function (id) {
    if (!id) return [];

    // PASO 1: cuevana.unbuendato.com directo (0 llamadas a TMDB)
    return metodoApi(id, esSerie, t, e).then(function (embedsApi) {
      if (!embedsApi || !embedsApi.length) return [];
      return resolverListaRapido(embedsApi, guardarDeFondo(tituloBase));
    }).then(function (streamsPaso1) {
      if (streamsPaso1 && streamsPaso1.length) {
        saveToCache(cacheKey, tituloBase, streamsPaso1);
        return formatStreams(streamsPaso1, tituloBase);
      }

      // PASO 2 (solo si Paso 1 fallo): TMDB + Cuevana-MX y Cuevana3 en paralelo
      return datosTmdbLigero(id, esSerie).then(function (datos) {
        if (!datos) return [];
        var titulos = titulosPosibles(datos);
        var tituloReal = esSerie
          ? (datos.titulo + " - T" + t + " E" + e)
          : (datos.anio ? (datos.titulo + " (" + datos.anio + ")") : datos.titulo);

        return Promise.all([
          metodoMx(datos, esSerie, t, e).catch(function () { return []; }),
          metodoSubmenu(titulos, esSerie, t, e).catch(function () { return []; })
        ]).then(function (listas) {
          var combinados = (listas[0] || []).concat(listas[1] || []);
          if (!combinados.length) return [];
          return resolverListaRapido(combinados, guardarDeFondo(tituloReal || tituloBase));
        }).then(function (streamsPaso2) {
          if (streamsPaso2 && streamsPaso2.length) {
            saveToCache(cacheKey, tituloReal || tituloBase, streamsPaso2);
            return formatStreams(streamsPaso2, tituloReal || tituloBase);
          }

          // PASO 3 (ultimo recurso): Cuevana2
          return metodoCuevana2(CUEVANA2_BASES[0], datos, titulos, esSerie, t, e).then(function (embC2) {
            if (embC2 && embC2.length) return resolverListaRapido(embC2, guardarDeFondo(tituloReal || tituloBase));
            return metodoCuevana2(CUEVANA2_BASES[1], datos, titulos, esSerie, t, e).then(function (embC2b) {
              return (embC2b && embC2b.length) ? resolverListaRapido(embC2b, guardarDeFondo(tituloReal || tituloBase)) : [];
            });
          }).then(function (streamsPaso3) {
            if (streamsPaso3 && streamsPaso3.length) {
              saveToCache(cacheKey, tituloReal || tituloBase, streamsPaso3);
              return formatStreams(streamsPaso3, tituloReal || tituloBase);
            }
            return [];
          });
        });
      });
    });
  }).catch(function () {
    return [];
  });
}

module.exports = {
  getStreams: getStreams,
  formatStreams: formatStreams
};
