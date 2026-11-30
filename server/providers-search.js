// FTube - busca unificada em fontes públicas e licenciadas.
const VIDEO_EXT = /\.(mp4|m4v|webm|mov|ogv|ogg)$/i;

async function getJson(url, timeout = 12000) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: { 'User-Agent': 'FTube/1.0 (media discovery)' }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function cleanText(value, max = 500) {
  if (Array.isArray(value)) value = value.join(' ');
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function allowedLicense(value) {
  const license = String(value || '').toLowerCase();
  return (
    license.includes('creativecommons.org/licenses/') ||
    license.includes('creativecommons.org/publicdomain/') ||
    license.includes('public domain') ||
    license.includes('domínio público')
  );
}

async function searchInternetArchive(term) {
  const params = new URLSearchParams();
  params.set('q', `(${term}) AND mediatype:movies`);
  params.append('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'description');
  params.append('fl[]', 'year');
  params.append('fl[]', 'mediatype');
  params.set('rows', '10');
  params.set('page', '1');
  params.set('output', 'json');

  const data = await getJson(`https://archive.org/advancedsearch.php?${params}`);
  const docs = data.response?.docs || [];

  const results = await Promise.all(docs.slice(0, 8).map(async item => {
    try {
      const metadata = await getJson(
        `https://archive.org/metadata/${encodeURIComponent(item.identifier)}`
      );
      const files = metadata.files || [];
      const file = files.find(f =>
        VIDEO_EXT.test(f.name || '') &&
        !String(f.name).startsWith('__') &&
        f.private !== 'true' &&
        Number(f.size || 0) > 0
      );

      const license = metadata.metadata?.licenseurl || metadata.metadata?.rights || '';
      const authorized = allowedLicense(license);
      const fileUrl = file
        ? `https://archive.org/download/${encodeURIComponent(item.identifier)}/${String(file.name).split('/').map(encodeURIComponent).join('/')}`
        : '';

      return {
        id: `ia-${item.identifier}`,
        title: cleanText(item.title, 180) || item.identifier,
        channel: 'Internet Archive',
        provider: 'Internet Archive',
        time: item.year ? String(item.year) : 'Acervo público',
        tag: 'INTERNET ARCHIVE',
        category: 'Documentários',
        description: cleanText(item.description, 450) || 'Vídeo encontrado no Internet Archive.',
        videoUrl: fileUrl || undefined,
        embedUrl: `https://archive.org/embed/${encodeURIComponent(item.identifier)}`,
        externalUrl: `https://archive.org/details/${encodeURIComponent(item.identifier)}`,
        thumbnailUrl: `https://archive.org/services/img/${encodeURIComponent(item.identifier)}`,
        license: cleanText(license, 200) || 'Licença não identificada',
        attribution: 'Internet Archive',
        downloadAuthorized: Boolean(file && authorized)
      };
    } catch {
      return null;
    }
  }));

  return results.filter(Boolean);
}

async function searchWikimedia(term) {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `filetype:video ${term}`,
    gsrnamespace: '6',
    gsrlimit: '12',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|mediatype',
    iiurlwidth: '640',
    format: 'json',
    origin: '*'
  });

  const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params}`);
  const pages = Object.values(data.query?.pages || {});

  return pages.map(page => {
    const info = page.imageinfo?.[0];
    if (!info || info.mediatype !== 'VIDEO' || !info.url) return null;

    const meta = info.extmetadata || {};
    const license = cleanText(meta.LicenseShortName?.value || meta.UsageTerms?.value, 120);
    const authorized = allowedLicense(
      `${license} ${meta.LicenseUrl?.value || ''}`
    );

    return {
      id: `commons-${page.pageid}`,
      title: cleanText(page.title?.replace(/^File:/, ''), 180),
      channel: 'Wikimedia Commons',
      provider: 'Wikimedia Commons',
      time: 'Wikimedia',
      tag: 'WIKIMEDIA',
      category: 'Documentários',
      description: cleanText(meta.ImageDescription?.value, 450) || 'Vídeo do Wikimedia Commons.',
      videoUrl: info.url,
      externalUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
      thumbnailUrl: info.thumburl || info.url,
      license: license || 'Licença não identificada',
      attribution: cleanText(meta.Artist?.value || 'Wikimedia Commons', 200),
      downloadAuthorized: authorized
    };
  }).filter(Boolean);
}

async function searchPixabay(term) {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return [];

  const params = new URLSearchParams({
    key,
    q: term,
    video_type: 'all',
    safesearch: 'true',
    per_page: '12'
  });

  const data = await getJson(`https://pixabay.com/api/videos/?${params}`);
  return (data.hits || []).map(item => {
    const rendition = item.videos?.medium || item.videos?.small || item.videos?.large;
    if (!rendition?.url) return null;

    return {
      id: `pixabay-${item.id}`,
      title: cleanText(item.tags || 'Vídeo do Pixabay', 180),
      channel: item.user || 'Pixabay',
      provider: 'Pixabay',
      time: item.duration ? `${item.duration}s` : 'Pixabay',
      tag: 'PIXABAY',
      category: 'Documentários',
      description: `Vídeo disponibilizado por ${item.user || 'Pixabay'}.`,
      videoUrl: rendition.url,
      externalUrl: item.pageURL,
      thumbnailUrl: rendition.thumbnail || '',
      license: 'Pixabay Content License',
      attribution: item.user || 'Pixabay',
      downloadAuthorized: true
    };
  }).filter(Boolean);
}

export async function searchMediaProviders(term) {
  const providers = [
    { name: 'Internet Archive', run: () => searchInternetArchive(term) },
    { name: 'Wikimedia Commons', run: () => searchWikimedia(term) },
    { name: 'Pixabay', run: () => searchPixabay(term) }
  ];

  const settled = await Promise.all(providers.map(async provider => {
    try {
      const items = await provider.run();
      return { name: provider.name, status: 'online', count: items.length, items };
    } catch (error) {
      console.error(`[FTube] ${provider.name}:`, error.message);
      return { name: provider.name, status: 'indisponível', count: 0, items: [] };
    }
  }));

  return {
    items: settled.flatMap(result => result.items),
    providers: settled.map(({ name, status, count }) => ({ name, status, count }))
  };
}

export function getMediaProviderStatus() {
  return [
    { name: 'Internet Archive', enabled: true, requiresKey: false },
    { name: 'Wikimedia Commons', enabled: true, requiresKey: false },
    { name: 'Pixabay', enabled: Boolean(process.env.PIXABAY_API_KEY), requiresKey: true }
  ];
}
