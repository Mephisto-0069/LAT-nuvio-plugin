/**
 * Cuevana Fast v1.1.0 - ES5 Universal para Nuvio
 * - Usa __native_fetch (nativo de Nuvio)
 * - Soporta IDs TMDB e IMDb (tt...)
 * - Hop 1: cuevana.unbuendato.com (fallback rapido a cuevana-3.mx por ID)
 * - Hop 2: Resolucion en paralelo de servidores rapidos
 */

var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
var DEFAULT_HEADERS = {
  'User-Agent': UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8'
};
var REQUEST_TIMEOUT = 7000;
var PROVIDER_NAME = 'Cuevana Fast';
var TMDB_KEY = '439c478a771f35c05022f9feabcca01c';

var BLOCKED_SERVERS = /netu|waaw|hqq|jetload|mixdrop|fembed|streamsb|plustream|1fichier|uptobox|filemoon|byse/i;

function withTimeout(promise, ms, fallback) {
  if (typeof setTimeout !== 'function') {
    return promise.catch(function () { return fallback; });
  }
  return new Promise(function (resolve) {
    var done = false;
    var timer = setTimeout(function () {
      if (!done) {
        done = true;
        resolve(fallback);
      }
    }, ms);
    promise.then(function (val) {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(val);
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

function mergeHeaders(extra) {
  var out = {};
  var k;
  for (k in DEFAULT_HEADERS) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_HEADERS, k)) out[k] = DEFAULT_HEADERS[k];
  }
  if (extra) {
    for (k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = String(extra[k]);
    }
  }
  return out;
}

function nativeOrFetch(url, headers) {
  var hdrs = mergeHeaders(headers);
  if (typeof __native_fetch === 'function') {
    return Promise.resolve().then(function () {
      return __native_fetch(url, 'GET', JSON.stringify(hdrs), 'none', '', true);
    }).then(function (raw) {
      var d = JSON.parse(raw);
      return {
        ok: !!d.ok,
        status: d.status,
        url: d.url || url,
        text: function () { return Promise.resolve(d.body || ''); }
      };
    });
  }
  return fetch(url, { method: 'GET', headers: hdrs });
}

function fetchText(url, headers, timeout) {
  var req = nativeOrFetch(url, headers).then(function (r) {
    if (!r || !r.ok) return '';
    return r.text();
  }).catch(function () {
    return '';
  });
  return withTimeout(req, timeout || REQUEST_TIMEOUT, '');
}

function fetchJson(url, headers, timeout) {
  return fetchText(url, headers, timeout).then(function (t) {
    if (!t) return null;
    try {
      return JSON.parse(t);
    } catch (e) {
      return null;
    }
  });
}

function getOrigin(url) {
  var m = String(url || '').match(/^(https?:\/\/[^/?#]+)/i);
  return m ? m[1] : '';
}

function getHost(url) {
  var m = String(url || '').match(/^(?:https?:)?\/\/([^/?#:]+)/i);
  return m ? m[1].toLowerCase() : '';
}

function decodeEntities(t) {
  return String(t || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function toAbsolute(url, base) {
  if (!url) return '';
  var u = decodeEntities(String(url).trim().replace(/\\\//g, '/'));
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (u.indexOf('/') === 0) return getOrigin(base) + u;
  var b = String(base || '').replace(/[?#].*$/, '');
  return (/^https?:\/\/[^/]+$/i.test(b) ? b + '/' : b.replace(/[^/]*$/, '')) + u;
}

function safeAtob(str) {
  try {
    if (typeof atob === 'function') return atob(String(str || '').replace(/\s+/g, ''));
    return '';
  } catch (e) {
    return '';
  }
}

function unpack(html) {
  var out = [];
  var re = /eval\(function\(p,a,c,k,e,[a-z]\)\{[\s\S]*?\}\s*\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/g;
  var digits = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var m;
  while ((m = re.exec(String(html || '')))) {
    var base = parseInt(m[2], 10);
    var words = m[4].split('|');
    var decodeWord = function (tok) {
      var n = 0;
      for (var i = 0; i < tok.length; i++) {
        var v = digits.indexOf(tok.charAt(i));
        if (v < 0 || v >= base) return tok;
        n = n * base + v;
      }
      return (n >= 0 && n < words.length && words[n]) ? words[n] : tok;
    };
    out.push(m[1].replace(/\\'/g, "'").replace(/\b\w+\b/g, decodeWord));
  }
  return out.join('\n');
}

function extractVideoUrl(code, base) {
  var patterns = [
    /["']?hls[24]["']?\s*:\s*["']([^"']+)["']/i,
    /sources\s*:\s*\[\s*\{\s*(?:src|file)\s*:\s*["']([^"']+)["']/i,
    /file\s*:\s*["']([^"']+\.(?:m3u8|mp4|txt)[^"']*)["']/i,
    /["']file["']\s*:\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i,
    /["'](https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)["']/i,
    /["'](https?:\/\/[^"'\s]+\.mp4[^"'\s]*)["']/i
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = String(code || '').match(patterns[i]);
    if (m && m[1]) return toAbsolute(m[1], base);
  }
  return '';
}

function inferQuality(url) {
  var s = String(url || '');
  if (/2160|4k|uhd/i.test(s)) return '4K';
  var m = s.match(/[_\-/](1440|1080|720|480|360)p/i);
  if (m) return m[1] + 'p';
  var u = s.match(/_,([a-z,]+),\.urlset/);
  if (u) {
    var parts = u[1].split(',');
    if (parts.indexOf('x') !== -1 || parts.indexOf('h') !== -1) return '1080p';
    if (parts.indexOf('n') !== -1) return '720p';
    if (parts.indexOf('l') !== -1) return '480p';
  }
  return 'Auto';
}

function normalizeAudio(lang) {
  var s = String(lang || '').toLowerCase();
  if (/latino|\blat\b|mx/.test(s)) return 'Latino';
  if (/castellano|espana|\besp\b|\bcas\b/.test(s)) return 'Castellano';
  if (/espanol|spanish/.test(s)) return 'Español';
  if (/sub|vose|ingles|english|original/.test(s)) return 'Subtitulado';
  return '';
}

function makeStream(url, server, headers, audio, title) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  var quality = inferQuality(url);
  return {
    name: PROVIDER_NAME + ' (' + server + ')',
    title: title,
    url: url,
    quality: quality,
    provider: PROVIDER_NAME,
    language: audio ? ('Audio: ' + audio) : undefined,
    headers: headers || { 'User-Agent': UA },
    _audioWeight: audio === 'Latino' ? 3 : (audio === 'Español' ? 2 : (audio === 'Castellano' ? 1 : 0)),
    _qualityWeight: quality === '4K' ? 2160 : (parseInt(quality, 10) || 0)
  };
}

// --- RESOLVERS RAPIDOS ---

function resolveStreamWish(url, referer, audio, title) {
  var target = url.replace('hglink.to', 'vibuxer.com');
  var origin = getOrigin(target);
  return fetchText(target, { Referer: referer || 'https://embed69.org/' }).then(function (html) {
    if (!html) return null;
    var code = unpack(html) + '\n' + html;
    var video = extractVideoUrl(code, target);
    return makeStream(video, 'StreamWish', { 'User-Agent': UA, Referer: origin + '/' }, audio, title);
  });
}

function resolvePacked(url, serverName, referer, audio, title) {
  var origin = getOrigin(url);
  return fetchText(url, { Referer: referer || (origin + '/') }).then(function (html) {
    if (!html) return null;
    var code = unpack(html) + '\n' + html;
    var video = extractVideoUrl(code, url);
    return makeStream(video, serverName, { 'User-Agent': UA, Referer: origin + '/', Origin: origin }, audio, title);
  });
}

function decodeVoePayload(cipher) {
  var rot = cipher.replace(/[a-zA-Z]/g, function (c) {
    var top = c <= 'Z' ? 90 : 122;
    var n = c.charCodeAt(0) + 13;
    return String.fromCharCode(n <= top ? n : n - 26);
  });
  var noises = ['@$', '^^', '~@', '%?', '*~', '!!', '#&'];
  for (var i = 0; i < noises.length; i++) rot = rot.split(noises[i]).join('');
  var step1 = safeAtob(rot);
  if (!step1) return null;
  var shifted = '';
  for (var j = 0; j < step1.length; j++) shifted += String.fromCharCode(step1.charCodeAt(j) - 3);
  var decoded = safeAtob(shifted.split('').reverse().join(''));
  try {
    return JSON.parse(decoded);
  } catch (e) {
    return null;
  }
}

function resolveVoe(url, referer, audio, title) {
  return fetchText(url, { Referer: referer || url }).then(function (html) {
    if (!html || /altcha-widget/i.test(html)) return null;
    var jsonTag = html.match(/<script type="application\/json">([\s\S]*?)<\/script>/i);
    if (jsonTag) {
      try {
        var parsed = JSON.parse(jsonTag[1].trim());
        var cipher = Array.isArray(parsed) ? parsed[0] : parsed;
        var data = cipher ? decodeVoePayload(cipher) : null;
        var video = data && (data.source || data.direct_access_url);
        if (video) return makeStream(video, 'Voe', { 'User-Agent': UA, Referer: url }, audio, title);
      } catch (e) {}
    }
    var direct = html.match(/['"]hls['"]\s*:\s*['"]([^'"]+)['"]/i);
    if (direct && direct[1]) {
      var v = /^aHR0/.test(direct[1]) ? safeAtob(direct[1]) : direct[1];
      return makeStream(v, 'Voe', { 'User-Agent': UA, Referer: url }, audio, title);
    }
    return makeStream(extractVideoUrl(html, url), 'Voe', { 'User-Agent': UA, Referer: url }, audio, title);
  });
}

function resolveGoodStream(url, audio, title) {
  return fetchText(url, { Referer: 'https://goodstream.one' }).then(function (html) {
    var m = html.match(/file:\s*"([^"]+)"/);
    return makeStream(m && m[1], 'GoodStream', { 'User-Agent': UA, Referer: url, Origin: 'https://goodstream.one' }, audio, title);
  });
}

function resolveUqload(url, referer, audio, title) {
  var embed = /embed-/.test(url) ? url : url.replace(/\.(?:com|co|io|net|ws|to|cx|bz)\/(?!embed-)/, function (s) { return s + 'embed-'; });
  return fetchText(embed, { Referer: referer || embed }).then(function (html) {
    var m = html.match(/sources\s*:\s*\[\s*["']([^"']+)["']/);
    return makeStream(m && m[1], 'Uqload', { 'User-Agent': UA, Referer: getOrigin(embed) + '/' }, audio, title);
  });
}

function resolveStreamtape(url, audio, title) {
  return fetchText(url.replace('/v/', '/e/'), {}).then(function (html) {
    var m = html.match(/getElementById\(['"](?:robotlink|ideoooolink|botlink)['"]\)\.innerHTML\s*=\s*['"]([^'"]+)['"]\s*\+\s*\(?['"]([^'"]+)['"]\)?(?:\.substring\((\d+)\))?(?:\.substring\((\d+)\))?/);
    if (!m) return null;
    var rest = m[2];
    if (m[3]) rest = rest.substring(parseInt(m[3], 10));
    if (m[4]) rest = rest.substring(parseInt(m[4], 10));
    var video = ('https:' + m[1] + rest + '&stream=1').replace('https:https:', 'https:');
    return makeStream(video, 'Streamtape', { 'User-Agent': UA, Referer: 'https://streamtape.com/' }, audio, title);
  });
}

function resolveDood(url, referer, audio, title) {
  var embed = url.replace('dsvplay.com', 'd0000d.com').replace(/\/(d|f|download)\//, '/e/');
  var origin = getOrigin(embed);
  return fetchText(embed, { Referer: referer || embed }).then(function (html) {
    var m = html.match(/\/pass_md5\/[\w-]+\/([\w-]+)/);
    if (!m) return null;
    return fetchText(origin + m[0], { Referer: embed }).then(function (prefix) {
      prefix = String(prefix || '').trim();
      if (!/^https?:/.test(prefix)) return null;
      var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
      var rand = '';
      for (var i = 0; i < 10; i++) rand += chars.charAt(Math.floor(Math.random() * chars.length));
      var video = prefix + rand + '?token=' + m[1] + '&expiry=' + Date.now();
      return makeStream(video, 'Doodstream', { 'User-Agent': UA, Referer: origin + '/' }, audio, title);
    });
  });
}

function resolveEmbed(item, title) {
  var url = item.url;
  var host = getHost(url);
  var audio = item.audio;
  var ref = item.referer;

  if (/\.(m3u8|mp4)(\?|#|$)/i.test(url)) {
    return Promise.resolve(makeStream(url, 'Directo', { 'User-Agent': UA, Referer: ref }, audio, title));
  }
  if (/hlswish|streamwish|strwish|vibuxer|hglink|swdyu|cybervynx|dumbalag|premilkyway/i.test(host)) {
    return resolveStreamWish(url, ref, audio, title);
  }
  if (/vidhide|filelions|minochinos|dintezuvio|dramiyos|dhtpre|mivalyo|dingtezuni|ryderjet|peytonepre|smoothpre/i.test(host)) {
    return resolvePacked(url, 'VidHide', ref, audio, title);
  }
  if (/earnvids|earnl\.|vidnova|streamfort/i.test(host)) {
    return resolvePacked(url, 'EarnVids', ref, audio, title);
  }
  if (/fastream/i.test(host)) {
    return resolvePacked(url, 'Fastream', ref, audio, title);
  }
  if (/voe\.sx|voe-unblock|voeunbl|voe\./i.test(host)) {
    return resolveVoe(url, ref, audio, title);
  }
  if (/goodstream/i.test(host)) {
    return resolveGoodStream(url, audio, title);
  }
  if (/uqload/i.test(host)) {
    return resolveUqload(url, ref, audio, title);
  }
  if (/streamtape|strtape|stape/i.test(host)) {
    return resolveStreamtape(url, audio, title);
  }
  if (/dood|d0000d|ds2play|ds2video|dsvplay|myvidplay|do7go/i.test(host)) {
    return resolveDood(url, ref, audio, title);
  }
  return Promise.resolve(null);
}

// --- FUENTES (HOP 1) ---

function resolveTmdbId(rawId, isTv) {
  var id = String(rawId || '').trim();
  if (!/^tt\d+$/.test(id)) return Promise.resolve(id);
  var url = 'https://api.themoviedb.org/3/find/' + id + '?api_key=' + TMDB_KEY + '&external_source=imdb_id';
  return fetchJson(url, {}, 5000).then(function (f) {
    var list = f && (isTv ? f.tv_results : f.movie_results);
    return (list && list[0] && list[0].id) ? String(list[0].id) : '';
  });
}

function getFromApi(id, isTv, season, episode) {
  var apiUrl = 'https://cuevana.unbuendato.com/?id=' + encodeURIComponent(id);
  if (isTv) apiUrl += '&season=' + season + '&episode=' + episode;
  return fetchJson(apiUrl, { Referer: 'https://cuevana.unbuendato.com/' }, 7000).then(function (res) {
    if (!res || !res.success || !res.languages) return [];
    var tasks = [];
    var langs = Object.keys(res.languages);
    for (var i = 0; i < langs.length; i++) {
      var audio = normalizeAudio(langs[i]);
      if (!audio) continue;
      var servers = res.languages[langs[i]] || {};
      var keys = Object.keys(servers);
      for (var j = 0; j < keys.length; j++) {
        var link = servers[keys[j]];
        if (!link || BLOCKED_SERVERS.test(keys[j] + ' ' + link)) continue;
        tasks.push({ url: link, audio: audio, referer: 'https://cuevana.unbuendato.com/' });
      }
    }
    return tasks;
  });
}

function getFromCuevanaMx(id, isTv, season, episode) {
  var base = 'https://www.cuevana-3.mx';
  var page = isTv
    ? (base + '/serie/' + id + '/ver/temporada/' + season + '/episodio/' + episode)
    : (base + '/pelicula/' + id + '/ver');
  return fetchText(page, { Referer: base + '/' }, 7000).then(function (html) {
    if (!html) return [];
    var marks = [];
    var pm = />\s*((?:Espa\S*ol\s+)?Latino|Espa\S*ol|Castellano|Subtitulado|Ingl\S*s)\s*</gi;
    var m;
    while ((m = pm.exec(html))) {
      marks.push({ pos: m.index, audio: normalizeAudio(m[1]) });
    }
    var opts = [];
    var pl = /<li\b[^>]*\bdata-tr=["']([^"']+)["'][^>]*>([\s\S]*?)<\/li>/gi;
    while ((m = pl.exec(html))) {
      var audio = 'Latino';
      for (var i = 0; i < marks.length; i++) {
        if (marks[i].pos > m.index) break;
        if (marks[i].audio) audio = marks[i].audio;
      }
      var tr = decodeEntities(m[1]);
      if (!BLOCKED_SERVERS.test(tr + ' ' + m[2])) {
        opts.push({ tr: toAbsolute(tr, base), audio: audio });
      }
    }
    if (!opts.length) return [];
    return Promise.all(opts.map(function (o) {
      return fetchText(o.tr, { Referer: page }, 5000).then(function (h) {
        var u = (h.match(/(?:var|let|const)\s+url\s*=\s*['"]([^'"]+)['"]/) || [])[1];
        if (!u || BLOCKED_SERVERS.test(u)) return null;
        return { url: toAbsolute(u, o.tr), audio: o.audio, referer: base + '/' };
      });
    })).then(function (list) {
      return list.filter(Boolean);
    });
  });
}

// --- ENTRYPOINT NUVIO ---

function getStreams(tmdbId, mediaType, season, episode) {
  var isTv = mediaType === 'tv' || mediaType === 'series';
  var sNum = Number(season) || 1;
  var eNum = Number(episode) || 1;
  var displayTitle = isTv ? ('T' + sNum + ' E' + eNum) : 'Cuevana';

  return resolveTmdbId(tmdbId, isTv).then(function (id) {
    if (!id) return [];
    return getFromApi(id, isTv, sNum, eNum).then(function (tasks) {
      if (tasks && tasks.length) return tasks;
      return getFromCuevanaMx(id, isTv, sNum, eNum);
    });
  }).then(function (tasks) {
    if (!tasks || !tasks.length) return [];
    return Promise.all(tasks.map(function (item) {
      return resolveEmbed(item, displayTitle).catch(function () { return null; });
    }));
  }).then(function (results) {
    var seen = {};
    var streams = [];
    for (var k = 0; k < results.length; k++) {
      var s = results[k];
      if (!s || !s.url || seen[s.url]) continue;
      seen[s.url] = true;
      streams.push(s);
    }

    streams.sort(function (a, b) {
      var diffAudio = b._audioWeight - a._audioWeight;
      if (diffAudio !== 0) return diffAudio;
      return b._qualityWeight - a._qualityWeight;
    });

    return streams.map(function (s) {
      var clean = {
        name: s.name,
        title: s.title,
        url: s.url,
        quality: s.quality,
        provider: s.provider,
        headers: s.headers
      };
      if (s.language) clean.language = s.language;
      return clean;
    });
  }).catch(function () {
    return [];
  });
}

module.exports = { getStreams: getStreams };
