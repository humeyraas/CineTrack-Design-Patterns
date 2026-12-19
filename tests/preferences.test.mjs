import test from 'node:test';
import assert from 'node:assert/strict';
import { UserPreferences } from '../dist/src/core/preferences.js';
import { WatchlistStore } from '../dist/src/core/watchlist.js';
import { AddMediaCommand, CommandManager } from '../dist/src/core/command.js';

const values = new Map();
const storage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value)
};
const movie = {
  id: 157336, kind: 'movie', title: 'Interstellar', overview: 'Deneme',
  releaseDate: '2014-11-05', posterPath: null, backdropPath: null,
  voteAverage: 8.5, genreIds: [878]
};

test('Singleton: getInstance her çağrıda aynı örneği döndürür', () => {
  const first = UserPreferences.getInstance(storage);
  const second = UserPreferences.getInstance();
  assert.strictEqual(first, second);
  assert.equal(first.getSnapshot().theme, 'dark');
  assert.equal(first.getSnapshot().defaultStatus, 'planned');
  assert.equal(first.getSnapshot().sort, 'newest');
});

test('Singleton: tema, varsayılan izleme durumu ve sıralama kalıcı olarak saklanır', () => {
  const preferences = UserPreferences.getInstance();
  preferences.setTheme('light');
  preferences.setDefaultStatus('watching');
  preferences.setSort('rating');
  assert.deepEqual(preferences.getSnapshot(), {
    theme: 'light', defaultStatus: 'watching', sort: 'rating'
  });
  assert.deepEqual(JSON.parse(values.get('cinetrack-preferences-v1')), preferences.getSnapshot());
  const leaked = preferences.getSnapshot();
  leaked.theme = 'dark';
  assert.equal(preferences.getSnapshot().theme, 'light');
});

test('Command ve Singleton: yeni yapım seçilen varsayılan duruma eklenir ve geri alınabilir', () => {
  const store = new WatchlistStore(storage);
  const manager = new CommandManager();
  const preferences = UserPreferences.getInstance();
  assert.equal(manager.execute(new AddMediaCommand(store, movie, preferences.getSnapshot().defaultStatus)), true);
  assert.equal(store.getByKey('movie:157336').status, 'watching');
  assert.equal(manager.undo(), true);
  assert.equal(store.getByKey('movie:157336'), undefined);
  assert.equal(manager.redo(), true);
  assert.equal(store.getByKey('movie:157336').status, 'watching');
});

test('Singleton: geçersiz değerler mevcut tercihi bozamaz', () => {
  const preferences = UserPreferences.getInstance();
  preferences.setTheme('unexpected');
  preferences.setDefaultStatus('unexpected');
  preferences.setSort('unexpected');
  assert.deepEqual(preferences.getSnapshot(), {theme:'light', defaultStatus:'watching', sort:'rating'});
});


test('Singleton: yeni uygulama oturumu kaydedilen tercihleri depodan geri yükler', async () => {
  // Yeni bir JS modül örneği, tarayıcı yenilemesindeki yeniden yüklemeyi taklit eder.
  const { UserPreferences: FreshPreferences } = await import('../dist/src/core/preferences.js?fresh-session=1');
  const restored = FreshPreferences.getInstance(storage);
  assert.deepEqual(restored.getSnapshot(), { theme: 'light', defaultStatus: 'watching', sort: 'rating' });
});

test('Singleton: depodaki geçersiz alanlar güvenli varsayılan değerlere döner', async () => {
  const corruptStorage = {
    getItem: () => '{"theme":"neon","sort":"other","defaultStatus":"unknown"}',
    setItem: () => {}
  };
  const { UserPreferences: FreshPreferences } = await import('../dist/src/core/preferences.js?fresh-invalid=1');
  assert.deepEqual(FreshPreferences.getInstance(corruptStorage).getSnapshot(), {
    theme: 'dark', defaultStatus: 'planned', sort: 'newest'
  });
});
