<p align="center">
  <img src="src/assets/icons/icon-128.png" alt="LinkYard logo" width="128" height="128">
</p>

# LinkYard 🔗

LinkYard is a Chrome extension that organizes saved links into projects.
It keeps research sources together and easy to find while you browse.
Your collections stay on your device, without an account or tracking.

<p align="center">
  <img src="screenshots/project.png" alt="LinkYard research project with five saved links in dark mode" width="42%">
  <img src="screenshots/project-light.png" alt="The same project in light mode" width="42%">
</p>

Create a project for a story, topic or reading list, then save useful links from Chrome's right-click menu. Open the side panel to review your collection alongside the page you are reading. When you need the links elsewhere, export the project as JSON or a plain TXT list.

## What it does

- Save links to an existing or new project from the right-click menu.
- Add links manually or collect external links from the current page.
- Switch between projects and search by title, URL, domain or source.
- Skip duplicate links within each project.
- Rename, move, copy or delete links, and open a project's links in new tabs.
- Import TXT link lists and export projects as JSON or TXT.
- Keep collections locally across browser sessions.

## Install

### Chrome Web Store

Install [LinkYard from the Chrome Web Store](https://chromewebstore.google.com/detail/linkyard/gjiooiibelbfndjihhkppkflbflopnpp) in desktop Chrome 116 or later on Windows, macOS or Linux. Pin LinkYard in Chrome's extensions menu, then click its toolbar icon to open the side panel and create your first project.

## Save links while you browse

Right-click a link to save it to your current project, choose another project under **Add to LinkYard**, or select **New Project…** to start a collection with that link. You can also paste a URL into **Add link** in the side panel.

<details>
  <summary>See the first project screen</summary>
  <p align="center">
    <img src="screenshots/welcome.png" alt="LinkYard welcome screen with the Create project button" width="360">
  </p>
</details>

## Find and organize your research

Project tabs show link counts and keep separate topics within reach, with the newest links listed first. Search the selected project, give links recognizable names, move them between projects, or choose **Open all links** from the project menu to revisit the whole collection.

Choose **Copy all links** from the project menu to copy every URL in the selected project, one per line, newest first. The list includes links hidden by the current search.

<details>
  <summary>See search and project actions</summary>
  <p align="center">
    <img src="screenshots/search.png" alt="Search results showing three of five links matching data" width="42%">
    <img src="screenshots/project-actions.png" alt="Project actions including Copy all links, TXT import and export options" width="42%">
  </p>
</details>

## Switch to light mode

Click **LinkYard** at the top of the side panel to open **About LinkYard**. Turn on **Light mode** to use a light background or turn it off to return to the default dark theme. LinkYard remembers your choice locally.

<details>
  <summary>See the Light mode switch</summary>
  <p align="center">
    <img src="screenshots/about.png" alt="About LinkYard with Light mode off" width="42%">
    <img src="screenshots/about-light.png" alt="About LinkYard with Light mode on" width="42%">
  </p>
</details>

## Collect external links from a page

Click **Collect external links** to save links pointing to other websites from the current page into the selected project, keeping link text and source information where available. Duplicates are skipped. Collection requires page access and is unavailable on Chrome settings, the Web Store and other protected pages.

## Import and export link lists

Choose **Import TXT…** from the project menu to add a UTF-8 file containing one complete HTTP or HTTPS URL per line. Files can contain up to 10,000 links and be up to 1 MB, with duplicates and invalid lines skipped. Export a project as JSON to retain link details, or as TXT for a URL-only list you can reuse elsewhere.

## Keep your collections local

Your projects and links stay in your Chrome profile, with no account, cloud sync, analytics or tracking. Export projects before uninstalling to keep your links, and read the [privacy policy](PRIVACY.md) for details about storage, permissions and deletion.

## Who it is for

- Journalists collecting sources for separate stories.
- Researchers organizing references by topic or project.
- Writers and students gathering reading lists.
- Professionals comparing products, services or competitors.

## Browser screenshots

After `npm ci` and `npx playwright install chromium`, run `npm run screenshots` to refresh the seven images in this README. Chromium loads the unpacked extension in a temporary profile with sample projects. Each run replaces the same PNGs in [screenshots/](screenshots/). Commit and push the updated images to refresh them on GitHub.

## Changelog

See the [changelog](docs/changelog.md) for release notes and changes.

## License

MIT
