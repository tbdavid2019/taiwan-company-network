const dataBase = `${import.meta.env.BASE_URL}data`;
const cache = new Map();

async function loadJson(fileName) {
  if (!cache.has(fileName)) {
    const request = fetch(`${dataBase}/${fileName}`).then(async (response) => {
      if (!response.ok) {
        throw new Error(`Unable to load ${fileName} (${response.status})`);
      }
      return response.json();
    });
    cache.set(fileName, request);
  }
  return cache.get(fileName);
}

function loadChunks(manifestFileName) {
  return loadJson(manifestFileName).then(async ({ chunks }) => {
    const chunkData = await Promise.all(chunks.map((fileName) => loadJson(fileName)));
    return Object.assign({}, ...chunkData);
  });
}

export function loadGraph() {
  return loadChunks("graph_manifest.json");
}

export function loadCompanyDetails() {
  return loadChunks("company_details_manifest.json");
}

export async function loadCompanyAliases() {
  const payload = await loadJson("company_aliases.json");
  return payload.aliases || {};
}
