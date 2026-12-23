import { Media, MediaDetails, WatchStatus } from './core/models.js';
import { MovieFactory, SeriesFactory, MediaFactorySelector } from './core/factory.js';
import { TmdbCatalogAdapter, RawTmdbClient } from './services/tmdb-adapter.js';
import { WatchlistStore } from './core/watchlist.js';
import { AddMediaCommand, RemoveMediaCommand, ChangeWatchStatusCommand, ChangeRatingCommand, CommandManager } from './core/command.js';
import { ActivityLogObserver, StatisticsObserver } from './core/observer.js';
import { WatchlistSorter, NewestFirstStrategy, PersonalRatingStrategy, TitleAZStrategy } from './core/strategy.js';
import { UserPreferences, SortPreference } from './core/preferences.js';
import { CineTrackFacade } from './services/cinetrack-facade.js';
import { CollectionStore, ICollectionNode, MediaCollection, MediaItemLeaf } from './core/composite.js';

/** CineTrack UI - GoF kalıpları hazır araçlar yerine kendi sınıflarımızla uygulanır. */
const $ = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`HTML öğesi bulunamadı: ${id}`);
  return element as T;
};
const catalog = new TmdbCatalogAdapter(new RawTmdbClient()); // Adapter: Target + Adapter + Adaptee
const factory = new MediaFactorySelector(new MovieFactory(), new SeriesFactory()); // Factory Method
const preferences = UserPreferences.getInstance(localStorage); // Singleton: tek kullanıcı tercihi yöneticisi
const savedPreferences = preferences.getSnapshot();
document.documentElement.dataset.theme = savedPreferences.theme;
const watchlist = new WatchlistStore(localStorage); // Observer: ConcreteSubject
const commandManager = new CommandManager(); // Command: Invoker
const detailsFacade = new CineTrackFacade(catalog, factory, watchlist, commandManager); // Facade: tek detay akışı
const collections = new CollectionStore(localStorage); // Composite: iç içe yapım koleksiyonları
const sortStrategy = (sort: SortPreference) => sort === 'rating' ? new PersonalRatingStrategy()
  : sort === 'title' ? new TitleAZStrategy() : new NewestFirstStrategy();
const sorter = new WatchlistSorter(sortStrategy(savedPreferences.sort)); // Strategy: Context
const stats = new StatisticsObserver(renderStats);
const activity = new ActivityLogObserver(renderActivity);
watchlist.attach(stats);
watchlist.attach(activity);
let searchResults: MediaDetails[] = [];
let currentPage = 1;
let totalPages = 1;
let searchRequestId = 0;
let detailRequestId = 0;
let activeFilter = 'all';
let activeView: 'discover' | 'watchlist' | 'stats' | 'preferences' | 'collections' = 'discover';
let toastTimeout = 0;
const escapeHTML = (value: string): string => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char);
const labelStatus = (v: WatchStatus): string => ({ planned: 'İzleyeceğim', watching: 'İzliyorum', completed: 'Tamamladım' })[v];
const toKey = (m: MediaDetails): string => `${m.kind}:${m.id}`;
const imgUrl = (path: string | null): string | null => path && /^\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(path) ? `https://image.tmdb.org/t/p/w500${path}` : null;
const year = (date: string): string => /^\d{4}/.test(date) ? date.slice(0, 4) : 'Yıl bilinmiyor';

function notice(message: string): void {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('visible');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => el.classList.remove('visible'), 2700);
}

