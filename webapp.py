"""Local web app: JSON API plus one page."""
import secrets
import threading
from urllib.parse import urlsplit

from flask import Flask, jsonify, redirect, render_template, request, session

from BasicDataAnalysis import DIMENSIONS, FavoriteSongsAnalyzer
from PlaylistManager import PlaylistError


def create_app(manager=None, demo_library=None, callback_path='/callback'):
    """Pass either a PlaylistManager or a demo library."""
    app = Flask(__name__)
    app.secret_key = secrets.token_hex(32)
    # Together with the JSON check below, this keeps other websites from using the local API.
    app.config['TRUSTED_HOSTS'] = ['127.0.0.1', '[::1]', 'localhost']
    app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'

    demo = demo_library is not None
    library = demo_library if demo else manager.load_library()
    state = {'library': library, 'analyzer': FavoriteSongsAnalyzer(library)}
    sync = {'running': False, 'step': '', 'done': 0, 'total': 0, 'error': None}
    lock = threading.Lock()

    @app.errorhandler(PlaylistError)
    def playlist_error(error):
        return jsonify(error=str(error)), 502

    @app.before_request
    def require_json():
        if request.method == 'POST' and not request.is_json:
            return jsonify(error='Expected JSON.'), 415

    @app.get('/')
    def index():
        return render_template('index.html')

    @app.get('/api/status')
    def status():
        return jsonify(
            demo=demo,
            logged_in=demo or manager.is_logged_in(),
            synced_at=state['library']['synced_at'],
            genres_available=state['library']['genres_available'],
            sync=sync,
        )

    @app.get('/api/songs')
    def songs():
        filters = {d: request.args.getlist(d) for d in DIMENSIONS}
        return jsonify(state['analyzer'].analyze(
            filters, search=request.args.get('q', ''),
            start=request.args.get('from', ''), end=request.args.get('to', ''),
            limit=request.args.get('limit', 60, type=int)))

    if demo:
        return app

    @app.get('/login')
    def login():
        session['state'] = secrets.token_urlsafe(24)
        return redirect(manager.login_url(session['state']))

    @app.get(callback_path)
    def callback():
        expected = session.pop('state', None)
        if not expected or not secrets.compare_digest(expected, request.args.get('state', '')):
            return 'Login could not be verified. Go back to the start page and try again.', 400
        if 'code' not in request.args:
            return redirect('/')  # the user cancelled the login
        manager.finish_login(request.args['code'])
        return redirect('/')

    def run_sync():
        def progress(step, done, total):
            sync.update(step=step, done=done, total=total)
        try:
            new_library = manager.sync_library(progress)
            state.update(library=new_library, analyzer=FavoriteSongsAnalyzer(new_library))
        except PlaylistError as error:
            sync['error'] = str(error)
        except Exception:
            app.logger.exception('Sync failed')
            sync['error'] = 'The sync failed unexpectedly. Details are in the terminal.'
        finally:
            sync['running'] = False

    @app.post('/api/sync')
    def start_sync():
        if not manager.is_logged_in():
            return jsonify(error='Please log in to Spotify first.'), 401
        with lock:
            if not sync['running']:
                sync.update(running=True, step='Starting', done=0, total=0, error=None)
                threading.Thread(target=run_sync, daemon=True).start()
        return jsonify(sync), 202

    @app.post('/api/playlists')
    def create_playlist():
        body = request.get_json()
        name = str(body.get('name') or '').strip()[:100]
        known = {t['uri'] for t in state['analyzer'].tracks}
        uris = [uri for uri in body.get('uris') or [] if uri in known]
        if not name or not uris:
            return jsonify(error='A playlist needs a name and at least one song.'), 400
        if not manager.is_logged_in():
            return jsonify(error='Please log in to Spotify first.'), 401
        return jsonify(url=manager.create_playlist(name, uris), count=len(set(uris))), 201

    return app


def parse_redirect_url(url):
    """Return (host, port, path) of a loopback redirect URL, or raise ValueError."""
    parts = urlsplit(url)
    if parts.scheme != 'http' or parts.hostname not in ('127.0.0.1', '::1') or not parts.port:
        raise ValueError('REDIRECT_URL must look like http://127.0.0.1:8888/callback '
                         '(Spotify does not accept "localhost").')
    if parts.path in ('', '/'):
        raise ValueError('REDIRECT_URL needs a path, for example /callback.')
    return parts.hostname, parts.port, parts.path
