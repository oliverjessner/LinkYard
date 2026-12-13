import { COMMANDS, MAX_PROJECT_NAME, MAX_TXT_IMPORT_BYTES } from '../constants.js';
import { command, readWorkspace, getVersion, openLink, collectActiveTabLinks, subscribe } from './chrome-client.js';
import { createProjectTabs } from '../components/project-tabs.js';
import { createLinkList } from '../components/link-list.js';
import { createDropdown } from '../components/dropdown.js';
import { createModal } from '../components/modal.js';
import { createToast } from '../components/toast.js';
import { element, icon } from '../components/dom.js';
import { getLinksForProject } from '../services/link-service.js';
import { createExportService, serializeProjectToTxt } from '../services/export-service.js';
import { downloadText } from '../utils/download.js';
import { applyTheme, DEFAULT_THEME_STORAGE_KEY, initTheme, initTooltips } from '../vendor/oj-designsystem/index.js';

function start() {
  const $ = (id) => document.getElementById(id);
  const cleanupTheme = initTheme(document, { defaultTheme: 'dark' });
  const state = { projects: [], links: [], activeProjectId: null, searchQuery: '' };
  let committedActiveProjectId = null;
  let projectSelectionVersion = 0;
  let refreshVersion = 0;
  let pendingCapture = null;
  let takingPending = false;
  let pendingCheckRequested = false;
  let openingLinks = false;
  let collectingLinks = false;
  let disposed = false;
  const toast = createToast(document.body);
  const dropdown = createDropdown($('dropdown'));
  const modal = createModal($('dialog'), () => {
    if (pendingCapture) queueMicrotask(() => createProjectDialog());
  });
  const exports = createExportService(readWorkspace, downloadText);
  const renderTabs = createProjectTabs($('project-tabs'), $('project-panels'), (id) => {
    const version = ++projectSelectionVersion;
    dropdown.close(false);
    state.activeProjectId = id;
    state.searchQuery = '';
    $('search').value = '';
    $('project-results').scrollTop = 0;
    render();
    run(async () => {
      try {
        await mutate(COMMANDS.SET_ACTIVE_PROJECT, { id });
      } catch (error) {
        if (version === projectSelectionVersion) {
          const tabFocused = $('project-tabs').contains(document.activeElement);
          state.activeProjectId = committedActiveProjectId;
          render();
          if (tabFocused) $('project-tabs').querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
        }
        throw error;
      }
    });
  });
  const renderLinks = createLinkList($('link-list'), {
    onOpen: (url) => run(() => openLink(url)),
    onBindMenu: (button, link) => dropdown.bind(button, () => getLinkActions(link)),
  });

  for (const node of document.querySelectorAll('[data-icon]')) node.append(icon(node.dataset.icon));
  const cleanupTooltips = initTooltips(document.body);
  dropdown.bind($('project-menu'), getProjectActions);

  function run(operation) {
    Promise.resolve().then(operation).catch((error) => {
      console.error('LinkYard:', error);
      toast(error.message || 'Something went wrong. Please try again.', { type: 'danger' });
    });
  }

  function activeProject() {
    return state.projects.find((project) => project.id === state.activeProjectId);
  }

  function apply(workspace) {
    const activeId = workspace.settings.activeProjectId;
    committedActiveProjectId = activeId;
    if (activeId !== state.activeProjectId) {
      state.searchQuery = '';
      $('search').value = '';
      $('project-results').scrollTop = 0;
      dropdown.close(false);
    }
    state.projects = workspace.projects;
    state.links = workspace.links;
    state.activeProjectId = activeId;
    $('loading').hidden = true;
    $('error-state').hidden = true;
    render();
  }

  async function refresh() {
    const version = ++refreshVersion;
    const workspace = await readWorkspace();
    if (version === refreshVersion) apply(workspace);
  }

  async function mutate(name, payload) {
    const result = await command(name, payload);
    // Read the latest committed snapshot: another window may have written while
    // the command's context-menu rebuild was finishing.
    await refresh();
    return result;
  }

  function render() {
    const project = activeProject();
    $('collect-external-links').disabled = collectingLinks || !project;
    $('collect-external-links').setAttribute('aria-busy', String(collectingLinks));
    $('welcome').hidden = Boolean(project);
    $('project-panels').hidden = !project;
    $('project-panel').hidden = !project;
    renderTabs(state.projects, state.links, state.activeProjectId);
    if (!project) {
      $('project-menu').setAttribute('aria-label', 'Actions for selected project');
      renderLinks([]);
      return;
    }
    const total = state.links.filter((link) => link.projectId === project.id).length;
    const visible = getLinksForProject({ links: state.links }, project.id, state.searchQuery);
    $('project-menu').setAttribute('aria-label', `Actions for project ${project.name}`);
    $('list-summary').textContent = state.searchQuery ? `${visible.length} OF ${total} ${total === 1 ? 'LINK' : 'LINKS'}` : 'COLLECTED LINKS';
    $('empty-links').hidden = total !== 0 || Boolean(state.searchQuery);
    $('no-results').hidden = !state.searchQuery || visible.length !== 0;
    $('search-status').textContent = state.searchQuery ? `${visible.length} matching ${visible.length === 1 ? 'link' : 'links'} in ${project.name}` : '';
    renderLinks(visible);
  }

  function createProjectDialog() {
    if (modal.isOpen()) return;
    const capture = pendingCapture;
    pendingCapture = null;
    modal.open({
      title: 'New project',
      description: capture ? 'The link you selected will be the first source in this project.' : 'Name the project after the story or topic you’re researching.',
      fields: [{ name: 'name', label: 'Name', placeholder: 'e.g. Vienna rents', maxLength: MAX_PROJECT_NAME }],
      submitLabel: 'Create',
      async onSubmit({ name }) {
        const result = await mutate(COMMANDS.CREATE_PROJECT, { name, linkInput: capture?.input });
        toast(capture ? `Added to ${result.project.name}` : `Created ${result.project.name}`);
      },
    });
  }

  function renameProjectDialog(project) {
    modal.open({
      title: 'Rename project',
      fields: [{ name: 'name', label: 'Name', value: project.name, maxLength: MAX_PROJECT_NAME }],
      async onSubmit({ name }) {
        await mutate(COMMANDS.RENAME_PROJECT, { id: project.id, name });
        toast('Project renamed');
      },
    });
  }

  function deleteProjectDialog(project) {
    const count = state.links.filter((link) => link.projectId === project.id).length;
    modal.open({
      title: 'Delete project?',
      description: `“${project.name}” and its ${count} ${count === 1 ? 'link' : 'links'} will be permanently deleted.`,
      submitLabel: 'Delete project', danger: true,
      async onSubmit() {
        await mutate(COMMANDS.DELETE_PROJECT, { id: project.id });
        toast('Project deleted');
      },
    });
  }

  function addLinkDialog() {
    const project = activeProject();
    if (!project) return createProjectDialog();
    modal.open({
      title: 'Add link',
      description: `Paste a source link to save it in “${project.name}”.`,
      fields: [{ name: 'url', label: 'URL', type: 'url', placeholder: 'https://example.org' }],
      submitLabel: 'Add',
      async onSubmit({ url }) {
        const result = await mutate(COMMANDS.ADD_LINK, { projectId: project.id, input: { url } });
        toast(`${result.duplicate ? 'Already in' : 'Added to'} ${project.name}`, { type: result.duplicate ? 'warning' : 'success' });
      },
    });
  }

  function renameLinkDialog(link) {
    modal.open({
      title: 'Rename link',
      fields: [{ name: 'name', label: 'Name', value: link.title }],
      resolveReturnFocus: () => $('link-list').querySelector(`[data-link-id="${CSS.escape(link.id)}"] .link-menu-button`) || $('search'),
      async onSubmit({ name }) {
        await mutate(COMMANDS.RENAME_LINK, { id: link.id, title: name });
        toast('Link renamed');
      },
    });
  }

  function importTxtDialog(project) {
    modal.open({
      title: 'Import TXT',
      description: `Add links to “${project.name}” from a UTF-8 .txt file. Use one HTTP or HTTPS URL per line. LinkYard skips duplicates and invalid URLs. The limit is 1 MB and 10,000 non-empty lines.`,
      fields: [{ name: 'file', label: 'TXT file', type: 'file', accept: '.txt,text/plain' }],
      submitLabel: 'Import',
      async onSubmit({ file }) {
        if (!(file instanceof File) || !/\.txt$/i.test(file.name)) throw new Error('Choose a .txt file.');
        if (file.size > MAX_TXT_IMPORT_BYTES) throw new Error('TXT files can be up to 1 MB.');
        let text;
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        } catch {
          throw new Error('Could not read this file. Choose a UTF-8 TXT file.');
        }
        const result = await mutate(COMMANDS.IMPORT_PROJECT_TXT, { projectId: project.id, text });
        const skipped = [];
        if (result.duplicates) skipped.push(`${result.duplicates} ${result.duplicates === 1 ? 'duplicate' : 'duplicates'}`);
        if (result.invalid) skipped.push(`${result.invalid} invalid ${result.invalid === 1 ? 'line' : 'lines'}`);
        toast(`Imported ${result.added} ${result.added === 1 ? 'link' : 'links'} into ${project.name}.${skipped.length ? ` Skipped ${skipped.join(' and ')}.` : ''}`, {
          type: skipped.length ? 'warning' : 'success', duration: 8000,
        });
      },
    });
  }

  function moveLinkDialog(link) {
    const targets = state.projects.filter((project) => project.id !== link.projectId);
    if (!targets.length) { toast('Create another project to move this link.', { type: 'info' }); return; }
    modal.open({
      title: 'Move link',
      description: link.title,
      fields: [{ name: 'target', label: 'Project', options: targets.map((project) => ({ value: project.id, label: project.name })) }],
      submitLabel: 'Move',
      async onSubmit({ target }, { setError }) {
        const result = await mutate(COMMANDS.MOVE_LINK, { id: link.id, targetProjectId: target });
        if (result.duplicate) {
          setError(`Already in ${result.project.name}. Choose another project.`);
          return false;
        }
        toast(`Moved to ${result.project.name}`);
      },
    });
  }

  function getLinkActions(link) {
    return [
      { label: 'Open in new tab', onSelect: () => run(() => openLink(link.url)) },
      { label: 'Copy URL', onSelect: () => run(async () => { await navigator.clipboard.writeText(link.url); toast('Link copied'); }) },
      { label: 'Rename link…', onSelect: () => renameLinkDialog(link) },
      { label: 'Move to project…', disabled: state.projects.length < 2, onSelect: () => moveLinkDialog(link) },
      { separator: true },
      { label: 'Delete link', danger: true, onSelect: () => run(async () => {
        await mutate(COMMANDS.DELETE_LINK, { id: link.id });
        toast('Link deleted');
      }) },
    ];
  }

  function exportAction(label, operation) {
    return { label, onSelect: () => run(async () => {
      await operation();
      toast('Project exported');
    }) };
  }

  async function openAllLinks(project) {
    if (openingLinks || disposed) return;
    const links = getLinksForProject({ links: state.links }, project.id);
    if (!links.length) return;
    openingLinks = true;
    try {
      toast(`Opening ${links.length} ${links.length === 1 ? 'link' : 'links'} in ${project.name}…`);
      for (const [index, link] of links.entries()) {
        if (index > 0) await new Promise((resolve) => setTimeout(resolve, 1000));
        if (disposed) return;
        await openLink(link.url, { active: false });
      }
      if (!disposed) toast(`Opened ${links.length} ${links.length === 1 ? 'link' : 'links'} in ${project.name}`);
    } finally {
      openingLinks = false;
    }
  }

  async function copyAllLinks(project) {
    const text = serializeProjectToTxt(project, state.links);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      throw new Error('Could not copy links. Try again or export as TXT.');
    }
    toast('All links copied');
  }

  function getProjectActions() {
    const project = activeProject();
    if (!project) return [];
    const empty = !state.links.some((link) => link.projectId === project.id);
    return [
      { label: 'Rename project…', onSelect: () => renameProjectDialog(project) },
      { label: 'Open all links', disabled: openingLinks || empty, onSelect: () => run(() => openAllLinks(project)) },
      { label: 'Copy all links', disabled: empty, onSelect: () => run(() => copyAllLinks(project)) },
      { separator: true },
      { label: 'Import TXT…', onSelect: () => importTxtDialog(project) },
      { separator: true }, { heading: 'Export project' },
      exportAction('Export as JSON', () => exports.exportProjectAsJson(project.id)),
      exportAction('Export as TXT', () => exports.exportProjectAsTxt(project.id)),
      { separator: true },
      { label: 'Delete project…', danger: true, onSelect: () => deleteProjectDialog(project) },
    ];
  }

  async function collectExternalLinks(project) {
    if (collectingLinks || disposed) return;
    const button = $('collect-external-links');
    const restoreFocus = document.activeElement === button;
    collectingLinks = true;
    render();
    try {
      const capture = await collectActiveTabLinks();
      if (disposed) return;
      const result = await mutate(COMMANDS.ADD_EXTERNAL_LINKS, { projectId: project.id, capture });
      if (disposed) return;
      if (!capture.links.length && !result.truncated) {
        toast('No external links found on this page.', { type: 'info' });
        return;
      }
      const skipped = [];
      if (result.duplicates) skipped.push(`${result.duplicates} ${result.duplicates === 1 ? 'duplicate' : 'duplicates'}`);
      if (result.skipped) skipped.push(`${result.skipped} unsupported ${result.skipped === 1 ? 'link' : 'links'}`);
      toast(`Added ${result.added} external ${result.added === 1 ? 'link' : 'links'} to ${project.name}.${skipped.length ? ` Skipped ${skipped.join(' and ')}.` : ''}${result.truncated ? ' Collection limit reached. Some links were left out.' : ''}`, {
        type: skipped.length || result.truncated ? 'warning' : 'success', duration: 8000,
      });
    } finally {
      collectingLinks = false;
      if (!disposed) {
        render();
        if (restoreFocus && state.activeProjectId === project.id && document.activeElement === document.body) {
          button.focus({ preventScroll: true });
        }
      }
    }
  }

  function showAboutDialog() {
    const content = document.createDocumentFragment();
    const label = element('label', 'oj-switch');
    const lightMode = element('input');
    lightMode.id = 'light-mode';
    lightMode.type = 'checkbox';
    lightMode.setAttribute('role', 'switch');
    lightMode.checked = document.documentElement.dataset.ojTheme === 'light';
    const track = element('span', 'oj-switch-track');
    track.setAttribute('aria-hidden', 'true');
    label.append(lightMode, track, 'Light mode');
    const warning = element('p', 'oj-helper oj-helper-error', 'This preference could not be saved. It will last until you close the panel.');
    warning.setAttribute('role', 'status');
    warning.hidden = true;
    lightMode.addEventListener('change', () => {
      const theme = lightMode.checked ? 'light' : 'dark';
      applyTheme(document, { storageKey: null, defaultTheme: theme });
      try {
        localStorage.setItem(DEFAULT_THEME_STORAGE_KEY, theme);
        warning.hidden = true;
      } catch {
        warning.hidden = false;
      }
    });
    const credit = element('p', 'dialog-description oj-muted', 'Created by ');
    const website = element('a', 'oj-link', 'Oliver Jessner');
    website.href = 'https://oliverjessner.at';
    website.target = '_blank';
    website.rel = 'noopener noreferrer';
    website.title = 'oliverjessner.at';
    credit.append(website);
    content.append(label, warning, credit);
    modal.open({
      title: 'About LinkYard',
      description: `LinkYard ${getVersion()} organizes source links by project. Your projects stay in this Chrome profile. No account, tracking or cloud sync.`,
      content,
      submitLabel: 'Got it',
    });
  }

  function syncThemeSwitch(event) {
    const toggle = $('light-mode');
    if (toggle) toggle.checked = event.detail.theme === 'light';
  }
  document.documentElement.addEventListener('oj:themechange', syncThemeSwitch);

  async function checkPendingCapture() {
    if (takingPending) { pendingCheckRequested = true; return; }
    takingPending = true;
    try {
      const { pending } = await command(COMMANDS.TAKE_PENDING_CAPTURE);
      if (pending) { pendingCapture = pending; createProjectDialog(); }
    } finally {
      takingPending = false;
      if (pendingCheckRequested) {
        pendingCheckRequested = false;
        run(checkPendingCapture);
      }
    }
  }

  async function initialize() {
    try {
      await refresh();
      await checkPendingCapture();
    } catch (error) {
      console.error('LinkYard:', error);
      $('loading').hidden = true;
      $('welcome').hidden = true;
      $('project-panel').hidden = true;
      $('project-panels').hidden = true;
      $('error-state').hidden = false;
      $('startup-error').textContent = error.message || 'Reload the extension and try again.';
    }
  }

  $('about-linkyard').addEventListener('click', showAboutDialog);
  $('new-project').addEventListener('click', createProjectDialog);
  $('create-first-project').addEventListener('click', createProjectDialog);
  $('add-link').addEventListener('click', addLinkDialog);
  $('add-first-link').addEventListener('click', addLinkDialog);
  $('collect-external-links').addEventListener('click', () => {
    const project = activeProject();
    if (project) run(() => collectExternalLinks(project));
  });
  $('retry').addEventListener('click', () => run(initialize));
  $('search').addEventListener('input', (event) => { state.searchQuery = event.target.value; render(); });
  $('clear-search').addEventListener('click', () => {
    state.searchQuery = '';
    $('search').value = '';
    render();
    $('search').focus();
  });
  const unsubscribe = subscribe({
    onWorkspaceChange: () => run(refresh),
    onFeedback: toast,
    onPendingCapture: () => run(checkPendingCapture),
  });
  const clock = setInterval(render, 60_000);
  window.addEventListener('pagehide', () => {
    disposed = true;
    unsubscribe();
    clearInterval(clock);
    document.documentElement.removeEventListener('oj:themechange', syncThemeSwitch);
    cleanupTheme();
    cleanupTooltips();
    renderTabs.destroy();
    renderLinks.destroy();
    dropdown.destroy();
    modal.destroy();
    toast.destroy();
  }, { once: true });
  run(initialize);
}

start();