function mediaCard(details: MediaDetails, listMode: boolean): string {
  const media: Media = factory.create(details); // Factory Method oluşturma süreci aktif kullanılır
  const item = watchlist.getByKey(media.key);
  const poster = imgUrl(details.posterPath);
  const color = media.kind === 'movie' ? 'movie' : 'series';
  const image = poster
    ? `<img class="poster-image" src="${poster}" alt="${escapeHTML(media.title)} afişi" loading="lazy" referrerpolicy="no-referrer" />`
    : `<div class="poster-fallback ${color}"><span>${media.kind === 'movie' ? '◈' : '▣'}</span><strong>${escapeHTML(media.title)}</strong></div>`;
  const actions = listMode
    ? `<div class="card-actions"><select aria-label="${escapeHTML(media.title)} izleme durumu" data-action="status" data-key="${media.key}"><option value="planned" ${item?.status === 'planned' ? 'selected' : ''}>İzleyeceğim</option><option value="watching" ${item?.status === 'watching' ? 'selected' : ''}>İzliyorum</option><option value="completed" ${item?.status === 'completed' ? 'selected' : ''}>Tamamladım</option></select>
      <select aria-label="${escapeHTML(media.title)} kişisel puanı" data-action="rating" data-key="${media.key}"><option value="">Puan ver</option>${Array.from({ length: 10 }, (_, index) => `<option value="${index + 1}" ${item?.personalRating === index + 1 ? 'selected' : ''}>${index + 1}/10</option>`).join('')}</select>
      <button class="remove-btn" data-action="remove" data-key="${media.key}" title="Listeden çıkar" aria-label="Listeden çıkar">✕</button></div>`
    : `<button class="add-btn ${item ? 'already' : ''}" data-action="add" data-key="${media.key}" ${item ? 'disabled' : ''}>${item ? '✓ Listemde' : '+ Listeme ekle'}</button>`;
  return `<article class="media-card" data-key="${media.key}">
    <button class="poster-click" data-action="details" data-key="${media.key}" aria-label="${escapeHTML(media.title)} detayları"><div class="poster">${image}<span class="kind-pill">${media.getTypeLabel()}</span></div></button>
    <div class="card-body"><div class="card-meta"><span>${escapeHTML(year(details.releaseDate))}</span><span class="rating">★ ${Number.isFinite(details.voteAverage) ? details.voteAverage.toFixed(1) : '–'}</span></div>
    <button class="title-click" data-action="details" data-key="${media.key}">${escapeHTML(media.title)}</button><p>${escapeHTML(details.overview || 'Açıklama yok.')}</p>${actions}</div></article>`;
}

function renderDiscover(): void {
  const filtered = searchResults.filter(m => activeFilter === 'all' || m.kind === activeFilter);
  $('catalog-grid').innerHTML = filtered.length ? filtered.map(m => mediaCard(m, false)).join('') : '<div class="empty-state"><span>⌕</span><h3>Sonuç bulunamadı</h3><p>Başka bir film veya dizi aramayı dene.</p></div>';
  $('pager').classList.toggle('hidden', totalPages <= 1);
  $<HTMLButtonElement>('page-prev').disabled = currentPage <= 1;
  $<HTMLButtonElement>('page-next').disabled = currentPage >= totalPages;
  $('page-indicator').textContent = `${currentPage} / ${totalPages}`;
}
function renderWatchlist(): void {
  const items = sorter.sort(watchlist.getItems()); // Strategy, davranışın çalışma anında değiştirilmesi
  $('watchlist-grid').innerHTML = items.length ? items.map(item => mediaCard(item.media, true)).join('') : '<div class="empty-state"><span>☆</span><h3>Listen henüz boş</h3><p>Keşfet bölümünden ilk filmini veya dizini ekle.</p><button class="secondary-btn" id="empty-discover">Keşfete git</button></div>';
  $('nav-count').textContent = String(items.length);
  updateCommandButtons();
}
function updateCommandButtons(): void {
  $<HTMLButtonElement>('undo-button').disabled = !commandManager.canUndo();
  $<HTMLButtonElement>('redo-button').disabled = !commandManager.canRedo();
}
function runCommand(command: Parameters<CommandManager["execute"]>[0], success: string): void {
  if (commandManager.execute(command)) notice(success);
  updateCommandButtons();
}
function renderStats(values: { total: number; planned: number; watching: number; completed: number }): void {
  for (const key of ['total', 'planned', 'watching', 'completed'] as const) $(`count-${key}`).textContent = String(values[key]);
  const bars = ([['planned', 'İzleyeceğim'], ['watching', 'İzliyorum'], ['completed', 'Tamamladım']] as const)
    .map(([key, name]) => `<div class="bar-label"><span>${name}</span><strong>${values[key]}</strong></div><div class="bar-track"><div class="bar-fill ${key}" style="width: ${values.total ? 100 * values[key] / values.total : 0}%"></div></div>`).join('');
  $('status-bars').innerHTML = bars;
  renderWatchlist();
  renderDiscover();
  if (activeView === 'collections') renderCollections();
}
function renderActivity(entries: readonly { message: string; createdAt: string }[]): void {
  $('activity-feed').innerHTML = entries.length ? entries.map(entry => `<div class="activity-row"><span class="activity-dot"></span><div><p>${escapeHTML(entry.message)}</p><small>${escapeHTML(entry.createdAt)}</small></div></div>`).join('') : '<p class="empty-small">Henüz işlem yok. İzleme listene bir yapım ekle.</p>';
}
function renderPreferences(): void {
  const options = preferences.getSnapshot(); // Singleton: bütün tercihler tek yöneticiden gelir
  $<HTMLSelectElement>('theme-select').value = options.theme;
  $<HTMLSelectElement>('default-status-select').value = options.defaultStatus;
  $<HTMLSelectElement>('preferred-sort-select').value = options.sort;
}

