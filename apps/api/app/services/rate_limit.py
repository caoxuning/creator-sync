"""Per-client fixed-window throttling for credential endpoints.

In-process by design: the supported topology runs a single local API process
(scripts/start*, infra compose publishes one API replica). Counters live in
application state, not module globals, so isolated test apps never share them.
If the API is ever scaled to multiple processes, move this to Redis; until then
this module must not be described as a distributed limiter.

Only client IPs are counted — never emails, passwords or tokens — so limiter
state and logs cannot leak credentials or enumerate accounts.
"""
import time
from collections import OrderedDict

MAX_TRACKED_CLIENTS = 4096


class FixedWindowLimiter:
    def __init__(self, limit: int, window_seconds: float, clock=time.monotonic):
        self.limit = limit
        self.window = window_seconds
        self._clock = clock
        self._hits: OrderedDict[str, tuple[float, int]] = OrderedDict()

    def check(self, key: str) -> int | None:
        """Count one attempt. Returns Retry-After seconds when throttled, else None."""
        now = self._clock()
        entry = self._hits.get(key)
        if entry is None or now - entry[0] >= self.window:
            self._hits[key] = (now, 1)
            self._hits.move_to_end(key)
            self._evict(now)
            return None
        start, count = entry
        if count >= self.limit:
            self._hits.move_to_end(key)
            return max(1, int(self.window - (now - start)) + 1)
        self._hits[key] = (start, count + 1)
        self._hits.move_to_end(key)
        return None

    def _evict(self, now: float):
        while len(self._hits) > MAX_TRACKED_CLIENTS:
            self._hits.popitem(last=False)
        while self._hits:
            key, (start, _) = next(iter(self._hits.items()))
            if now - start < self.window:
                break
            self._hits.popitem(last=False)


def client_key(scope) -> str:
    client = scope.get("client")
    return client[0] if client else "unknown"
