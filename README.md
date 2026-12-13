# LinkYard

<a href="https://chromewebstore.google.com/detail/linkyard/gjiooiibelbfndjihhkppkflbflopnpp">
  <picture>
    <source media="(max-width: 520px)" srcset="src/assets/marketing/linkyard-promo-440x280.png">
    <img src="screenshots/store/marquee.png" alt="LinkYard – Keep the sources for your story together. Save links as you read. Find them again as you write." width="100%">
  </picture>
</a>

**Collect and organize source links for your next article, interview or analysis.**

Which report did that rent figure come from? Save links to the original statistics, a housing study and earlier coverage in one LinkYard project. When you need to check a number, search that project in Chrome’s side panel and reopen the source.

[Add LinkYard to Chrome](https://chromewebstore.google.com/detail/linkyard/gjiooiibelbfndjihhkppkflbflopnpp) · Desktop Chrome 116 or later

## How do you use LinkYard for research?

- **Journalists and editors** can gather links to surveys, data tables and local reporting for an article, then reopen the original table during fact-checking.
- **Researchers and analysts** can group annual reports and pricing pages from a company and its competitors for a market comparison.
- **Bloggers and specialist writers** can keep links to the study, methods and technical documentation behind a claim in a post.

Preparing for an interview? Collect links to your guest’s published work, previous interviews and public statements while drafting questions. For a video, podcast or newsletter, copy the project’s links into your show notes or reading list.

## Save a source as you read

<p align="center">
  <img src="screenshots/store/project.png" alt="One article, one project. Links to rent data and housing reports sit together in the Housing project." width="720">
</p>

1. Open LinkYard from Chrome’s extensions menu. Select **Create project** and name it after the story or topic.
2. Right-click a link on a web page. Choose your current project or select **Add to LinkYard** to pick another one. **New Project…** starts a project with that link.
3. To save the page you’re reading, copy its address and paste it into **Add link** in the side panel.

<details>
  <summary>See the first project screen and both panel themes</summary>
  <p align="center">
    <img src="screenshots/welcome.png" alt="Create a project for an article, interview or analysis" width="31%">
    <img src="screenshots/project.png" alt="Housing project with five source links, including Austrian rent figures and a Eurostat dashboard" width="31%">
    <img src="screenshots/project-light.png" alt="The same housing research in light mode, with a separate Interview project" width="31%">
  </p>
</details>

On a page with several useful references, choose **Collect external links** to add links to other sites in one step. This can include unrelated links such as social profiles. It runs only when you click. If Chrome needs page access, click the LinkYard toolbar icon on that page and try again. Chrome blocks collection on protected pages such as settings and the Chrome Web Store.

## Find the original report

<p align="center">
  <img src="screenshots/store/search.png" alt="Searching the Housing project for Austria brings up two reports to check a figure while writing." width="720">
</p>

Select a project tab and search by title, domain or URL. If LinkYard recorded the title or URL of the page where you found a link, you can search those details too. Use **Rename link…** to give a source a memorable title, or **Move to project…** to file it with a different story.

## Copy the source list into your draft

<p align="center">
  <img src="screenshots/store/copy.png" alt="Copy all links in Project actions puts one URL per line on the clipboard." width="720">
</p>

Choose **Copy URL** for one source. In **Project actions**, **Copy all links** copies every URL in the selected project, newest first, one per line. **Open all links** opens them in separate tabs. Both actions include links hidden by your search.

<details>
  <summary>See search and project actions</summary>
  <p align="center">
    <img src="screenshots/search.png" alt="Searching for Austria in Housing returns two of five saved links" width="42%">
    <img src="screenshots/project-actions.png" alt="Copy all links selected in the project menu, alongside TXT import and export options" width="42%">
  </p>
</details>

## Frequently asked questions

### Does LinkYard save a copy of the article?

LinkYard saves the URL, a title and, when available, the address and title of the page where you found the link. It does not archive articles or search their full text. You need access to the original site to read a source again.

### Can I use the same source in two projects?

Yes. LinkYard skips duplicates within each project. You can save the same report for both an article and an interview.

### How do I import or export a source list?

In **Project actions**, choose **Import TXT…** for a UTF-8 text file with one HTTP or HTTPS URL per line. The limit is 1 MB and 10,000 non-empty lines. LinkYard skips invalid URLs and duplicates.

Export one project at a time. **Export as TXT** gives you a list of URLs you can import again. **Export as JSON** includes details such as titles, dates and source pages when available. Import accepts TXT only.

### Where are my projects stored?

Projects stay in your local Chrome profile across sessions. LinkYard requires no account and has no tracking, analytics or cloud sync. Export the projects you want to keep before uninstalling. Check URLs for private information before sharing a list. See the [privacy policy](PRIVACY.md) for storage, permissions and deletion details.

### How do I switch to light mode?

Click **LinkYard** at the top of the panel to open **About LinkYard**. Turn on **Light mode** or switch it off to return to the default dark theme. LinkYard remembers your choice locally.

<details>
  <summary>See the Light mode switch</summary>
  <p align="center">
    <img src="screenshots/about.png" alt="About LinkYard with Light mode off" width="42%">
    <img src="screenshots/about-light.png" alt="About LinkYard with Light mode on" width="42%">
  </p>
</details>

## Browser screenshots

After `npm ci` and `npx playwright install chromium`, run `npm run screenshots`. Chromium loads the unpacked extension in a temporary profile with sample research projects. Each run replaces the seven [panel images](screenshots/) and the [three Store screenshots and wide banner](screenshots/store/) at the same paths. The README uses the [small Store tile](src/assets/marketing/linkyard-promo-440x280.png) on narrow screens. See the [listing text and screenshot order](docs/linkyard-product-copy.md).

## Changelog

See the [changelog](docs/changelog.md) for release notes and changes.

## License

MIT
