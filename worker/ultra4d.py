#!/usr/bin/env python3
"""Ultra bridge for a preinstalled 4DAnyone checkout. Invoke from its root."""
import argparse
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from tempfile import TemporaryDirectory
from time import monotonic

MIB = 1024 * 1024
MAX_UPLOAD = 100 * MIB
MAX_VIEW = 128 * MIB
MAX_TOTAL = 1024 * MIB
RUN_SECONDS = 4 * 3600
KEEP_SECONDS = 15 * 60
ROOT = Path.cwd().resolve()
TOKEN = secrets.token_urlsafe(32)
ROUTE = re.compile(r"/v1/jobs/([a-f0-9]{32})(?:/(6|24|views/[0-9]{2}))?")
stopping = False


class Job:
    def __init__(self, identifier, views):
        self.id = identifier
        self.views = views
        self.tmp = TemporaryDirectory(prefix="ultra4d-")
        self.root = Path(self.tmp.name).resolve()
        self.source = self.root / "source.mp4"
        self.output = self.root / "result"
        self.proc = None
        self.state = "uploading"
        self.error = ""
        self.deadline = monotonic() + 300

    def launch(self):
        command = [sys.executable, str(ROOT / "inference.py"),
                   "--video_path", str(self.source),
                   "--output_dir", str(self.output),
                   "--views_per_layer", str(self.views)]
        env = dict(os.environ, HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")
        self.proc = subprocess.Popen(command, cwd=ROOT, env=env, stdin=subprocess.DEVNULL,
                                     start_new_session=True, shell=False)
        self.state = "running"
        self.deadline = monotonic() + RUN_SECONDS

    def stop(self):
        if self.proc and self.proc.poll() is None:
            try:
                os.killpg(self.proc.pid, signal.SIGTERM)
                self.proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(self.proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            except ProcessLookupError:
                pass
            self.proc.wait()
        self.tmp.cleanup()

    def view(self, index):
        if not 0 <= index < self.views:
            raise ValueError("View is out of range.")
        path = self.output / "videos" / f"{index:02d}.mp4"
        if path.resolve() != path or not path.is_file() or not 12 <= path.stat().st_size <= MAX_VIEW:
            raise ValueError("Missing, invalid or oversized output view.")
        with path.open("rb") as video:
            if video.read(8)[4:8] != b"ftyp":
                raise ValueError("Expected MP4 output from 4DAnyone.")
        return path

    def update(self):
        if self.state != "running":
            return
        code = self.proc.poll()
        if code is None and monotonic() < self.deadline:
            return
        self.deadline = monotonic() + KEEP_SECONDS
        try:
            if code is None:
                raise ValueError("4DAnyone reached the four-hour limit.")
            if code:
                raise ValueError("4DAnyone failed. Check the GPU workstation terminal.")
            if sum(self.view(i).stat().st_size for i in range(self.views)) > MAX_TOTAL:
                raise ValueError("Combined results exceed 1 GiB.")
            self.state = "done"
        except (ValueError, OSError) as error:
            self.state = "failed"
            self.error = str(error) if isinstance(error, ValueError) else "Could not read generated views."
            self.stop()


class Bridge(HTTPServer):
    job = None
    timeout = 0.5

    def clear(self):
        if self.job:
            self.job.stop()
            self.job = None

    def update(self):
        if self.job:
            self.job.update()
            if monotonic() > self.job.deadline:
                self.clear()

    def get_request(self):
        client, address = super().get_request()
        client.settimeout(20)
        return client, address


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, **data):
        payload = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def submit(self, identifier, views):
        if self.server.job:
            return self.reply(409, error="The 4DAnyone worker is busy.")
        lengths = self.headers.get_all("Content-Length") or []
        if (self.headers.get("Transfer-Encoding") or len(lengths) != 1 or
                not re.fullmatch(r"[0-9]{1,10}", lengths[0]) or
                not 12 <= int(lengths[0]) <= MAX_UPLOAD or self.headers.get_content_type() != "video/mp4"):
            return self.reply(400, error="Expected one MP4 up to 100 MiB.")
        job = Job(identifier, views)
        try:
            remaining = int(lengths[0])
            with job.source.open("xb") as target:
                header = self.rfile.read(12)
                if len(header) != 12 or header[4:8] != b"ftyp":
                    return self.reply(400, error="Choose an MP4 video.")
                target.write(header)
                remaining -= len(header)
                while remaining:
                    block = self.rfile.read1(min(MIB, remaining))
                    if not block or stopping or monotonic() > job.deadline:
                        return self.reply(400, error="Upload interrupted.")
                    target.write(block)
                    remaining -= len(block)
            job.launch()
            self.server.job = job
            self.reply(202, id=identifier)
        finally:
            if self.server.job is not job:
                job.stop()

    def route(self):
        auth = self.headers.get("Authorization", "").encode()
        if self.headers.get("Origin") or not secrets.compare_digest(auth, ("Bearer " + TOKEN).encode()):
            return self.reply(401, error="Enter the current 4DAnyone worker token.")
        self.server.update()
        job = self.server.job
        if self.command == "GET" and self.path == "/v1/status":
            return self.reply(200, ready=True, busy=job is not None, maxBytes=MAX_UPLOAD, views=[6, 24])
        route = ROUTE.fullmatch(self.path)
        if not route:
            return self.reply(404, error="Unknown 4DAnyone endpoint.")
        identifier, action = route.groups()
        if self.command == "POST" and action in ("6", "24"):
            return self.submit(identifier, int(action))
        if not job or job.id != identifier:
            return self.reply(404, error="Unknown or expired 4DAnyone job.")
        if self.command == "DELETE" and not action:
            self.server.clear()
            return self.reply(200, removed=True)
        if self.command == "GET" and not action:
            return self.reply(200, state=job.state, error=job.error, views=job.views)
        if self.command == "GET" and action and action.startswith("views/") and job.state == "done":
            path = job.view(int(action[-2:]))
            with path.open("rb") as data:
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", str(path.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                shutil.copyfileobj(data, self.wfile, length=MIB)
            return
        self.reply(409, error="4DAnyone result unavailable.")

    def dispatch(self):
        try:
            self.route()
        except (ConnectionError, TimeoutError):
            pass
        except (ValueError, OSError):
            self.reply(500, error="Check the GPU workstation and local 4DAnyone output.")

    do_GET = do_POST = do_DELETE = dispatch


def shutdown(*_):
    global stopping
    stopping = True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=7861)
    args = parser.parse_args()
    if os.name != "posix":
        parser.error("Run the bridge in the Linux CUDA environment.")
    for file in ("inference.py", "models/body_models/smplx/SMPLX_NEUTRAL.npz", "models/4danyone/model.safetensors"):
        if not (ROOT / file).is_file():
            parser.error(f"From an installed 4DAnyone checkout, verify {file} first.")
    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)
    with Bridge(("127.0.0.1", args.port), Handler) as server:
        print(f"Ultra 4DAnyone port {server.server_port}\nSession token: {TOKEN}", flush=True)
        try:
            while not stopping:
                server.handle_request()
                server.update()
        finally:
            server.clear()


if __name__ == "__main__":
    main()
