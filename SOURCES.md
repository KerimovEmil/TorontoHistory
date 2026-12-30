# Sources, Citations & Licensing Attribution

All repository code, schemas, and curation scripts are licensed under the **GNU General Public License v3.0** ([`LICENSE`](LICENSE)). Third-party historical GIS datasets, census statistics, and archival maps retain their respective upstream licenses listed below and in machine-readable form in [`sources/registry.json`](sources/registry.json).

> **Non-Commercial Data Notice:** Datasets marked **No** in the *Commercial Use* column (such as *Lost Rivers* under `CC-BY-NC-SA-4.0`) are explicitly flagged `"commercial_use_allowed": false` in both `sources/registry.json` and their GeoJSON `metadata` headers so downstream builds can filter or honor non-commercial terms automatically.

## Primary Geospatial & Open Data Sources

| Source ID | Title | Author / Institution | License | Commercial Use | Persistent Link / DOI |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `borealis-fortin-2023-annexations` | City of Toronto Historical Annexation Boundaries (1834–1967) | Marcel Fortin (U of T Map & Data Library) | `CC-BY-4.0` | Yes | [doi:10.5683/SP3/XN2NRW](https://borealisdata.ca/dataset.xhtml?persistentId=doi:10.5683/SP3/XN2NRW) |
| `borealis-fortin-2022-wards` | Toronto Historical Ward Boundaries (1834–1914) | Marcel Fortin (U of T Map & Data Library) | `CC-BY-SA-4.0` | Yes | [doi:10.5683/SP3/J9NXFN](https://borealisdata.ca/dataset.xhtml?persistentId=doi:10.5683/SP3/J9NXFN) |
| `borealis-fortin-2022-streetcars` | Toronto Historical Streetcar Routes (1861–1961) | Marcel Fortin (U of T Map & Data Library) | `CC-BY-SA-4.0` | Yes | [doi:10.5683/SP3/SCB4JJ](https://borealisdata.ca/dataset.xhtml?persistentId=doi:10.5683/SP3/SCB4JJ) |
| `borealis-fortin-2020-hydrography` | Historical Hydrography of Toronto (1802–1886) | Marcel Fortin (U of T Map & Data Library) | `CC-BY-SA-4.0` | Yes | [doi:10.5683/SP2/IYS0K9](https://borealisdata.ca/dataset.xhtml?persistentId=doi:10.5683/SP2/IYS0K9) |
| `borealis-fortin-2022-lost-rivers` | Lost Rivers — Disappearing Rivers of Toronto | Marcel Fortin & Lost Rivers Project | `CC-BY-NC-SA-4.0` | **No** | [doi:10.5683/SP2/2AHETH](https://borealisdata.ca/dataset.xhtml?persistentId=doi:10.5683/SP2/2AHETH) |
| `borealis-fortin-2022-building-dates` | Toronto Building Construction Dates (Pre-1901–2003) | Marcel Fortin (U of T Map & Data Library) | `CC-BY-NC-4.0` | **No** | [doi:10.5683/SP3/UCAWTY](https://borealisdata.ca/dataset.xhtml?persistentId=doi:10.5683/SP3/UCAWTY) |
| `cot-open-former-municipalities` | Former Municipality Boundaries | City of Toronto Open Data | `OGL-Toronto` | Yes | [open.toronto.ca](https://open.toronto.ca/dataset/former-municipality-boundaries/) |
| `cot-open-regional-boundary` | Regional Municipal Boundary | City of Toronto Open Data | `OGL-Toronto` | Yes | [open.toronto.ca](https://open.toronto.ca/dataset/regional-municipal-boundary/) |
| `cot-open-shoreline-evolution` | Heritage Shoreline Evolution | City of Toronto Heritage Planning | `OGL-Toronto` | Yes | [open.toronto.ca](https://open.toronto.ca/dataset/heritage-shoreline-evolution/) |
| `cot-open-heritage-register` | Heritage Register | City of Toronto Heritage Planning | `OGL-Toronto` | Yes | [open.toronto.ca](https://open.toronto.ca/dataset/heritage-register/) |
| `cot-open-heritage-districts` | Heritage Conservation Districts | City of Toronto Heritage Planning | `OGL-Toronto` | Yes | [open.toronto.ca](https://open.toronto.ca/dataset/heritage-conservation-districts/) |
| `cot-open-neighbourhoods` | Neighbourhoods (158-Neighbourhood Model) | City of Toronto Open Data | `OGL-Toronto` | Yes | [open.toronto.ca](https://open.toronto.ca/dataset/neighbourhoods/) |

## Census, Treaty, Legislative & Archival Cartography Authorities

- **Treaties & Indigenous Records:** Mississaugas of the Credit First Nation ([Treaty 13 / Toronto Purchase](https://mncfn.ca/torontopurchase/)) and Crown-Indigenous Relations and Northern Affairs Canada ([Williams Treaties](https://www.rcaanc-cirnac.gc.ca/eng/1100100029000/1581292082919)).
- **Early Town of York Returns (1793–1834):** Edith G. Firth, ed., *The Town of York, 1793–1815* (1962) and *1815–1834* (1966), The Champlain Society.
- **Official Censuses (1851–2021):** Statistics Canada, *Historical Censuses of Canada (1851–1996)* and *Census of Population Profiles (2001–2021, CSD 3520005)* under the Statistics Canada Open Licence.
- **Municipal Statutes:** *An Act to extend the limits of the Town of York and to incorporate the same as the City of Toronto* (1834); *Municipality of Metropolitan Toronto Act* (1953); *City of Toronto Act, 1997* (S.O. 1997, c. 2).
- **Public-Domain Historical Maps:** Library and Archives Canada (National Map Collection), Toronto Public Library (Baldwin Collection of Canadiana), City of Toronto Archives (Fonds 200 & 220), mirrored via Wikimedia Commons (`Category:Old_maps_of_Toronto`).
