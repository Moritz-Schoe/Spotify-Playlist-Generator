"""Made-up library for `python main.py --demo`. No artist or song in here is real."""
import random

ARTISTS = {
    'Velvet Harbour': ['neo soul', 'r&b'], 'Mira Lindqvist': ['indie pop', 'swedish pop'],
    'Kassettenkind': ['german indie', 'indie pop'], 'Night Tram 9': ['synthwave', 'electronic'],
    'The Paper Lanterns': ['indie rock'], 'Oskar & the Tides': ['folk', 'singer-songwriter'],
    'DJ Morgenrot': ['deep house', 'electronic'], 'Blockwart': ['german hip hop', 'hip hop'],
    'Solenne': ['french pop'], 'Copper Avenue': ['blues rock', 'classic rock'],
    'June Okafor Trio': ['jazz', 'neo soul'], 'Halbmond': [],
}
FIRST = ['Golden', 'Quiet', 'Broken', 'Electric', 'Distant', 'Paper', 'Blue', 'Late', 'Silver', 'Hollow']
SECOND = ['Summer', 'Streets', 'Letters', 'Signals', 'Rooms', 'Gardens', 'Waves', 'Mornings', 'Mirrors', 'Trains']


def demo_library():
    rng = random.Random(7)
    names = list(ARTISTS)
    era = {name: rng.choice([1975, 1988, 1997, 2006, 2014, 2020]) for name in names}
    tracks = []
    for index in range(240):
        main = rng.choices(names, weights=range(len(names) + 2, 2, -1))[0]
        artists = [main] + ([rng.choice(names)] if rng.random() < .12 else [])
        year = min(2026, era[main] + rng.randint(0, 9))
        tracks.append({
            'uri': f'spotify:track:demo{index}',
            'name': f'{rng.choice(FIRST)} {rng.choice(SECOND)}',
            'artists': [{'id': name, 'name': name} for name in dict.fromkeys(artists)],
            'album': f'{rng.choice(SECOND)} ({year})',
            'release_date': str(year),
            'added_at': f'{max(year, rng.randint(2018, 2026))}-{rng.randint(1, 12):02}-15T{min(23, int(rng.gauss(19, 4))):02}:20:00Z',
            'duration_ms': rng.randint(140, 330) * 1000,
        })
    return {'synced_at': None, 'genres_available': True, 'artists': ARTISTS, 'tracks': tracks}
