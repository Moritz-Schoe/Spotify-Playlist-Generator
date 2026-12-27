# 🎵 Spotify Playlist Generator from saved songs

A small local web app that shows what is in your saved Spotify songs and turns any
selection into a playlist.

- One scroll from top to bottom: genre families, your taste over time, a card per year, genre
  bubbles, top artists, release years and the hours at which you save songs
- Select anything (a family, a genre, an artist, a decade, a time range) and the whole page follows
- Save the selection as a private Spotify playlist

## Getting started

Requires Python 3.10 or newer.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python main.py --demo
```

`--demo` uses made-up songs and needs no Spotify account.

### Use your own library

1. Open your app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard)
   (the app owner needs Spotify Premium).
2. Add the redirect URI `http://127.0.0.1:8888/callback`. `localhost` is not accepted.
3. Copy `.env.example` to `.env` and fill in the client ID and secret.
4. Run `.venv/bin/python main.py`, log in, and click **Sync library**.

Your library is stored in `data/`, the login token in `.cache`. Git ignores both.

## Project structure

| File | Purpose |
|---|---|
| `main.py` | Starts the app |
| `PlaylistManager.py` | Spotify login, sync and playlists |
| `BasicDataAnalysis.py` | Filters and statistics |
| `genres.py` | Maps several hundred Spotify genres to eight families |
| `webapp.py`, `templates/`, `static/` | Web app |
| `demo.py` | Made-up demo library |
| `tests/` | Tests: `pip install pytest`, then `python -m pytest` |

## Genre families

Every song gets exactly one family, so shares add up to 100%. It is the most common family among
the genres of the song's first artist who has any. German hip-hop is separate from other hip-hop.
To move a genre, edit `EXACT` in `genres.py` and restart the app.

## Limitations

- Spotify has no genres per song. The app uses the genres of a song's artists, and some
  artists have none. If Spotify sends no genre data at all, the app says so.
- Mood filters (danceability, energy, ...) are gone because Spotify restricted audio features.
- Local files in your library are skipped, since they cannot be added through the API.
