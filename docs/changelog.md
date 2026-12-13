# 0.3.1

- Updated the extension summary and side panel guidance for collecting and finding source links by research project.
- Clarified project search, TXT imports and page access. Screen readers now announce the project name and the number of matching links.
- Added a housing research example to the README and Chrome Web Store screenshots.

# 0.3.0

- Added a **Light mode** switch in **About LinkYard**. The panel opens in dark mode by default and remembers your choice locally.
- Added **Copy all links** to the project menu. It copies one URL per line for the entire selected project, newest first, even during a search.
- Added `npm run screenshots` to capture the unpacked extension in an isolated Chromium profile with sample links.
- Updated oj-designsystem to 1.0.1 and Playwright to 1.66.0. The packaged design system now follows the exact version in package-lock.json.

# 0.2.5

- Kept the header, project controls, search and link-list heading fixed while only project results scroll, and placed **Collect external links** beside **Add link**.
- Added a **Collect external links** button that saves external HTTP/HTTPS links from the current page to the selected project, including link text and source metadata, with duplicate/result feedback.
- Added temporary `activeTab`/`scripting` access for collection on click, with clear recovery messages for missing access and protected pages, and checks for page parsing, project isolation, concurrent actions and storage errors.
- Synchronized the vendored design system with the existing oj-designsystem 0.2.0 dependency pin.
- Added **Import TXT…** to each project's menu for local UTF-8 files with one HTTP/HTTPS URL per line.
- Imports append links in file order, ignore blank lines, skip duplicate/invalid URLs with result counts, and save each batch together without changing other projects.
- Added import validation, persistence/concurrency and browser checks, including file errors, retry after storage failure and narrow-panel dialogs.

# 0.2.3

- Adopted oj-designsystem 0.1.0 with its dark theme, Comfortaa/JetBrains Mono fonts, local Font Awesome icons and shared control, list, badge and empty-state styles.
- Replaced custom tab/menu/dialog/toast behavior with OJ helpers, including automatic keyboard tab activation, menu typeahead, tooltips, focus restoration and stacked dismissible notifications.
- Added a visible search label, accessible validation states and local-storage status.
- Committed reproducible design-system assets and licenses, validated their hashes/local URLs, and included them in Chrome release archives.
- Added browser regression checks for side-panel interactions and responsive layouts.

# 0.1.0

- Added the local-first Manifest V3 LinkYard extension with project tabs, side panel and link-only context menus.
- Added search, duplicate detection, link moves and local JSON/TXT exports for projects and the full workspace.
- Integrated the supplied logo as transparent toolbar/extension icons at 16, 32, 48 and 128 pixels and in the panel header.
- Added native Node tests and manifest, asset and syntax checks.
