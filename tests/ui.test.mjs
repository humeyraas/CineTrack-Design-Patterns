import test from 'node:test';
import assert from 'node:assert/strict';
import { MovieFactory, SeriesFactory, MediaFactorySelector } from '../dist/src/core/factory.js';
import { WatchlistStore } from '../dist/src/core/watchlist.js';
import { MediaCollection, MediaItemLeaf } from '../dist/src/core/composite.js';
import { escapeHTML, imgUrl, createMediaCardRenderer, collectionNodeHTML } from '../dist/src/ui/media-card.js';

const memory = () => {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
};
const movie = {
  id: 31, kind: 'movie', title: '<script>alert(1)</script>', overview: 'A&B', releaseDate: '2021-01-01',
  posterPath: '/poster.jpg', backdropPath: null, voteAverage: 8.1, genreIds: []
};

test('Arayüz yardımcıları HTML metinlerini kaçırır ve beklenmedik görsel yolunu reddeder', () => {
  assert.equal(escapeHTML('<>&"'), '&lt;&gt;&amp;&quot;');
  assert.equal(imgUrl('javascript:alert(1)'), null);
  assert.equal(imgUrl('/poster.jpg'), 'https://image.tmdb.org/t/p/w500/poster.jpg');
});

test('Film kartı Factory Method ile üretilir; dışarıdan gelen metin HTML olarak çalıştırılamaz', () => {
  const factory = new MediaFactorySelector(new MovieFactory(), new SeriesFactory());
  const renderer = createMediaCardRenderer(factory, new WatchlistStore(memory()));
  const html = renderer(movie, false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('A&amp;B'));
  assert.ok(html.includes('Listeme ekle'));
});

test('Composite arayüzü alt koleksiyonları güvenli biçimde HTML olarak çizer', () => {
  const root = new MediaCollection('root', '<Bilim Kurgu>');
  const nested = new MediaCollection('nested', 'Uzay');
  nested.add(new MediaItemLeaf('leaf', movie));
  root.add(nested);
  const html = collectionNodeHTML(root);
  assert.ok(html.includes('&lt;Bilim Kurgu&gt;'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('1 yapım'));
});