/** Composite: MediaItemLeaf ve MediaCollection aynı arayüzle özyinelemeli çizilir. */
function collectionNodeHTML(node: ICollectionNode): string {
  if (node instanceof MediaItemLeaf) {
    const key = toKey(node.media);
    return `<div class="collection-leaf"><button class="collection-film" data-action="details" data-key="${key}" title="Yapım detayını aç">${escapeHTML(node.name)}</button><span>${node.media.kind === 'movie' ? 'Film' : 'Dizi'}</span><button class="collection-delete" data-collection-delete="${node.id}" aria-label="Koleksiyondan çıkar">✕</button></div>`;
  }
  if (node instanceof MediaCollection) {
    return `<div class="collection-group"><div class="collection-group-head"><div>📁 <strong>${escapeHTML(node.name)}</strong><small>${node.getItemCount()} yapım (alt koleksiyonlar dâhil)</small></div><button class="collection-delete" data-collection-delete="${node.id}" aria-label="Koleksiyonu sil">Sil</button></div><div class="collection-children">${node.getChildren().length ? node.getChildren().map(collectionNodeHTML).join('') : '<p class="empty-small">Bu koleksiyon henüz boş.</p>'}</div></div>`;
  }
  return '';
}
function renderCollections(): void {
  const roots = collections.getRoots();
  $('collection-tree').innerHTML = roots.length
    ? roots.map(collectionNodeHTML).join('')
    : '<p class="empty-small">Henüz bir koleksiyonun yok. Örneğin “Bilim Kurgu” oluşturabilirsin.</p>';
  const options = collections.getAllCollections();
  $<HTMLSelectElement>('collection-parent').innerHTML = '<option value="">Ana koleksiyon</option>' + options.map(c => `<option value="${c.id}">${'— '.repeat(c.depth)}${escapeHTML(c.name)}</option>`).join('');
  $<HTMLSelectElement>('collection-target').innerHTML = options.length
    ? options.map(c => `<option value="${c.id}">${'— '.repeat(c.depth)}${escapeHTML(c.name)}</option>`).join('')
    : '<option value="">Önce koleksiyon oluştur</option>';
  const items = watchlist.getItems();
  $<HTMLSelectElement>('collection-media').innerHTML = items.length
    ? items.map(item => `<option value="${toKey(item.media)}">${escapeHTML(item.media.title)} (${item.media.kind === 'movie' ? 'Film' : 'Dizi'})</option>`).join('')
    : '<option value="">Önce Listem bölümüne yapım ekle</option>';
  $<HTMLButtonElement>('collection-add-media').disabled = !options.length || !items.length;
  $('collection-count').textContent = String(roots.reduce((total, c) => total + c.getItemCount(), 0));
}

