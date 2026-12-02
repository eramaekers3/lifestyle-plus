// Movie and TV lookups for the Watch list.
//
// With a free TMDB key in the TMDB_TOKEN environment variable (the "API Read Access Token" from
// themoviedb.org → Settings → API), searches use TMDB, which covers both movies and shows well.
// Without one it still works, keylessly: Wikipedia + Wikidata for movies (and for shows TVmaze
// doesn't know), TVmaze for shows and their episode lists. (Apple's iTunes search used to do movies,
// but it turns away requests from Vercel's servers, so every movie search came back empty.)
//
// Every result comes back in one shape:
//   { ref, type: 'movie'|'show', title, year, poster, overview, genres: [], runtime?, seasons?,
//     people: [], credit, source }
// `ref` (like "tmdb:movie:603") is what you send back to get full details.

const TMDB = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p/w342';
const token = () => process.env.TMDB_TOKEN || process.env.TMDB_API_KEY || '';
export const hasTmdb = () => !!token();

const MOVIE_GENRES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama',
  10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance',
  878: 'Sci-fi', 10770: 'TV movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
};
const TV_GENRES = {
  10759: 'Action & adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama',
  10751: 'Family', 10762: 'Kids', 9648: 'Mystery', 10763: 'News', 10764: 'Reality', 10765: 'Sci-fi & fantasy',
  10766: 'Soap', 10767: 'Talk', 10768: 'War & politics', 37: 'Western',
};

const yearOf = (d) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const clip = (s, n = 600) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

// Wikimedia asks every caller to say who it is.
const WIKI_HEADERS = { 'User-Agent': 'lifestyle-plus/1.0 (personal watch list; https://lifestyle-plus.vercel.app)', 'Api-User-Agent': 'lifestyle-plus/1.0' };

