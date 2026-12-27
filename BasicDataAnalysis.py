"""Filters and statistics for saved songs. No network access."""
from collections import Counter
from datetime import datetime

from genres import FAMILIES, UNKNOWN, chart_family, primary_family

DIMENSIONS = ('family', 'genre', 'artist', 'decade')
FAMILY_ORDER = [*FAMILIES, UNKNOWN]


def prepare_tracks(library):
    """Flatten the stored library into one row per song."""
    rows = []
    for track in library['tracks']:
        artist_genres = [library['artists'].get(a['id'], []) for a in track['artists']]
        year = track['release_date'][:4]
        has_year = year.isdigit() and year != '0000'
        # Spotify stores UTC; the hour is only meaningful in local time.
        added = datetime.fromisoformat(track['added_at'].replace('Z', '+00:00')).astimezone() \
            if track['added_at'] else None
        rows.append({
            'uri': track['uri'],
            'name': track['name'],
            'album': track['album'],
            'cover': track.get('cover'),
            'duration_ms': track['duration_ms'],
            'family': [primary_family(artist_genres)],
            'genre': list(dict.fromkeys(g for genres in artist_genres for g in genres)),
            'artist': list(dict.fromkeys(a['name'] for a in track['artists'])),
            'year': int(year) if has_year else None,
            'decade': [f'{year[:3]}0s'] if has_year else [],
            'quarter': f'{added.year}-Q{(added.month - 1) // 3 + 1}' if added else '',
            'hour': added.hour if added else None,
        })
    return rows


def quarters_between(first, last):
    year, quarter = int(first[:4]), int(first[-1])
    result = []
    while (label := f'{year}-Q{quarter}') <= last:
        result.append(label)
        year, quarter = (year + 1, 1) if quarter == 4 else (year, quarter + 1)
    return result


def ranked(values):
    return sorted(Counter(values).items(), key=lambda item: (-item[1], item[0]))


class FavoriteSongsAnalyzer:

    def __init__(self, library):
        self.tracks = prepare_tracks(library)
        saved = sorted(t['quarter'] for t in self.tracks if t['quarter'])
        self.quarters = quarters_between(saved[0], saved[-1]) if saved else []
        images = library.get('artist_images', {})
        self.images = {a['name']: images[a['id']] for t in library['tracks'] for a in t['artists']
                       if images.get(a['id'])}
        by_artist = {}
        for track in self.tracks:
            if track['artist']:
                by_artist.setdefault(track['artist'][0], Counter()).update(track['family'])
        self.artist_family = {name: c.most_common(1)[0][0] for name, c in by_artist.items()}

    def filter(self, filters, search='', start='', end='', ignore=None):
        """Values within a dimension are combined with OR, dimensions with AND."""
        search = search.strip().lower()
        active = {d: set(filters[d]) for d in DIMENSIONS if filters.get(d) and d != ignore}
        if ignore == 'time':
            start = end = ''
        return [
            t for t in self.tracks
            if all(wanted.intersection(t[d]) for d, wanted in active.items())
            and (not start or t['quarter'] >= start)
            and (not end or '' < t['quarter'] <= end)
            and (not search or search in ' '.join([t['name'], t['album'], *t['artist']]).lower())
        ]

    def analyze(self, filters, search='', start='', end='', limit=60):
        def matching(ignore=None):
            # Each chart ignores its own filter, so further values stay selectable.
            return self.filter(filters, search, start, end, ignore)

        tracks = matching()
        families = Counter(t['family'][0] for t in matching('family'))
        over_time = matching('time')
        hours = Counter(t['hour'] for t in tracks if t['hour'] is not None)
        return {
            'total': len(self.tracks),
            'uris': [t['uri'] for t in tracks],
            'tracks': tracks[:max(0, limit)],
            'stats': {
                'songs': len(tracks),
                'artists': len({a for t in tracks for a in t['artist']}),
                'genres': len({g for t in tracks for g in t['genre']}),
                'duration_ms': sum(t['duration_ms'] for t in tracks),
            },
            'families': [[f, families[f]] for f in FAMILY_ORDER],
            'genres': [[g, n, chart_family(g)] for g, n in ranked(g for t in matching('genre') for g in t['genre'])],
            'artists': [[a, n, self.artist_family.get(a, UNKNOWN), self.images.get(a)]
                        for a, n in ranked(a for t in matching('artist') for a in t['artist'])[:50]],
            'river': self._river(over_time),
            'eras': self._eras(over_time),
            'release': self._release(matching('decade')),
            'hours': [hours[h] for h in range(24)],
        }

    @staticmethod
    def _release(tracks):
        """[year, [songs per family]], families in FAMILY_ORDER."""
        counts = Counter((t['year'], t['family'][0]) for t in tracks if t['year'])
        return [[year, [counts[year, f] for f in FAMILY_ORDER]] for year in sorted({y for y, _ in counts})]

    def _river(self, tracks):
        counts = Counter((t['family'][0], t['quarter']) for t in tracks)
        return {'quarters': self.quarters,
                'series': {f: [counts[f, q] for q in self.quarters] for f in FAMILY_ORDER}}

    def _eras(self, tracks):
        """What stood out in each year in which songs were saved."""
        overall = Counter(g for t in tracks for g in t['genre'])
        years = {}
        for track in tracks:
            if track['quarter']:
                years.setdefault(track['quarter'][:4], []).append(track)
        eras = []
        for year, songs in sorted(years.items()):
            artists = ranked(a for t in songs for a in t['artist'])
            # The genre that is most over-represented against all years, not simply the biggest:
            # otherwise every year would name the same one.
            local = Counter(g for t in songs for g in t['genre'])
            floor = max(3, len(songs) * .03)
            typical = max((g for g, n in local.items() if n >= floor), default=None,
                          key=lambda g: (local[g] / overall[g], local[g]))
            eras.append({
                'year': year,
                'songs': len(songs),
                'artist': artists[0][0] if artists else None,
                'artist_songs': artists[0][1] if artists else 0,
                'image': self.images.get(artists[0][0]) if artists else None,
                'family': self.artist_family.get(artists[0][0], UNKNOWN) if artists else UNKNOWN,
                'genre': typical,
                'genre_factor': round((local[typical] / len(songs)) / (overall[typical] / len(tracks)), 1)
                if typical else None,
            })
        return eras