function setView(view: typeof activeView): void {
  activeView = view;
  for (const name of ['discover', 'watchlist', 'stats', 'preferences', 'collections'] as const) {
    $(`${name}-section`).classList.toggle('hidden', name !== view);
  }
  document.querySelectorAll<HTMLButtonElement>('.nav-link').forEach(btn => btn.classList.toggle('active', btn.dataset.view === view));
  $('hero').classList.toggle('hidden', view !== 'discover');
  if (view === 'watchlist') renderWatchlist();
  if (view === 'collections') renderCollections();
  if (view === 'stats') { stats.recalculate(watchlist.getItems()); renderActivity(activity.getEntries()); }
  if (view === 'preferences') renderPreferences();
}
async function runSearch(page = 1): Promise<void> {
  const requestId = ++searchRequestId;
  const query = ($<HTMLInputElement>('search-input').value || '').trim();
  $('catalog-message').textContent = 'Yapımlar yükleniyor…';
  try {
    const response = await catalog.searchPage(query, page); // Adapter: dış API -> ortak model
    if (requestId !== searchRequestId) return;
    searchResults = response.items;
    currentPage = response.page;
    totalPages = response.totalPages;
    $('catalog-message').textContent = query
      ? `“${query}” araması · ${searchResults.length} yapım · Sayfa ${currentPage}`
      : `Bu haftanın öne çıkan film ve dizileri · Sayfa ${currentPage}`;
    renderDiscover();
    if (page > 1) $('discover-section').scrollIntoView({ behavior: 'smooth' });
  } catch (error) {
    if (requestId !== searchRequestId) return;
    searchResults = [];
    currentPage = 1;
    totalPages = 1;
    $('catalog-message').textContent = error instanceof Error ? error.message : 'Veriler alınamadı.';
    renderDiscover();
    console.error(error);
  }
}
function locate(key: string): MediaDetails | undefined {
  return searchResults.find(item => toKey(item) === key) ?? watchlist.getByKey(key)?.media ?? collections.findMedia(key);
}
async function showDetails(key: string): Promise<void> {
  const details = locate(key);
  if (!details) return notice('Yapım bulunamadı.');
  const requestId = ++detailRequestId;
  // Facade: model, liste üyeliği ve oyuncu isteği tek yerden hazırlanır.
  const { media, watchlistItem, castPromise } = detailsFacade.prepareDetails(details);
  const poster = imgUrl(details.posterPath);
  const savedControls = watchlistItem
    ? `<div class="detail-watchlist"><strong>Listemde</strong>
      <label>İzleme durumu <select data-action="detail-status" data-key="${media.key}">
        <option value="planned" ${watchlistItem.status === 'planned' ? 'selected' : ''}>İzleyeceğim</option>
        <option value="watching" ${watchlistItem.status === 'watching' ? 'selected' : ''}>İzliyorum</option>
        <option value="completed" ${watchlistItem.status === 'completed' ? 'selected' : ''}>Tamamladım</option>
      </select></label>
      <label>Puanım <select data-action="detail-rating" data-key="${media.key}">
        <option value="">Puan yok</option>
        ${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}" ${watchlistItem.personalRating === i + 1 ? 'selected' : ''}>${i + 1}/10</option>`).join('')}
      </select></label></div>`
    : `<button class="primary-btn" data-action="detail-add" data-key="${media.key}">+ Listeme ekle</button>`;
  $('details-content').innerHTML = `<div class="detail-layout"><div class="detail-poster">${poster ? `<img src="${poster}" alt="${escapeHTML(media.title)} afişi" />` : `<div class="poster-fallback ${media.kind === 'movie' ? 'movie' : 'series'}"><span>◈</span><strong>${escapeHTML(media.title)}</strong></div>`}</div><div class="detail-text"><span class="eyebrow">${media.getTypeLabel().toUpperCase()} · ${media.getDateLabel().toUpperCase()} ${escapeHTML(year(details.releaseDate))}</span><h2>${escapeHTML(media.title)}</h2><span class="detail-rating">★ ${Number.isFinite(details.voteAverage) ? details.voteAverage.toFixed(1) : '–'} / 10</span><p>${escapeHTML(details.overview)}</p>${savedControls}<h3>Oyuncular</h3><div id="cast-list" class="cast-list">Oyuncular yükleniyor…</div></div></div>`;
  const dialog = $<HTMLDialogElement>('details-modal');
  if (!dialog.open) dialog.showModal();
  try {
    const cast = await castPromise;
    if (requestId !== detailRequestId || !dialog.open) return;
    $('cast-list').innerHTML = cast.length
      ? `<div class="cast-grid">${cast.map(actor => {
          const photo = actor.profilePath && /^\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(actor.profilePath)
            ? `https://image.tmdb.org/t/p/w185${actor.profilePath}` : null;
          return `<div class="cast-member">${photo ? `<img src="${photo}" alt="${escapeHTML(actor.name)}" loading="lazy" />` : '<div class="cast-placeholder">★</div>'}<strong>${escapeHTML(actor.name)}</strong><small>${escapeHTML(actor.character)}</small></div>`;
        }).join('')}</div>`
      : 'Oyuncu bilgisi bulunamadı.';
  } catch {
    if (requestId === detailRequestId && dialog.open) $('cast-list').textContent = 'Oyuncu bilgisi alınamadı.';
  }
}

// Butonlar dinamik oluşturulduğundan olay delegasyonu kullanılıyor.
document.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  const nav = target.closest<HTMLButtonElement>('[data-view]');
  if (nav?.dataset.view && ['discover', 'watchlist', 'stats', 'preferences', 'collections'].includes(nav.dataset.view)) {
    setView(nav.dataset.view as typeof activeView); return;
  }
  const action = target.closest<HTMLElement>('[data-action]');
  const key = action?.dataset.key;
  if (action && key) {
    if (action.dataset.action === 'details') void showDetails(key);
    if (action.dataset.action === 'detail-add') {
      const item = locate(key);
      if (item && detailsFacade.addToWatchlist(item, preferences.getSnapshot().defaultStatus)) {
        notice(`${item.title} listene eklendi.`);
        void showDetails(key);
      }
      updateCommandButtons();
    }
    if (action.dataset.action === 'remove') {
      runCommand(new RemoveMediaCommand(watchlist, key), 'Listeden kaldırıldı.');
    }
    if (action.dataset.action === 'add') {
      const item = locate(key);
      if (item) runCommand(new AddMediaCommand(watchlist, item, preferences.getSnapshot().defaultStatus), `${item.title} listene eklendi.`);
    }
  }
  const collectionDelete = target.closest<HTMLElement>('[data-collection-delete]');
  if (collectionDelete?.dataset.collectionDelete) {
    const id = collectionDelete.dataset.collectionDelete;
    const group = collections.findCollection(id);
    if ((!group || window.confirm(`“${group.name}” koleksiyonunu ve içindekileri silmek istiyor musun?`)) && collections.removeNode(id)) {
      notice('Koleksiyondan çıkarıldı.'); renderCollections();
    }
  }
  if (target.closest('#empty-discover')) setView('discover');
});
document.addEventListener('change', event => {
  const target = event.target as HTMLSelectElement;
  const action = target.dataset.action;
  const key = target.dataset.key;
  if (!key) return;
  if (action === 'detail-status') {
    if (detailsFacade.updateStatus(key, target.value as WatchStatus)) { notice('İzleme durumu güncellendi.'); void showDetails(key); }
    updateCommandButtons();
  }
  if (action === 'detail-rating') {
    if (detailsFacade.updateRating(key, target.value ? Number(target.value) : null)) { notice('Puanın kaydedildi.'); void showDetails(key); }
    updateCommandButtons();
  }
  if (action === 'status') {
    runCommand(new ChangeWatchStatusCommand(watchlist, key, target.value as WatchStatus), 'İzleme durumu güncellendi.');
  }
  if (action === 'rating') {
    const score = target.value ? Number(target.value) : null;
    runCommand(new ChangeRatingCommand(watchlist, key, score), 'Puanın kaydedildi.');
  }
});
$('undo-button').addEventListener('click', () => {
  if (commandManager.undo()) notice('Son işlem geri alındı.');
  updateCommandButtons();
});
$('redo-button').addEventListener('click', () => {
  if (commandManager.redo()) notice('İşlem yeniden uygulandı.');
  updateCommandButtons();
});
$('collection-create').addEventListener('click', () => {
  const input = $<HTMLInputElement>('collection-name');
  const parentId = $<HTMLSelectElement>('collection-parent').value || null;
  if (collections.createCollection(input.value, parentId)) {
    input.value = '';
    renderCollections();
    notice('Koleksiyon oluşturuldu.');
  } else notice('Koleksiyon adı boş/tekrarlı olabilir veya geçerli bir üst koleksiyon seçmelisin.');
});
$('collection-add-media').addEventListener('click', () => {
  const target = $<HTMLSelectElement>('collection-target').value;
  const mediaKey = $<HTMLSelectElement>('collection-media').value;
  const media = watchlist.getByKey(mediaKey)?.media;
  if (target && media && collections.addMedia(target, media)) {
    renderCollections(); notice('Yapım koleksiyona eklendi.');
  } else notice('Bu yapım seçilen koleksiyonda olabilir.');
});
$('search-button').addEventListener('click', () => void runSearch(1));
$<HTMLInputElement>('search-input').addEventListener('keydown', event => { if (event.key === 'Enter') void runSearch(1); });
$('page-prev').addEventListener('click', () => { if (currentPage > 1) void runSearch(currentPage - 1); });
$('page-next').addEventListener('click', () => { if (currentPage < totalPages) void runSearch(currentPage + 1); });
$<HTMLSelectElement>('media-filter').addEventListener('change', event => {
  activeFilter = (event.currentTarget as HTMLSelectElement).value;
  renderDiscover();
});
$<HTMLSelectElement>('sort-select').addEventListener('change', event => {
  const value = (event.currentTarget as HTMLSelectElement).value;
  preferences.setSort(value as SortPreference);
  sorter.setStrategy(sortStrategy(preferences.getSnapshot().sort));
  renderWatchlist();
});
// Singleton: tercihleri tek nesneden okuyup yazarız; sayfa yenilemede korunurlar.
$<HTMLSelectElement>('theme-select').addEventListener('change', event => {
  const theme = (event.currentTarget as HTMLSelectElement).value;
  if (theme !== 'dark' && theme !== 'light') return;
  preferences.setTheme(theme);
  document.documentElement.dataset.theme = preferences.getSnapshot().theme;
  notice('Tema tercihin kaydedildi.');
});
$<HTMLSelectElement>('default-status-select').addEventListener('change', event => {
  const status = (event.currentTarget as HTMLSelectElement).value;
  if (status !== 'planned' && status !== 'watching' && status !== 'completed') return;
  preferences.setDefaultStatus(status);
  notice('Varsayılan izleme listesi kaydedildi.');
});
$<HTMLSelectElement>('preferred-sort-select').addEventListener('change', event => {
  const sort = (event.currentTarget as HTMLSelectElement).value;
  if (sort !== 'newest' && sort !== 'rating' && sort !== 'title') return;
  preferences.setSort(sort);
  sorter.setStrategy(sortStrategy(preferences.getSnapshot().sort));
  $<HTMLSelectElement>('sort-select').value = sort;
  renderWatchlist();
  notice('Sıralama tercihin kaydedildi.');
});
$('hero-button').addEventListener('click', () => { setView('discover'); $<HTMLInputElement>('search-input').focus(); });
$('close-modal').addEventListener('click', () => $<HTMLDialogElement>('details-modal').close());
$<HTMLDialogElement>('details-modal').addEventListener('click', event => {
  if (event.target === $('details-modal')) $<HTMLDialogElement>('details-modal').close();
});

async function bootstrap(): Promise<void> {
  try {
    const mode = await catalog.getMode();
    $('mode-badge').textContent = mode === 'demo' ? '● Demo mod' : '● TMDB canlı';
    // Boş arama canlı modda haftalık öne çıkan yapımları getirir.
  } catch { $('mode-badge').textContent = '● Bağlantı kontrol ediliyor'; }
  $<HTMLSelectElement>('sort-select').value = preferences.getSnapshot().sort;
  renderPreferences();
  setView('discover');
  await runSearch();
}
// UI yardımcıları tanımlandıktan sonra ilk istatistikleri çiz.
// Başlangıçta kayıtlı izleme listesi varsa erken çağrı TDZ hatasına yol açıyordu.
stats.recalculate(watchlist.getItems());
void bootstrap();
