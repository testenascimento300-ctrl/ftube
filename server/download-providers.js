// FTube - motor de provedores de download
// Somente provedores com autorização para entregar o arquivo.

const providers = [];

export function registerDownloadProvider(provider) {
  if (!provider || typeof provider.resolve !== "function") {
    throw new Error("Provedor de download inválido.");
  }
  providers.push(provider);
}

function validHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export async function resolveDownload(source) {
  if (!source || !validHttpUrl(source.url)) {
    return {
      available: false,
      reason: "Endereço de vídeo inválido."
    };
  }

  for (const provider of providers) {
    try {
      if (!provider.supports(source)) continue;

      const result = await provider.resolve(source);

      if (result?.authorized && result?.url && validHttpUrl(result.url)) {
        return {
          available: true,
          provider: provider.name,
          formats: result.formats || [],
          downloadUrl: result.url
        };
      }
    } catch (error) {
      console.error(
        `[FTube] Provedor ${provider.name} indisponível:`,
        error.message
      );
    }
  }

  return {
    available: false,
    reason: "Nenhum provedor autorizado disponibilizou o arquivo."
  };
}

export function listDownloadProviders() {
  return providers.map(provider => ({
    name: provider.name,
    enabled: true
  }));
}

// Provedor para arquivos de mídia com URL direta.
// Não extrai nem contorna proteções de plataformas.
registerDownloadProvider({
  name: "direct-media",
  supports(source) {
    return source.type === "direct" && validHttpUrl(source.url);
  },
  async resolve(source) {
    return {
      authorized: source.downloadAuthorized === true,
      url: source.url,
      formats: ["original"]
    };
  }
});