async function getJson(url, headers = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json', ...headers }, signal: ctrl.signal });
    if (!res.ok) throw Object.assign(new Error(`Lookup failed (${res.status})`), { status: res.status });
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/* ---------- TMDB ---------- */

function tmdbGet(path) {
  const k = token();
  // A long token is the v4 "Read Access Token"; a short one is the older v3 API key.
  if (k.length > 40) return getJson(`${TMDB}${path}`, { Authorization: `Bearer ${k}` });
  return getJson(`${TMDB}${path}${path.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(k)}`);
}

function fromTmdb(r, kind) {
  const type = kind === 'tv' ? 'show' : 'movie';
  const table = kind === 'tv' ? TV_GENRES : MOVIE_GENRES;
  return {
    ref: `tmdb:${kind}:${r.id}`,
    type,
    title: r.title || r.name || 'Untitled',
    year: yearOf(r.release_date || r.first_air_date),
    poster: r.poster_path ? `${TMDB_IMG}${r.poster_path}` : null,
    overview: clip(stripTags(r.overview)),
    genres: r.genres ? r.genres.map((g) => g.name) : (r.genre_ids || []).map((g) => table[g]).filter(Boolean),
    score: r.vote_count > 20 ? Math.round(r.vote_average * 10) / 10 : null,
    source: 'TMDB',
  };
}

async function tmdbSearch(q, type) {
  const enc = encodeURIComponent(q);
  if (type === 'movie') return (await tmdbGet(`/search/movie?query=${enc}&include_adult=false`)).results.map((r) => fromTmdb(r, 'movie'));
  if (type === 'show') return (await tmdbGet(`/search/tv?query=${enc}&include_adult=false`)).results.map((r) => fromTmdb(r, 'tv'));
  const data = await tmdbGet(`/search/multi?query=${enc}&include_adult=false`);
  return data.results.filter((r) => r.media_type === 'movie' || r.media_type === 'tv').map((r) => fromTmdb(r, r.media_type));
}

async function tmdbDetails(kind, id) {
  const r = await tmdbGet(`/${kind}/${id}?append_to_response=credits`);
  const out = fromTmdb(r, kind);
  const cast = ((r.credits && r.credits.cast) || []).slice(0, 5).map((c) => c.name);
  if (kind === 'movie') {
    const directors = ((r.credits && r.credits.crew) || []).filter((c) => c.job === 'Director').map((c) => c.name);
    return { ...out, runtime: r.runtime || null, credit: directors.length ? `Directed by ${directors.join(', ')}` : '', people: cast };
  }
  const creators = (r.created_by || []).map((c) => c.name);
  return {
    ...out,
    seasons: r.number_of_seasons || null,
    episodes: r.number_of_episodes || null,
    runtime: (r.episode_run_time && r.episode_run_time[0]) || null,
    ended: r.status === 'Ended' || r.status === 'Canceled',
    credit: creators.length ? `Created by ${creators.join(', ')}` : '',
    people: cast,
  };
}

/* ---------- Keyless: Wikipedia + Wikidata (movies, and shows TVmaze doesn't have) ---------- */

const WIKI = 'https://en.wikipedia.org/w/api.php';
const WD = 'https://www.wikidata.org/w/api.php';
const wikiGet = (base, params) =>
  getJson(`${base}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`, WIKI_HEADERS);

// Wikipedia's one-line descriptions say what a page is: "2013 film by Francis Lawrence",
// "American television series". That's how movies and shows are told apart from everything else.
function wikiKind(desc = '') {
  const d = desc.toLowerCase();
  if (/\b(album|soundtrack|score|novel|book|song|single|video game|character|franchise|film series|actor|actress|director|producer|composer|award|festival|studio|episode)\b/.test(d)) return null;
  if (/\b(television|tv|web|streaming|anime|animated) (series|miniseries|show|serial|sitcom|drama|program|programme)\b|\bminiseries\b|\bsitcom\b|\bdocuseries\b|\bseries\b/.test(d)) return 'show';
  if (/\bfilm\b|\bmovie\b/.test(d)) return 'movie';
  return null;
}
const yearIn = (s) => {
  const m = String(s || '').match(/\b(18|19|20)\d{2}\b/);
  return m ? Number(m[0]) : null;
};
// "The Hunger Games: Catching Fire (2013 film)" → "The Hunger Games: Catching Fire"
const wikiTitle = (t) => t.replace(/\s*\((?:\d{4}\s+)?(?:[\w\s-]+\s+)?(?:film|movie|TV series|television series|miniseries|series)\)$/i, '').trim();

function fromWiki(p, type) {
  return {
    ref: `wiki:${p.pageid}`,
    type,
    title: wikiTitle(p.title),
    year: yearIn(p.description),
    poster: p.thumbnail ? p.thumbnail.source : null,
    overview: clip(stripTags(p.extract)),
    genres: [],
    score: null,
    source: 'Wikipedia',
  };
}

const PAGE_PROPS = {
  prop: 'pageprops|pageimages|extracts|description',
  ppprop: 'wikibase_item',
  piprop: 'thumbnail',
  pithumbsize: '342',
  pilicense: 'any', // posters aren't free images; without this Wikipedia leaves them out
  exintro: '1',
  explaintext: '1',
  exsentences: '3',
};

/** Movies (or shows) by title. Wikipedia's search shrugs off small mistakes ("Sunrise of the Reaping"). */
async function wikiSearch(q, type) {
  const hint = type === 'show' ? 'television series' : 'film';
  const data = await wikiGet(WIKI, { action: 'query', generator: 'search', gsrsearch: `${q} ${hint}`, gsrlimit: '15', gsrnamespace: '0', exlimit: 'max', ...PAGE_PROPS });
  const pages = ((data.query && data.query.pages) || []).slice().sort((a, b) => a.index - b.index);
  const found = pages.map((p) => ({ p, kind: wikiKind(p.description) })).filter((x) => x.kind === type).map((x) => fromWiki(x.p, x.kind));
  // Wikipedia also returns pages that only mention the words (other films that year). Keep the ones
  // whose title shares a real word with what you typed; if a typo leaves none, keep the top few.
  const want = titleWords(q);
  const close = found.filter((r) => [...titleWords(r.title)].some((w) => want.has(w)));
  return close.length ? close : found.slice(0, 3);
}
const STOP = new Set(['the', 'and', 'for', 'from', 'with', 'part', 'movie', 'film', 'show', 'series']);
const titleWords = (t) =>
  new Set(String(t).toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));

// Wikidata properties used for details.
const P = { director: 'P57', cast: 'P161', genre: 'P136', duration: 'P2047', date: 'P577', seasons: 'P2437', episodes: 'P1113', creator: 'P170', network: 'P449' };
const claimIds = (claims, prop) => ((claims && claims[prop]) || []).map((c) => c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value && c.mainsnak.datavalue.value.id).filter(Boolean);
const claimNum = (claims, prop) => {
  const c = ((claims && claims[prop]) || [])[0];
  const v = c && c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value;
  return v && v.amount ? Math.round(Number(v.amount)) : null;
};
const claimYear = (claims, prop) => {
  const years = ((claims && claims[prop]) || []).map((c) => c.mainsnak && c.mainsnak.datavalue && yearIn(c.mainsnak.datavalue.value.time)).filter(Boolean);
  return years.length ? Math.min(...years) : null;
};
// "science fiction film" → "Science fiction"
const genreName = (g) => {
  const t = g.replace(/\s+(film|movie|television series|tv series|series|television program)$/i, '').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : null;
};

