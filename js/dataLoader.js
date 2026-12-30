/**
 * Cached JSON & GeoJSON loader for TorontoHistory static GitHub Pages datasets.
 */

const cache = new Map();

export function fetchJSON(relativePath) {
  if (cache.has(relativePath)) {
    return cache.get(relativePath);
  }
  const promise = fetch(relativePath)
    .then((resp) => {
      if (!resp.ok) {
        throw new Error(`Failed to fetch ${relativePath} (${resp.status})`);
      }
      return resp.json();
    })
    .catch((err) => {
      cache.delete(relativePath);
      throw err;
    });
  cache.set(relativePath, promise);
  return promise;
}

export async function loadCoreDatasets() {
  const [
    registry,
    erasIndex,
    treaties,
    townOfYork,
    annexations,
    metroMunis,
    amalgamated,
    population,
    boundaryDefs,
    culturalShifts,
    timeline,
    mapsCatalog,
  ] = await Promise.all([
    fetchJSON("sources/registry.json"),
    fetchJSON("data/boundaries/boundary_eras_index.json"),
    fetchJSON("data/boundaries/indigenous_treaties.geojson"),
    fetchJSON("data/boundaries/town_of_york_1793_1834.geojson"),
    fetchJSON("data/boundaries/annexations_1834_1967.geojson"),
    fetchJSON("data/boundaries/metro_municipalities_1954_1997.geojson"),
    fetchJSON("data/boundaries/city_boundary_1998_present.geojson"),
    fetchJSON("data/demographics/population_1793_2021.json"),
    fetchJSON("data/demographics/boundary_definitions.json"),
    fetchJSON("data/demographics/cultural_shifts_1871_2021.json"),
    fetchJSON("data/timeline/events.json"),
    fetchJSON("data/maps/catalog.json"),
  ]);

  const sourceMap = new Map(registry.sources.map((s) => [s.id, s]));

  return {
    registry,
    sourceMap,
    erasIndex,
    treaties,
    townOfYork,
    annexations,
    metroMunis,
    amalgamated,
    population,
    boundaryDefs,
    culturalShifts,
    timeline,
    mapsCatalog,
  };
}
