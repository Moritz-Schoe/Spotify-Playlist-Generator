import sys
import time
from pathlib import Path

import pytest
from spotipy.exceptions import SpotifyException

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import PlaylistManager as pm
from BasicDataAnalysis import FavoriteSongsAnalyzer
from demo import demo_library
from genres import family_of, primary_family
from webapp import create_app, parse_redirect_url


def saved(track_id, artist='a1', **extra):
    track = {'id': track_id, 'uri': f'spotify:track:{track_id}', 'name': track_id, 'duration_ms': 1000,
             'artists': [{'id': artist, 'name': artist.upper()}],
             'album': {'name': 'Album', 'release_date': '1999-05-01'}}
    return {'added_at': '2024-01-02T00:00:00Z', 'track': {**track, **extra}}


class FakeSpotify:
    def __init__(self, items, genres=True):
        self.items, self.genres = items, genres
        self.artist_calls, self.added, self.fail_after = [], [], None

    def current_user_saved_tracks(self, limit, offset):
        end = offset + limit
        return {'items': self.items[offset:end], 'total': len(self.items),
                'next': 'more' if end < len(self.items) else None}

    def artists(self, ids):
        self.artist_calls.append(ids)
        return {'artists': [{'id': i, **({'genres': ['soul']} if self.genres else {})} for i in ids]}

    def current_user_playlist_create(self, name, public, description):
        assert public is False
        return {'id': 'p1', 'external_urls': {'spotify': 'https://open.spotify.com/playlist/p1'}}

    def playlist_add_items(self, playlist_id, uris):
        if self.fail_after is not None and len(self.added) >= self.fail_after:
            raise SpotifyException(500, -1, 'boom')
        self.added.append(uris)


@pytest.fixture
def make(tmp_path):
    def build(items, **options):
        fake = FakeSpotify(items, **options)
        manager = pm.PlaylistManager('id', 'secret', 'http://127.0.0.1:8888/callback',
                                     library_file=tmp_path / 'library.json', client=fake)
        manager.is_logged_in = lambda: True
        return manager, fake
    return build


def test_sync_pages_and_skips_unusable_tracks(make):
    items = [saved(f't{i}') for i in range(60)] + [saved(None), {'track': None}, saved('t0')]
    manager, _ = make(items)
    library = manager.sync_library()
    assert len(library['tracks']) == 60
    assert library['genres_available'] is True
    assert manager.load_library() == library


def test_second_sync_only_fetches_new_artists(make):
    manager, fake = make([saved('t1')])
    manager.sync_library()
    fake.items.append(saved('t2', artist='a2'))
    manager.sync_library()
    assert fake.artist_calls == [['a1'], ['a2']]


def test_images(make):
    sizes = {'images': [{'url': 'big', 'width': 640}, {'url': 'mid', 'width': 300}, {'url': 'small', 'width': 64}]}
    assert pm.image_url(sizes) == 'mid'
    assert pm.image_url({'images': []}) is None
    # Libraries synced before photos were stored get them on the next sync.
    manager, fake = make([saved('t1')])
    library = manager.sync_library()
    del library['artist_images']
    manager._save_library(library)
    manager.sync_library()
    assert fake.artist_calls == [['a1'], ['a1']]


def test_failed_photos_do_not_fail_the_sync(make):
    manager, fake = make([saved('t1')])
    library = manager.sync_library()
    del library['artist_images']
    manager._save_library(library)

    def broken(ids):
        raise SpotifyException(500, -1, 'boom')
    fake.artists = broken
    assert len(manager.sync_library()['tracks']) == 1


def test_missing_genre_field_is_reported_not_cached(make):
    manager, _ = make([saved('t1')], genres=False)
    library = manager.sync_library()
    assert library['genres_available'] is False
    assert library['artists'] == {}


def test_rate_limit_waits_then_retries(make, monkeypatch):
    waits = []
    monkeypatch.setattr(pm.time, 'sleep', waits.append)
    answers = [SpotifyException(429, -1, 'slow', headers={'Retry-After': '3'}), 'ok']

    def call():
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer
    assert pm.PlaylistManager._call(call) == 'ok'
    assert waits == [3]


@pytest.mark.parametrize('reason, header', [('QUOTA_EXCEEDED', '1'), (None, '80000')])
def test_rate_limit_gives_up(monkeypatch, reason, header):
    monkeypatch.setattr(pm.time, 'sleep', lambda s: pytest.fail('should not wait'))

    def call():
        raise SpotifyException(429, -1, 'no', reason=reason, headers={'Retry-After': header})
    with pytest.raises(pm.PlaylistError):
        pm.PlaylistManager._call(call)


