"""Private Cloud preview. Serves static previews and the email screen test responses."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
from secrets import randbelow, token_urlsafe
from sys import argv
from threading import Lock
from time import monotonic

TTL = 300
challenges = {}
lock = Lock()
start_path = "/email-code/api/email-preview/start"
confirm_path = "/email-code/api/email-preview/confirm"


class PreviewHandler(SimpleHTTPRequestHandler):
    def json_reply(self, value, status=200):
        body = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path not in (start_path, confirm_path):
            return self.send_error(404)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                return self.json_reply({"error": "Invalid request"}, 400)
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError()
        except (ValueError, UnicodeError):
            return self.json_reply({"error": "Invalid request"}, 400)

        now = monotonic()
        with lock:
            for key, value in list(challenges.items()):
                if value["expires"] <= now:
                    del challenges[key]
            if self.path == start_path:
                email = data.get("email")
                previous = data.get("previous")
                if not isinstance(email, str) or len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
                    return self.json_reply({"error": "Invalid email"}, 400)
                if isinstance(previous, str):
                    challenges.pop(previous, None)
                if len(challenges) >= 500:
                    return self.json_reply({"error": "Preview is busy"}, 429)
                key = token_urlsafe(24)
                code = f"{randbelow(1000000):06d}"
                challenges[key] = {"code": code, "expires": now + TTL}
                return self.json_reply({"id": key, "email": email, "testCode": code})

            key = data.get("id")
            code = data.get("code")
            if not isinstance(key, str) or not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code):
                return self.json_reply({"error": "Invalid request"}, 400)
            current = challenges.get(key)
            if current is None:
                return self.json_reply("expired")
            if code != current["code"]:
                return self.json_reply("incorrect")
            del challenges[key]
            return self.json_reply("verified")


if __name__ == "__main__":
    from functools import partial
    directory = Path(argv[1]).resolve(strict=True)
    ThreadingHTTPServer(("0.0.0.0", 3000), partial(PreviewHandler, directory=directory)).serve_forever()
