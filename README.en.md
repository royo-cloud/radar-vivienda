<p align="center">
  <img src="docs/imagenes/portada.png" alt="Radar de vivienda: your idealista and Fotocasa alerts, turned into the memory of the market" width="100%">
</p>

<p align="center">
  <b><a href="https://royo-cloud.github.io/radar-vivienda/">Try the demo</a></b> ·
  <a href="README.md">Español</a>
</p>

Spanish property portals have no memory. A flat is taken down, comes back with a new ID, and its days on market restart from zero. The price cut disappears too.

Your inbox remembers. **Radar de vivienda** (“housing radar”) reads the alert emails you already get from idealista and Fotocasa and rebuilds each home's history: how long it has really been for sale, how much it has dropped, what is being asked for similar homes, and how far to trust that figure. The app and the docs are in Spanish; this page covers the essentials.

<p align="center">
  <img src="docs/imagenes/recorrido.gif" alt="From the map to a listing, and from the listing to its valuation with ten comparables" width="860">
</p>

## What it does

- **Merges relisted homes.** The same flat posted three times counts once, with all its days on market and all its price cuts.
- **Values every home and shows its working.** It picks the ten closest comparables, adjusts their prices for what sets them apart, and cross-checks with a hedonic regression. Every valuation comes with a range and a confidence level.
- **Measures its own error** in your area, using the metrics of the Bank of Spain and the IAAO (International Association of Assessing Officers).
- **Compares asking prices with closing prices**, using notarial data and the official house price index.
- **Does the sums**: transfer tax by region, fees, refurbishment, what the bank would lend if the appraisal comes in low, and rental yield.
- **Works anywhere in Spain.** Each alert is an area.
- **Stays yours.** No server, no account, no runtime dependencies. It never visits the portals: it only reads what they emailed you.

## Get started

| I want to… | Do this |
| --- | --- |
| See it | Open the [demo](https://royo-cloud.github.io/radar-vivienda/), or [download `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html) and open it |
| Keep it up to date automatically | Gmail: one Google Sheet and [three files to paste](docs/instalacion.md#recolector-para-gmail) |
| Load an export of my mail | [Download `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html), open it and drop the Google Takeout `.zip`, an `.mbox` or `.eml` files in the “Datos” tab |
| Use the command line | `npx github:royo-cloud/radar-vivienda importar alertas.mbox --situar` (needs Node 22+ and Git) |

## How accurate is it?

In a real urban area with 379 comparable homes, valuing each one as if its price were unknown:

| Confidence | Homes | Median error |
| --- | ---: | ---: |
| High | 181 | 7.3% |
| Medium | 108 | 10.7% |
| Low | 90 | 19.3% |
| **All** | **379** | **10.0%** |

The neighbourhood median alone missed by 13.3%. Each value carries a range built to hold eight times out of ten; tested on homes it had not seen, it held between 81% and 89% of the time. This is error against **asking** prices, not sale prices, and it is **not an appraisal**: nobody has visited the home. A bank would not accept it either: the mean error is 15%, and the Bank of Spain treats more than 13% as excessive in appraisers' models. Method and sources: [metodologia.md](docs/metodologia.md), [tasacion.md](docs/tasacion.md).

## Privacy

Everything stays in your browser, your own Google Sheet or your disk. The only outgoing requests go to official sources (the national street directory, land registry and statistics office, plus the notaries' price map if you opt in) and carry street names or postcodes, never your emails. In `radar.html` a strict content security policy enforces it; the page served by Google cannot carry one. Details in [privacidad.md](docs/privacidad.md).

## Contributing

A new portal is [one file and one test](docs/portales.md). Reports of emails that are read wrongly are the most useful contribution. Issues in English are welcome.

## Licence

[MIT](LICENSE). Independent project, not affiliated with idealista, Fotocasa or the Spanish notaries. The demo town, its streets and its homes are fictional.
