import test from 'node:test';
import assert from 'node:assert/strict';
import { WatchlistStore } from '../dist/src/core/watchlist.js';
import { StatisticsObserver } from '../dist/src/core/observer.js';
import { AddMediaCommand, RemoveMediaCommand, ChangeWatchStatusCommand, ChangeRatingCommand, CommandManager } from '../dist/src/core/command.js';

const movie = (id = 157336) => ({
  id, kind: 'movie', title: 'Interstellar', overview: 'Deneme', releaseDate: '2014-11-05',
  posterPath: null, backdropPath: null, voteAverage: 8.5, genreIds: [878]
});
const createStore = () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  return new WatchlistStore(storage);
};

test('Command: listeye ekleme undo ve redo ile geri gelir', () => {
  const store = createStore();
  const manager = new CommandManager();
  const stats = new StatisticsObserver();
  store.attach(stats);
  assert.equal(manager.execute(new AddMediaCommand(store, movie())), true);
  assert.equal(manager.canUndo(), true);
  assert.equal(stats.getStats().total, 1);
  assert.equal(manager.undo(), true);
  assert.equal(store.getItems().length, 0);
  assert.equal(stats.getStats().total, 0);
  assert.equal(manager.canRedo(), true);
  assert.equal(manager.redo(), true);
  assert.equal(store.getItems().length, 1);
});

test('Command: silinen kaydın durumu ve kişisel puanı korunur', () => {
  const store = createStore();
  store.add(movie());
  store.setStatus('movie:157336', 'watching');
  store.setRating('movie:157336', 9);
  const original = store.getByKey('movie:157336');
  const manager = new CommandManager();
  assert.equal(manager.execute(new RemoveMediaCommand(store, 'movie:157336')), true);
  assert.equal(manager.undo(), true);
  assert.deepEqual(store.getByKey('movie:157336'), original);
  assert.equal(manager.redo(), true);
  assert.equal(store.getByKey('movie:157336'), undefined);
});

test('Command: izleme durumu değişimi geri alınabilir', () => {
  const store = createStore();
  store.add(movie());
  const manager = new CommandManager();
  assert.equal(manager.execute(new ChangeWatchStatusCommand(store, 'movie:157336', 'completed')), true);
  assert.equal(store.getByKey('movie:157336').status, 'completed');
  assert.equal(manager.undo(), true);
  assert.equal(store.getByKey('movie:157336').status, 'planned');
  assert.equal(manager.redo(), true);
  assert.equal(store.getByKey('movie:157336').status, 'completed');
});

test('Command: puanlama ve eski puana dönüş', () => {
  const store = createStore();
  store.add(movie());
  const manager = new CommandManager();
  assert.equal(manager.execute(new ChangeRatingCommand(store, 'movie:157336', 8)), true);
  assert.equal(manager.execute(new ChangeRatingCommand(store, 'movie:157336', 10)), true);
  assert.equal(manager.undo(), true);
  assert.equal(store.getByKey('movie:157336').personalRating, 8);
  assert.equal(manager.undo(), true);
  assert.equal(store.getByKey('movie:157336').personalRating, null);
  assert.equal(manager.redo(), true);
  assert.equal(store.getByKey('movie:157336').personalRating, 8);
});

test('Command: başarısız/no-op komutlar geçmişe eklenmez', () => {
  const store = createStore();
  const manager = new CommandManager();
  assert.equal(manager.execute(new RemoveMediaCommand(store, 'movie:999')), false);
  assert.equal(manager.canUndo(), false);
  assert.equal(manager.execute(new AddMediaCommand(store, movie())), true);
  assert.equal(manager.execute(new AddMediaCommand(store, movie())), false);
  assert.equal(manager.undo(), true);
  assert.equal(manager.canUndo(), false);
});

test('Command: geri al ardından yeni işlem yapılınca redo temizlenir', () => {
  const store = createStore();
  const manager = new CommandManager();
  manager.execute(new AddMediaCommand(store, movie()));
  manager.execute(new ChangeWatchStatusCommand(store, 'movie:157336', 'watching'));
  assert.equal(manager.undo(), true);
  assert.equal(manager.canRedo(), true);
  assert.equal(manager.execute(new ChangeRatingCommand(store, 'movie:157336', 7)), true);
  assert.equal(manager.canRedo(), false);
});
