"""Everything that talks to Spotify."""
import json
import os
import time
from pathlib import Path

import requests
import spotipy
from spotipy.cache_handler import CacheFileHandler
from spotipy.exceptions import SpotifyException
from spotipy.oauth2 import SpotifyOAuth, SpotifyOauthError

BASE_DIR = Path(__file__).resolve().parent
LIBRARY_FILE = BASE_DIR / 'data' / 'library.json'
SCOPE = 'user-library-read playlist-modify-private'
MAX_WAIT_SECONDS = 30


class PlaylistError(Exception):
    """A problem with a message that can be shown to the user."""


def chunks(items, size):
    for start in range(0, len(items), size):
        yield items[start:start + size]


def empty_library():
    return {'synced_at': None, 'genres_available': None, 'artists': {}, 'artist_images': {}, 'tracks': []}


def image_url(item, width=300):
    """The smallest image that is still at least `width` wide."""
    images = sorted(item.get('images') or [], key=lambda i: i.get('width') or 0)
    return next((i['url'] for i in images if (i.get('width') or 0) >= width), images[-1]['url'] if images else None)


class PlaylistManager:

    def __init__(self, client_id, client_secret, redirect_url, library_file=LIBRARY_FILE, client=None):
        self.library_file = Path(library_file)
        self.auth = SpotifyOAuth(
            client_id=client_id,
            client_secret=client_secret,
            redirect_uri=redirect_url,
            scope=SCOPE,
            cache_handler=CacheFileHandler(cache_path=str(BASE_DIR / '.cache')),
            open_browser=False,
        )
        # Retries are handled in _call: spotipy would silently sleep for as long as
        # Spotify asks, which can be hours.
        self.sp = client or spotipy.Spotify(
            auth_manager=self.auth, retries=0, status_retries=0, requests_timeout=15)

    # --- login ---------------------------------------------------------------

    def is_logged_in(self):
        try:
            return self.auth.validate_token(self.auth.cache_handler.get_cached_token()) is not None
        except SpotifyOauthError:
            return False  # refresh token expired or revoked: log in again

    def login_url(self, state):
        return self.auth.get_authorize_url(state=state)

    def finish_login(self, code):
        try:
            self.auth.get_access_token(code, as_dict=False, check_cache=False)
        except SpotifyOauthError as error:
            raise PlaylistError(f'Spotify login failed: {error}') from error

    # --- library -------------------------------------------------------------

    def load_library(self):
        try:
            return json.loads(self.library_file.read_text(encoding='utf-8'))
        except FileNotFoundError:
            return empty_library()

    def _save_library(self, library):
        self.library_file.parent.mkdir(parents=True, exist_ok=True)
        # Write to a second file first, so an interrupted sync cannot corrupt the library.
        temporary = self.library_file.with_suffix('.tmp')
        temporary.write_text(json.dumps(library, ensure_ascii=False, indent=1), encoding='utf-8')
        os.replace(temporary, self.library_file)

    def sync_library(self, on_progress=lambda step, done, total: None):
        """Fetch all saved tracks, plus the genres of artists we have not seen yet."""
        tracks = self._fetch_saved_tracks(on_progress)
        previous = self.load_library()
        artists, images = previous['artists'], previous.get('artist_images', {})
        needed = list(dict.fromkeys(a['id'] for t in tracks for a in t['artists'] if a['id']))
        artists = {artist_id: artists[artist_id] for artist_id in needed if artist_id in artists}
        genres_available = self._fetch_genres(needed, artists, images, on_progress)
        self._fetch_missing_images(needed, images, on_progress)

        library = {
            'synced_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
            'genres_available': genres_available,
            'artists': artists,
            'artist_images': {artist_id: images[artist_id] for artist_id in needed if artist_id in images},
            'tracks': tracks,
        }
        self._save_library(library)
        return library

    def _fetch_saved_tracks(self, on_progress):
        tracks = {}
        offset = 0
        while True:
            page = self._call(self.sp.current_user_saved_tracks, limit=50, offset=offset)
            for item in page['items']:
                track = item.get('track')
                # Local files and tracks Spotify no longer carries have no usable ID.
                if not track or not track.get('id'):
                    continue
                album = track.get('album') or {}
                tracks.setdefault(track['uri'], {
                    'uri': track['uri'],
                    'name': track['name'],
                    'artists': [{'id': a.get('id'), 'name': a['name']} for a in track['artists']],
                    'album': album.get('name') or '',
                    'cover': image_url(album),
                    'release_date': album.get('release_date') or '',
                    'added_at': item.get('added_at') or '',
                    'duration_ms': track.get('duration_ms') or 0,
                })
            offset += len(page['items'])
            on_progress('Loading saved songs', offset, page.get('total') or offset)
            if not page['items'] or not page.get('next'):
                return list(tracks.values())

    def _fetch_genres(self, needed, artists, images, on_progress):
        """Fill `artists` and `images` in place. Returns False if Spotify sends no genre field at all."""
        missing = [artist_id for artist_id in needed if artist_id not in artists]
        done = 0
        for batch in chunks(missing, 50):
            found = [a for a in self._call(self.sp.artists, batch)['artists'] if a]
            if found and not any('genres' in a for a in found):
                return False
            for artist in found:
                artists[artist['id']] = artist.get('genres') or []
                images[artist['id']] = image_url(artist, width=600)
            done += len(batch)
            on_progress('Loading artist genres', done, len(missing))
        return True

    def _fetch_missing_images(self, needed, images, on_progress=lambda step, done, total: None):
        """Photos for artists that were synced before the app stored photos."""
        missing = [artist_id for artist_id in needed if artist_id not in images]
        done = 0
        for batch in chunks(missing, 50):
            try:
                found = [a for a in self._call(self.sp.artists, batch)['artists'] if a]
            except PlaylistError:
                return  # photos are optional, the next sync continues here
            images.update(dict.fromkeys(batch))  # artists without a photo are not asked for again
            images.update({a['id']: image_url(a, width=600) for a in found})
            done += len(batch)
            on_progress('Loading artist photos', done, len(missing))

    # --- playlists -----------------------------------------------------------

    def create_playlist(self, name, uris):
        """Create a private playlist and return its URL."""
        uris = list(dict.fromkeys(uris))
        playlist = self._call(
            self.sp.current_user_playlist_create, name, public=False,
            description='Created with Spotify Playlist Generator')
        url = playlist['external_urls']['spotify']
        added = 0
        try:
            for batch in chunks(uris, 100):
                self._call(self.sp.playlist_add_items, playlist['id'], batch)
                added += len(batch)
        except PlaylistError as error:
            raise PlaylistError(
                f'The playlist was created, but only {added} of {len(uris)} songs were added: '
                f'{error} ({url})') from error
        return url

    # --- errors and rate limits ----------------------------------------------

    @staticmethod
    def _call(function, *args, **kwargs):
        for attempt in range(4):
            try:
                return function(*args, **kwargs)
            except SpotifyException as error:
                wait = int((error.headers or {}).get('Retry-After') or 1)
                if error.http_status == 429 and error.reason == 'QUOTA_EXCEEDED':
                    raise PlaylistError('The Spotify API quota is used up. Try again later.') from error
                if error.http_status == 429 and attempt < 3 and wait <= MAX_WAIT_SECONDS:
                    time.sleep(wait)
                    continue
                if error.http_status == 429:
                    raise PlaylistError(f'Spotify rate limit reached. Try again in {wait} seconds.') from error
                raise PlaylistError(f'Spotify returned an error ({error.http_status}): {error.msg}') from error
            except SpotifyOauthError as error:
                raise PlaylistError('The Spotify login has expired. Please log in again.') from error
            except requests.RequestException as error:
                raise PlaylistError('Spotify could not be reached.') from error
