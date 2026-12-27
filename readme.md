# 🎵 Spotify Playlist Generator from saved songs

A local web app that shows what is in your saved Spotify songs and turns any selection
into a playlist.

## What it does

One page to scroll from top to bottom:

- **Genre families:** several hundred Spotify genres, grouped into eight families
- **Your taste over time:** songs saved per quarter, as counts or shares
- **Year by year:** your top artist of each year, and the genre that stood out
- **Genres, artists, release years** and the hours at which you save songs
- **Make it a playlist:** search, remove what doesn't fit, and save the rest as a private
  Spotify playlist

Select a family, genre, artist, decade or time range and the whole page follows. Selections
of the same kind are combined with "or", different kinds with "and".

## Getting started

Requires Python 3.10 or newer.

```bash
git clone https://github.com/Moritz-Schoe/Spotify-Playlist-Generator.git
cd Spotify-Playlist-Generator
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

### Try it without an account

```bash
.venv/bin/python main.py --demo
```

This uses made-up songs. Creating playlists is switched off.

### Use your own library

1. Create or open an app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard).
   The app owner needs Spotify Premium.
2. Add the redirect URI `http://127.0.0.1:8888/callback` there. `localhost` is not accepted.
3. Run `cp .env.example .env` and fill in the client ID and client secret.
4. Run `.venv/bin/python main.py`. It opens <http://127.0.0.1:8888>.
5. Log in with Spotify and press **Sync**. The first sync of a few thousand songs takes about
   a minute.

Press **Sync** again whenever you have saved new songs. Add `--no-browser` to start the app
without opening a browser window.

### Your data

Your library is stored in `data/` and the login token in `.cache`, both only on your computer
and ignored by Git, as is `.env`. The app asks Spotify for permission to read your saved songs
and to edit your private playlists. Covers and artist photos are loaded from Spotify's servers.

## Genre families

Spotify assigns genres to artists, not to songs. Every song gets exactly one family, so shares
add up to 100%: the most common family among the genres of the song's first artist who has any.
German hip-hop is separate from other hip-hop.

To move a genre to another family, edit `EXACT` in `genres.py` and restart the app.

## Project structure

| File | Purpose |
|---|---|
| `main.py` | Starts the app |
| `PlaylistManager.py` | Spotify login, sync and playlists |
| `BasicDataAnalysis.py` | Filters and statistics |
| `genres.py` | Maps genres to families |
| `webapp.py` | Local server and JSON API |
| `templates/index.html`, `static/style.css` | Page and design |
| `static/app.js` | Filters, song list and playlist bar |
| `static/charts.js` | Charts |
| `static/motion.js` | Scroll effects |
| `demo.py` | Made-up demo library |
| `tests/` | Tests |

Run the tests with:

```bash
.venv/bin/pip install pytest
.venv/bin/python -m pytest
```

## Limitations

- Some artists have no genres on Spotify. Their songs are shown as "No genre on Spotify".
- Spotify's API reference does not list artist genres, although the API returns them. If they
  disappear, the app says so and the other charts keep working.
- There are no mood filters (danceability, energy, ...) because Spotify restricted audio features.
- Local files in your library are skipped, since they cannot be added through the API.
- The app is made for one person on their own computer, not for hosting.