async function wikiDetails(pageid) {
  const data = await wikiGet(WIKI, { action: 'query', pageids: String(pageid), ...PAGE_PROPS, exsentences: '5' });
  const p = ((data.query && data.query.pages) || [])[0];
  if (!p || p.missing) throw Object.assign(new Error('Not found'), { status: 404 });
  const type = wikiKind(p.description) || 'movie';
  const out = fromWiki(p, type);
  const qid = p.pageprops && p.pageprops.wikibase_item;
  if (!qid) return { ...out, people: [], credit: '' };
  try {
    const ent = await wikiGet(WD, { action: 'wbgetentities', ids: qid, props: 'claims' });
    const claims = ent.entities[qid].claims || {};
    const pick = {
      directors: claimIds(claims, P.director).slice(0, 2),
      creators: claimIds(claims, P.creator).slice(0, 2),
      cast: claimIds(claims, P.cast).slice(0, 5),
      genres: claimIds(claims, P.genre).slice(0, 3),
      network: claimIds(claims, P.network).slice(0, 1),
    };
    const ids = [...new Set(Object.values(pick).flat())];
    const labels = {};
    if (ids.length) {
      const lab = await wikiGet(WD, { action: 'wbgetentities', ids: ids.join('|'), props: 'labels', languages: 'en' });
      Object.entries(lab.entities || {}).forEach(([id, e]) => (labels[id] = e.labels && e.labels.en && e.labels.en.value));
    }
    const names = (list) => list.map((id) => labels[id]).filter(Boolean);
    const common = {
      year: claimYear(claims, P.date) || out.year,
      genres: [...new Set(names(pick.genres).map(genreName).filter(Boolean))],
      people: names(pick.cast),
    };
    if (type === 'movie') {
      const d = names(pick.directors);
      return { ...out, ...common, runtime: claimNum(claims, P.duration), credit: d.length ? `Directed by ${d.join(', ')}` : '' };
    }
    const c = names(pick.creators);
    return {
      ...out,
      ...common,
      seasons: claimNum(claims, P.seasons),
      episodes: claimNum(claims, P.episodes),
      credit: c.length ? `Created by ${c.join(', ')}` : names(pick.network)[0] || '',
    };
  } catch {
    // Wikidata is extra; the Wikipedia part is enough to save the title.
    return { ...out, people: [], credit: '' };
  }
}

/* ---------- Keyless: TVmaze (shows) ---------- */

function fromMaze(s) {
  return {
    ref: `tvmaze:${s.id}`,
    type: 'show',
    title: s.name || 'Untitled',
    year: yearOf(s.premiered),
    poster: s.image ? (s.image.medium || s.image.original).replace(/^http:/, 'https:') : null,
    overview: clip(stripTags(s.summary)),
    genres: s.genres || [],
    runtime: s.averageRuntime || s.runtime || null,
    ended: s.status === 'Ended',
    score: s.rating && s.rating.average ? s.rating.average : null,
    source: 'TVmaze',
  };
}

function fromItunes(m) {
  return {
    ref: `itunes:${m.trackId}`,
    type: 'movie',
    title: m.trackName || 'Untitled',
    year: yearOf(m.releaseDate),
    // Apple serves any size by changing the number in the address.
    poster: m.artworkUrl100 ? m.artworkUrl100.replace('100x100bb', '342x513bb') : null,
    overview: clip(stripTags(m.longDescription || m.shortDescription)),
    genres: m.primaryGenreName ? [m.primaryGenreName] : [],
    runtime: m.trackTimeMillis ? Math.round(m.trackTimeMillis / 60000) : null,
    credit: m.artistName ? `Directed by ${m.artistName}` : '',
    people: [],
    source: 'iTunes',
  };
}

