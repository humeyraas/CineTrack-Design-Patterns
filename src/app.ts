import { Media, MediaDetails, WatchStatus } from './core/models.js';
import { MovieFactory, SeriesFactory, MediaFactorySelector } from './core/factory.js';
import { TmdbCatalogAdapter, RawTmdbClient } from './services/tmdb-adapter.js';
import { WatchlistStore } from './core/watchlist.js';
import { AddMediaCommand, RemoveMediaCommand, ChangeWatchStatusCommand, ChangeRatingCommand, CommandManager } from './core/command.js';
import { ActivityLogObserver, StatisticsObserver } from './core/observer.js';
import { WatchlistSorter, NewestFirstStrategy, PersonalRatingStrategy, TitleAZStrategy } from './core/strategy.js';
import { UserPreferences, SortPreference } from './core/preferences.js';
import { CineTrackFacade } from './services/cinetrack-facade.js';
import { CollectionStore } from './core/composite.js';
import { createMediaCardRenderer, escapeHTML, toKey } from './ui/media-card.js';
import { renderCollectionView } from './ui/collection-view.js';
import { DetailsController } from './ui/details-controller.js';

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
let activeFilter = 'all';
let activeView: 'discover' | 'watchlist' | 'stats' | 'preferences' | 'collections' = 'discover';
let toastTimeout = 0;
const mediaCard = createMediaCardRenderer(factory, watchlist);
const renderCollections = (): void => renderCollectionView(collections, watchlist);

function notice(message: string): void {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('visible');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => el.classList.remove('visible'), 2700);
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
    // Kullanıcıya gösterilen kaynak her arama yanıtına göre belirlenir.
    $('mode-badge').textContent = response.source === 'demo'
      ? (response.fallback ? '⚠ TMDB erişilemiyor · Demo' : '● Demo mod')
      : '● TMDB canlı';
    const header = query
      ? `“${query}” araması · ${searchResults.length} yapım · Sayfa ${currentPage}`
      : `Bu haftanın öne çıkan film ve dizileri · Sayfa ${currentPage}`;
    $('catalog-message').textContent = response.fallback
      ? `TMDB bağlantısı kurulamadı. Örnek katalog gösteriliyor; bağlantı düzelince Ara'ya tekrar basabilirsin. ${header}`
      : header;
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
const detailsController = new DetailsController(detailsFacade, locate, notice);
const showDetails = (key: string): Promise<void> => detailsController.open(key);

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