def test_playlist_is_filled_in_batches(make):
    manager, fake = make([])
    assert manager.create_playlist('x', [f'u{i}' for i in range(250)] + ['u0']).endswith('/p1')
    assert [len(batch) for batch in fake.added] == [100, 100, 50]


def test_partial_playlist_is_reported(make):
    manager, fake = make([])
    fake.fail_after = 1
    with pytest.raises(pm.PlaylistError, match='only 100 of 150'):
        manager.create_playlist('x', [f'u{i}' for i in range(150)])


def test_filters_combine():
    analyzer = FavoriteSongsAnalyzer(demo_library())
    result = analyzer.analyze({'genre': ['jazz', 'folk']}, limit=500)
    assert result['tracks'] and all({'jazz', 'folk'} & set(t['genre']) for t in result['tracks'])
    # The genre chart still offers the other genres, but follows the artist filter.
    assert 'hip hop' in [g for g, *_ in result['genres']]
    narrowed = analyzer.analyze({'genre': ['french pop'], 'artist': ['Solenne']})
    assert sum(n for _, n, _ in narrowed['genres']) < sum(n for _, n, _ in result['genres'])


def test_time_range():
    analyzer = FavoriteSongsAnalyzer(demo_library())
    result = analyzer.analyze({}, start='2020-Q2', end='2021-Q1', limit=500)
    assert {t['quarter'] for t in result['tracks']} <= {'2020-Q2', '2020-Q3', '2020-Q4', '2021-Q1'}
    # The timeline ignores its own range and accounts for every song.
    assert sum(map(sum, result['river']['series'].values())) == 240
    assert sum(sum(split) for _, split in result['release']) == result['stats']['songs']
    assert sum(n for _, n in result['families']) == result['stats']['songs'] == len(result['uris'])


@pytest.mark.parametrize('genre, family', [
    ('cloud rap', 'hip-hop'), ('uk grime', 'hip-hop'), ('rap metal', 'rock'), ('jazz rap', 'hip-hop'),
    ('afro house', 'electronic'), ('private school piano', 'global'), ('classical piano', 'more'),
    ('german indie pop', 'pop'), ('trap soul', 'soul'), ('funky house', 'electronic'), ('never heard of it', 'more')])
def test_genre_families(genre, family):
    assert family_of(genre) == family


def test_primary_family():
    assert primary_family([['rap', 'german hip hop', 'cloud rap']]) == 'german-hip-hop'
    assert primary_family([['pop', 'house', 'techno'], ['rap']]) == 'electronic'
    assert primary_family([[], ['jazz']]) == 'more'  # falls back to the next artist
    assert primary_family([[], []]) == 'unknown'


def test_empty_library():
    result = FavoriteSongsAnalyzer(pm.empty_library()).analyze({})
    assert result['stats']['songs'] == 0


def test_api_sync_and_playlist(make):
    manager, fake = make([saved('t1'), saved('t2')])
    client = create_app(manager).test_client()
    assert client.post('/api/sync', json={}).status_code == 202
    for _ in range(100):
        status = client.get('/api/status').json
        if not status['sync']['running']:
            break
        time.sleep(.01)
    assert status['sync']['error'] is None
    assert client.get('/api/songs?genre=soul').json['stats']['songs'] == 2
    response = client.post('/api/playlists', json={'name': 'Mix', 'uris': ['spotify:track:t1', 'unknown']})
    assert response.status_code == 201 and response.json['count'] == 1
    assert fake.added == [['spotify:track:t1']]


def test_api_rejects_foreign_requests(make):
    client = create_app(make([])[0]).test_client()
    assert client.post('/api/playlists', data='name=x').status_code == 415
    assert client.get('/api/songs', headers={'Host': 'evil.example'}).status_code == 400
    assert client.get('/api/songs', headers={'Host': '127.0.0.1:8888'}).status_code == 200
    assert client.get('/callback?code=x&state=y').status_code == 400


def test_redirect_url():
    assert parse_redirect_url('http://127.0.0.1:8888/callback') == ('127.0.0.1', 8888, '/callback')
    for bad in ('http://localhost:8888/callback', 'http://127.0.0.1/callback', 'http://127.0.0.1:8888'):
        with pytest.raises(ValueError):
            parse_redirect_url(bad)
