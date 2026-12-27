import argparse
import os
import sys
import threading
import webbrowser

from dotenv import load_dotenv

from PlaylistManager import BASE_DIR, PlaylistManager
from webapp import create_app, parse_redirect_url


def main():
    parser = argparse.ArgumentParser(description='Explore your saved Spotify songs and turn them into playlists.')
    parser.add_argument('--demo', action='store_true', help='use made-up songs, no Spotify account needed')
    parser.add_argument('--no-browser', action='store_true', help='do not open the browser')
    args = parser.parse_args()

    if args.demo:
        from demo import demo_library
        host, port = '127.0.0.1', 8889
        app = create_app(demo_library=demo_library())
    else:
        load_dotenv(BASE_DIR / '.env')
        names = ('SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'REDIRECT_URL')
        missing = [name for name in names if not os.getenv(name)]
        if missing:
            sys.exit(f'Missing in .env: {", ".join(missing)}. See .env.example, or try: python main.py --demo')
        try:
            host, port, path = parse_redirect_url(os.environ['REDIRECT_URL'])
        except ValueError as error:
            sys.exit(str(error))
        app = create_app(PlaylistManager(*(os.environ[name] for name in names)), callback_path=path)

    url = f'http://{f"[{host}]" if ":" in host else host}:{port}'
    print(f'Open {url} (stop with Ctrl+C)')
    if not args.no_browser:
        threading.Timer(1, webbrowser.open, [url]).start()
    app.run(host=host, port=port)


if __name__ == '__main__':
    main()