async function mazeSearch(q) {
  const data = await getJson(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`);
  return data.map((d) => fromMaze(d.show));
}

async function keylessSearch(q, type) {
  const jobs = [];
  if (type !== 'show') jobs.push(wikiSearch(q, 'movie'));
  if (type !== 'movie') jobs.push(mazeSearch(q));
  const settled = await Promise.allSettled(jobs);
  settled.filter((x) => x.status === 'rejected').forEach((x) => console.log('media search failed:', x.reason && x.reason.message));
  const lists = settled.filter((x) => x.status === 'fulfilled').map((x) => x.value);
  if (!lists.length) throw settled[0].reason;
  // A show TVmaze doesn't have (or a search that only asked for shows and found none): try Wikipedia.
  if (type === 'show' && !lists.flat().length) lists.push(await wikiSearch(q, 'show').catch(() => []));
  // Alternate movies and shows so both show up near the top.
  const out = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) lists.forEach((l) => l[i] && out.push(l[i]));
  return out;
}

async function mazeDetails(id) {
  const s = await getJson(`https://api.tvmaze.com/shows/${id}?embed[]=cast&embed[]=seasons`);
  const emb = s._embedded || {};
  return {
    ...fromMaze(s),
    seasons: (emb.seasons || []).filter((x) => x.number > 0).length || null,
    people: (emb.cast || []).slice(0, 5).map((c) => c.person && c.person.name).filter(Boolean),
    credit: s.network ? s.network.name : s.webChannel ? s.webChannel.name : '',
  };
}

async function itunesDetails(id) {
  const data = await getJson(`https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&country=US`);
  const m = (data.results || [])[0];
  if (!m) throw Object.assign(new Error('Not found'), { status: 404 });
  return fromItunes(m);
}

/* ---------- Episode lists (shows) ---------- */

// Every episode as { s, e, t, d }: season, episode number, title, air date. Specials (season 0) are left out.
const ep = (s, e, t, d) => ({ s, e, t: t || `Episode ${e}`, d: d || null });

async function tmdbEpisodes(id) {
  const show = await tmdbGet(`/tv/${id}`);
  const seasons = (show.seasons || []).map((x) => x.season_number).filter((n) => n > 0);
  const out = [];
  // TMDB lets one request carry up to 20 seasons.
  for (let i = 0; i < seasons.length; i += 20) {
    const chunk = seasons.slice(i, i + 20);
    const data = await tmdbGet(`/tv/${id}?append_to_response=${chunk.map((n) => `season/${n}`).join(',')}`);
    chunk.forEach((n) => {
      const season = data[`season/${n}`];
      ((season && season.episodes) || []).forEach((x) => out.push(ep(n, x.episode_number, x.name, x.air_date)));
    });
  }
  return out;
}

async function mazeEpisodes(id) {
  const data = await getJson(`https://api.tvmaze.com/shows/${id}/episodes`);
  return data.filter((x) => x.season > 0 && x.number).map((x) => ep(x.season, x.number, x.name, x.airdate));
}

export async function episodes(ref) {
  const [src, a, b] = String(ref || '').split(':');
  if (src === 'tmdb' && a === 'tv' && /^\d+$/.test(b) && hasTmdb()) return tmdbEpisodes(b);
  if (src === 'tvmaze' && /^\d+$/.test(a)) return mazeEpisodes(a);
  throw Object.assign(new Error('Episodes are only available for shows picked from search.'), { status: 400 });
}

/* ---------- Entry points ---------- */

export async function search(q, type = 'all') {
  const query = String(q || '').trim().slice(0, 100);
  if (query.length < 2) return [];
  const kind = ['movie', 'show'].includes(type) ? type : 'all';
  const results = hasTmdb() ? await tmdbSearch(query, kind) : await keylessSearch(query, kind);
  return results.slice(0, 20);
}

export async function details(ref) {
  const [src, a, b] = String(ref || '').split(':');
  if (src === 'tmdb' && (a === 'movie' || a === 'tv') && /^\d+$/.test(b) && hasTmdb()) return tmdbDetails(a, b);
  if (src === 'tvmaze' && /^\d+$/.test(a)) return mazeDetails(a);
  if (src === 'wiki' && /^\d+$/.test(a)) return wikiDetails(a);
  if (src === 'itunes' && /^\d+$/.test(a)) return itunesDetails(a);
  throw Object.assign(new Error('Unknown title'), { status: 400 });
}

/** GET /api/media?q=…&type=all|movie|show  or  ?ref=tmdb:movie:603  or  ?episodes=tvmaze:82 */
export async function handle(params, send) {
  try {
    if (params.episodes) return send(200, { episodes: await episodes(params.episodes) });
    // `item` is the same as `ref` (some link cleaners strip a `ref=` parameter).
    if (params.ref || params.item) return send(200, { item: await details(params.ref || params.item) });
    return send(200, { results: await search(params.q, params.type), source: hasTmdb() ? 'TMDB' : 'Wikipedia + TVmaze' });
  } catch (e) {
    const status = e.status === 404 || e.status === 400 ? e.status : 502;
    return send(status, { error: status === 502 ? 'The movie database didn’t answer. Try again in a moment.' : e.message });
  }
}
