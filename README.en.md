<p align="center">
  <img src="docs/imagenes/portada.png" alt="Radar de vivienda: your idealista and Fotocasa alerts hold the history of every home. Use it to look ahead." width="100%">
</p>

<p align="center">
  <b><a href="docs/instalacion.md#programa-para-windows-y-mac">Download for Windows and Mac</a></b> ·
  <a href="https://royo-cloud.github.io/radar-vivienda/">Try the demo</a> ·
  <a href="README.md">Español</a>
</p>

Spanish property portals have no memory. A flat is taken down, comes back with a new ID, and its days on market restart from zero. The price cut disappears too.

Your inbox remembers. **Radar de vivienda** (“housing radar”) reads the alert emails you already get from idealista and Fotocasa, rebuilds each home's history and uses it to **look ahead**: which homes are likely to cut their price and when, which ones not to let go, and how often one like the one you want comes up. The app and the docs are in Spanish; this page covers the essentials.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagenes/anticipar-oscuro.png">
  <img src="docs/imagenes/anticipar.png" alt="Homes for sale, each with a 30-day strip showing when a price cut is most likely, its probability and the price it would drop to">
</picture>

None of this is on any portal or in any statistic: it comes from your own history, which cannot be rebuilt later. If you already get alerts, it started the day you created them.

## What it does

- **Keeps watch for you.** The Windows and Mac app reads your mail every half hour and notifies you when a home like the one you want is listed or drops to a good price.
- **Anticipates price cuts.** It counts how often homes in your area drop, depending on how long the price has been still and how many cuts came before, and gives each one a 30-day probability. Then it goes back in time and checks whether its forecasts came true.
- **Tells you whether to hurry**: what waiting a month saves on average, the odds that the home will be gone, and how often one just as good comes up.
- **Merges relisted homes.** The same flat posted three times counts once, with all its days on market and all its price cuts.
- **Values every home and shows its working.** It picks the ten closest comparables, adjusts their prices for what sets them apart, and cross-checks with a hedonic regression. Every valuation comes with a range and a confidence level.
- **Measures its own error** in your area, using the metrics of the Bank of Spain and the IAAO (International Association of Assessing Officers).
- **Compares asking prices with closing prices**, using notarial data and the official house price index.
- **Does the sums**: transfer tax by region, fees, refurbishment, what the bank would lend if the appraisal comes in low, and rental yield.
- **Useful from the first email.** While your history is short it starts from what is already known: what each feature is worth, measured on 147,536 homes, and published market figures. In Madrid, also the notarial prices of its 135 neighbourhoods, which you can browse without any alerts.
- **Works anywhere in Spain.** Each alert is an area.
- **Stays yours.** No server, no account, no third-party packages. It never visits the portals: it only reads what they emailed you.

## Get started

| I want to… | Do this |
| --- | --- |
| Have it update itself and notify me | Download the app for [Windows](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/Radar-de-vivienda-Windows.exe) or [Mac](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/Radar-de-vivienda-Mac.dmg) and connect your mail with an app password: Gmail, iCloud, Yahoo or any IMAP server ([steps](docs/instalacion.md#programa-para-windows-y-mac)). The installers are not signed, so the system will warn you |
| See it | Open the [demo](https://royo-cloud.github.io/radar-vivienda/), or [download `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html) and open it |
| Have it work with my computer off | Gmail: one Google Sheet and [three files to paste](docs/instalacion.md#recolector-para-gmail) |
| Load an export of my mail | [Download `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html), open it and drop the Google Takeout `.zip`, an `.mbox` or `.eml` files in the “Datos” tab |
| Use the command line | `npx github:royo-cloud/radar-vivienda importar alertas.mbox --situar` (needs Node 22+ and Git) |

## How accurate is it?

**Values.** Tested on real homes in 180 neighbourhoods of three cities ([idealista18](https://github.com/paezha/idealista18), open data): it sees some homes and values others it has not seen. Median error:

| Homes seen | Madrid | Barcelona | Valencia |
| --- | ---: | ---: | ---: |
| 15 | 13.5% | 13.3% | 17.8% |
| 60 | 11.8% | 12.2% | 15.9% |
| 250 | 10.5% | 11.1% | 13.2% |
| Neighbourhood median alone | 15.1% | 14.1% | 18.3% |

Each value carries a range built to hold eight times out of ten; here it held between 79% and 90% of the time.

**Price cuts.** In a real eight-month history, going back to twelve past dates, 15% of the homes it rated most likely cut their price within 30 days, against 8% of the least likely. It tells them apart; it does not foresee which one will drop.

This is error against **asking** prices, not sale prices, and it is **not an appraisal**: nobody has visited the home, and a bank would not accept it. Method and sources: [metodologia.md](docs/metodologia.md), [tasacion.md](docs/tasacion.md).

## Privacy

Everything stays in your browser, your own Google Sheet or your disk. The only outgoing requests go to official sources (the national street directory, land registry and statistics office, plus the notaries' price map if you opt in) and carry street names or postcodes, never your emails. The desktop app also connects to your mail server, read-only, and asks GitHub at start-up and once a day whether there is a newer version. In `radar.html` a strict content security policy enforces it; the page served by Google cannot carry one. Details in [privacidad.md](docs/privacidad.md).

## Contributing

A new portal is [one file and one test](docs/portales.md). Reports of emails that are read wrongly are the most useful contribution. Issues in English are welcome.

## Licence

The program is under the [MIT licence](LICENSE); the Madrid data file, `src/datos/madrid.js`, derives in part from idealista18 and is under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) ([sources](docs/fuentes.md#datos-que-van-dentro)). Independent project, not affiliated with idealista, Fotocasa, the Spanish notaries, INE or the Madrid regional government. The demo town, its streets and its homes are fictional.
