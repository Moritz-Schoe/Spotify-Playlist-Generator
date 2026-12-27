"""Maps Spotify's several hundred genres to a handful of families.

Edit EXACT to move a single genre, or RULES to move a whole group.
"""
import re
from collections import Counter

FAMILIES = {
    'german-hip-hop': 'German Hip-Hop',
    'hip-hop': 'Hip-Hop',
    'pop': 'Pop & Indie',
    'electronic': 'Electronic',
    'rock': 'Rock & Metal',
    'soul': 'R&B, Soul & Funk',
    'global': 'Latin, Afro & Reggae',
    'more': 'Jazz, Classical & More',
}
UNKNOWN = 'unknown'  # the artist has no genres on Spotify

# Genres whose name would send them to the wrong family below.
EXACT = {
    'rap metal': 'rock', 'rap rock': 'rock', 'trap metal': 'hip-hop', 'emo': 'rock', 'aor': 'rock',
    'g-house': 'electronic', 'edm trap': 'electronic', 'hip house': 'electronic', 'disco house': 'electronic',
    'jazz house': 'electronic', 'jazz funk': 'soul', 'acid jazz': 'more', 'jazz rap': 'hip-hop',
    'liquid funk': 'electronic', 'funk rock': 'rock', 'blues rock': 'rock', 'soul blues': 'soul',
    'folk rock': 'rock', 'country rock': 'rock', 'reggae rock': 'global', 'pop soul': 'soul',
    'pop punk': 'rock', 'electro swing': 'electronic', 'dance pop': 'pop', 'synthpop': 'pop',
    'europop': 'pop', 'hyperpop': 'pop', 'reggae pop': 'global', 'afropop': 'global', 'alté': 'global',
    'latin pop': 'global', 'trap latino': 'global', 'latin hip hop': 'global', 'latin house': 'electronic',
    'latin jazz': 'more', 'brazilian jazz': 'more', 'brazilian bass': 'electronic', 'afro house': 'electronic',
    'afro tech': 'electronic', 'afro r&b': 'global', 'afro soul': 'global', 'brazilian funk': 'global',
    'funk carioca': 'global', 'funk melody': 'global', 'argentine trap': 'global', 'rock en español': 'rock',
    'indie dance': 'electronic', 'indie soul': 'soul', 'dream pop': 'pop', 'shoegaze': 'rock', 'new wave': 'rock',
    'cold wave': 'rock', 'darkwave': 'rock', 'dub': 'global', 'jungle': 'electronic', 'grime': 'hip-hop', 'uk grime': 'hip-hop', 'funky house': 'electronic',
    'hyphy': 'hip-hop', 'crunk': 'hip-hop', 'horrorcore': 'hip-hop', 'lo-fi beats': 'hip-hop', 'jazz beats': 'hip-hop',
    'lo-fi': 'hip-hop', 'g-funk': 'hip-hop', 'boom bap': 'hip-hop', 'trap soul': 'soul', 'motown': 'soul',
    'quiet storm': 'soul', 'new jack swing': 'soul', 'go-go': 'soul', 'doo-wop': 'soul', 'christian': 'more',
    'worship': 'more', 'ccm': 'more', 'christmas': 'more', 'moombahton': 'electronic', 'indie': 'pop',
    'singer-songwriter': 'pop', 'neue deutsche welle': 'pop', 'russelåter': 'electronic', 'epadunk': 'electronic',
    'big beat': 'electronic', 'miami bass': 'electronic', 'canzone napoletana': 'pop', 'neomelodico': 'pop',
    'chanson': 'pop', 'variété française': 'pop', 'pop urbaine': 'pop', 'urbano latino': 'global', 'mizrahi': 'global',
    'new mpb': 'global', 'malay': 'pop', 'neofolk': 'pop', 'folk': 'pop', 'alternative dance': 'electronic',
    'proto-punk': 'rock', 'jam band': 'rock', 'southern gothic': 'rock', 'electronica': 'electronic',
    'neo-psychedelic': 'rock', 'post-disco': 'soul', 'italo disco': 'electronic', 'nu disco': 'electronic',
}
# First match wins, so specific groups come before generic words like "pop".
RULES = [(re.compile(pattern), family) for pattern, family in (
    (r'\b(jazz|bebop|bop|swing|big band|blues|classical|neoclassical|piano|concerto|opera|orchestral|chamber|ballet|'
     r'minimalism|avant-garde|country|bluegrass|newgrass|gospel|christian|soundtrack|score|musicals|comedy|'
     r'spoken word|children|anime$|lounge|exotica|adult standards|polka|space music)', 'more'),
    (r'\b(hip hop|rap|drill|trap)\b', 'hip-hop'),
    (r'\b(reggae|reggaeton|ragga|dancehall|soca|lovers rock|latin|latino|bachata|mambo|axé|bossa|flamenco|neoperreo|'
     r'corridos?|música mexicana|sierreño|afro\w*|amapiano|gqom|hiplife|azonto|singeli|3 step|maskandi|gnawa|raï|'
     r'bhangra|bongo|techengue|private school)\b', 'global'),
    (r'(r&b|soul|funk|disco\b)', 'soul'),
    (r'(house|techno|tekno|trance|edm|dubstep|drumstep|step\b|bass|electro|garage$|drum and bass|breakbeat|hardstyle|'
     r'gabber|rave|dance|riddim|bounce|big room|idm|downtempo|trip hop|synthwave|chillwave|nightcore|footwork|club|'
     r'hi-nrg|vogue|plunderphonics|room$)', 'electronic'),
    (r'(rock|metal|punk|grunge|riot grrrl|surf)', 'rock'),
    (r'(pop\b|indie|schlager|singer-songwriter|folk)', 'pop'),
)]
# "private school piano" and "bongo piano" are African house styles, not piano music.
EXACT.update({'private school piano': 'global', 'bongo piano': 'global', 'ambient jazz': 'more'})


def family_of(genre):
    if genre in EXACT:
        return EXACT[genre]
    return next((family for pattern, family in RULES if pattern.search(genre)), 'more')


def primary_family(artists_genres):
    """One family per song: the most common one among the first artist that has genres."""
    genres = next((g for g in artists_genres if g), None)
    if not genres:
        return UNKNOWN
    counts = Counter(family_of(g) for g in genres)  # ties go to the genre Spotify lists first
    family = counts.most_common(1)[0][0]
    if family == 'hip-hop' and 'german hip hop' in genres:
        return 'german-hip-hop'
    return family


def chart_family(genre):
    """Like family_of, but with German hip-hop separated for display."""
    return 'german-hip-hop' if genre == 'german hip hop' else family_of(genre)
