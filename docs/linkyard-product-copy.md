# LinkYard product copy

## Publication baseline

The [Chrome Web Store listing](https://chromewebstore.google.com/detail/linkyard/gjiooiibelbfndjihhkppkflbflopnpp) showed **0.3.0** in English on 13 December 2026. The local release ZIP matched the runtime files in [55fa427](https://github.com/oliverjessner/LinkYard/tree/55fa427b7d32c61b427a2150988d4bdfb5d155fc). All features described below were available in that release.

Version **0.3.1** was submitted for review on 13 December 2026 with automatic publication enabled. It includes the revised summary and side panel copy. The Store submission also includes the English description, three research screenshots, the existing context menu example in fourth position and both promotional tiles.

| Surface | Where to edit |
| --- | --- |
| Extension and Store summary | [manifest.json](../manifest.json), [side panel](../src/sidepanel/index.html) and [dialogs](../src/sidepanel/app.js). English is the only extension language. There is no `_locales` directory. |
| Store description and screenshots | Developer Dashboard → LinkYard → Store listing → English. The summary comes from the uploaded package’s manifest. [Listing fields](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) · [Package updates](https://developer.chrome.com/docs/webstore/update) |
| Project homepage in the Store dashboard | [GitHub README](../README.md) and [privacy policy](../PRIVACY.md). The repository’s About description is a separate GitHub setting. |
| German website | The Store links to [Oliver Jessner](https://oliverjessner.at/). The [Product Lab](https://oliverjessner.at/product-lab/) card and its structured data come from [pages/product-lab.md](https://github.com/oliverjessner/oliverjessner.github.io/blob/main/pages/product-lab.md), under `external_projects` → `linkyard`. The site also lists LinkYard in [llms.txt](https://github.com/oliverjessner/oliverjessner.github.io/blob/main/llms.txt). |

## Chrome Web Store · English

### Name

LinkYard

### Summary · manifest description

Collect source links for your next article, interview or analysis. Organize them by project in Chrome’s side panel.

### Detailed description

```text
Keep the sources for each story in one place. LinkYard lets you save links as you research and find them again in Chrome’s side panel when you need to check a fact.

What are you working on?

• Reporting a story about rents? Save the original figures, a housing study and earlier coverage in one project. Reopen the data when your editor asks about a number.
• Preparing for an interview? Collect your guest’s published work, public statements and previous interviews as you draft questions.
• Comparing companies? Group annual reports, pricing pages and competitors’ filings for your analysis.
• Writing a technical post? Keep links to the studies, methods and documentation behind your claims.

You can also use one project per video, podcast episode or newsletter issue and copy the links into your notes.

Save a source
Right-click a link and choose a project, or paste a URL into the side panel. On a page with several references, choose Collect external links to add links to other sites. LinkYard skips duplicates within the project.

Find it again
Switch between projects and search the selected one by title, domain or URL. When available, you can also search by the page where you found a link. Rename links to make them easier to recognize or move them to another project.

Use your source list
Copy one URL or all the links in a project, one per line. Export a project as TXT for a list of URLs or as JSON to keep titles, dates and source details. You can import URL lists from TXT files.

Your projects stay in your local Chrome profile. LinkYard saves links and their details, without archiving the articles. No account, tracking or cloud sync.
```

### Screenshots · upload order

Each [1280 × 800 PNG](https://developer.chrome.com/docs/webstore/images#screenshots) includes the following headline and caption. Edit the [browser template](../scripts/store-screenshots.html) and run `npm run screenshots` to refresh them.

| File | Headline | Caption |
| --- | --- | --- |
| 1 · [project.png](../screenshots/store/project.png) | One article. One project. | Save links to rent data and housing reports as you research a story. |
| 2 · [search.png](../screenshots/store/search.png) | Find the report again. | Search your project for “Austria” to check a figure while you write. |
| 3 · [copy.png](../screenshots/store/copy.png) | Copy your source links. | Paste all the links from one project into your notes, one URL per line. |

### Promotional artwork

The [README](../README.md) uses the same two images as the Store. The small tile keeps the folder and product name legible on narrow screens. The [banner template](../scripts/store-marquee.html) combines the [high-resolution folder](../src/assets/marketing/linkyard-folder-3520x2240.png) with the headline and supporting line. Run `npm run screenshots` to rebuild the banner.

| Placement | Text |
| --- | --- |
| [Small tile · 440 × 280](../src/assets/marketing/linkyard-promo-440x280.png) | LinkYard |
| [Marquee · 1400 × 560](../screenshots/store/marquee.png) | LinkYard |
| Marquee · headline | Keep the sources for your story together. |
| Marquee · supporting line | Save links as you read. Find them again as you write. |

## GitHub · About → Description

Save source links for articles, interviews and analysis. Organize and search them by project in Chrome’s side panel.

## Deutsche Produktseite · Texte für eine eigene LinkYard-Seite

Derzeit gibt es eine Karte im gemeinsamen Portfolio. Die folgenden Felder gelten für eine eigenständige Produktseite. Titel und Metadaten des Portfolios gelten für alle dort aufgeführten Projekte.

### Seitentitel und Vorschautexte

| Feld | Text |
| --- | --- |
| `meta_title` · `og:title` · `twitter:title` | LinkYard – Quellenlinks für Artikel und Analysen sammeln |
| `meta_description` · `og:description` · `twitter:description` | Sammle Links für Artikel, Interviews und Analysen. Mit LinkYard findest du sie nach Projekt geordnet in der Chrome-Seitenleiste wieder. Lokal und ohne Konto. |
| `image_alt` · `og:image:alt` · `twitter:image:alt` für das Projektbild | LinkYard zeigt Quellen zu Mietpreisen in Österreich und ein separates Projekt für ein Interview. |

### Hero

**Produktname**

LinkYard

**Überschrift**

Welche Quelle belegt diese Zahl?

**Unterzeile**

Sammle die Links für deinen Artikel, dein Interview oder deine Analyse in einem Projekt. Beim Schreiben findest du die Studie oder die Originaltabelle direkt in der Chrome-Seitenleiste wieder.

**Primärer Button**

[LinkYard zu Chrome hinzufügen](https://chromewebstore.google.com/detail/linkyard/gjiooiibelbfndjihhkppkflbflopnpp)

**Sekundärer Button**

[Quellcode auf GitHub ansehen](https://github.com/oliverjessner/LinkYard)

### Ein Projekt für jede Recherche

- **Artikel recherchieren.** Für einen Bericht über steigende Mieten sammelst du Links zur Statistik, zur Methodik und zur bisherigen Berichterstattung. Bei Rückfragen der Redaktion kannst du die Originaltabelle wieder öffnen.
- **Ein Interview vorbereiten.** Lege frühere Interviews, öffentliche Aussagen und Fachbeiträge deines Gasts als Links ab. So kannst du beim Formulieren der Fragen den Wortlaut prüfen.
- **Unternehmen vergleichen.** Stelle Geschäftsberichte und Preislisten eines Unternehmens mit denen der Konkurrenz in einem Projekt zusammen.
- **Einen Fachbeitrag belegen.** Halte die Links zu Studien, Messverfahren und technischer Dokumentation bereit, auf die du dich im Text beziehst.

Für ein Video, eine Podcastfolge oder eine Newsletter-Ausgabe kannst du die Quellenlinks gesammelt in deine Notizen übernehmen.

### Vom ersten Link zur Quellenliste

**Beim Lesen speichern**

Klicke mit der rechten Maustaste auf einen Link und wähle das passende Projekt. Du kannst auch eine URL einfügen oder mit „Collect external links“ die externen Links der aktuellen Seite sammeln.

**Beim Schreiben nachschlagen**

Suche im ausgewählten Projekt nach Titel, Domain oder URL. Hat LinkYard den Titel oder die Adresse der Seite erfasst, auf der du den Link gefunden hast, kannst du auch danach suchen.

**Quellen weitergeben**

Mit „Copy all links“ kopierst du alle URLs des Projekts, eine pro Zeile. Für eine Datei exportierst du das Projekt als TXT oder mit weiteren Angaben als JSON.

### Häufige Fragen

**Speichert LinkYard den vollständigen Artikel?**

LinkYard speichert die URL und einen Titel. Wenn verfügbar, kommen Titel und Adresse der Seite hinzu, auf der du den Link gefunden hast. Zum Lesen öffnest du die Originalseite.

**Kann ich dieselbe Quelle für mehrere Beiträge verwenden?**

Ja. LinkYard überspringt doppelte Links innerhalb eines Projekts. Dieselbe Studie kannst du in einem zweiten Projekt erneut speichern.

**Wo liegen meine Recherchen?**

Die Projekte bleiben lokal in deinem Chrome-Profil. Du brauchst kein Konto. LinkYard nutzt weder Tracking noch Cloud-Synchronisierung. Exportiere wichtige Projekte vor der Deinstallation.

**Kann ich eine bestehende Linkliste übernehmen?**

Ja. Wähle im Projektmenü „Import TXT…“ und eine UTF-8-Textdatei mit einer HTTP- oder HTTPS-Adresse pro Zeile. Die Datei darf bis zu 1 MB und 10.000 nicht leere Zeilen enthalten. JSON steht für den Export zur Verfügung.

**Abschlussbutton**

[LinkYard im Chrome Web Store öffnen](https://chromewebstore.google.com/detail/linkyard/gjiooiibelbfndjihhkppkflbflopnpp)
