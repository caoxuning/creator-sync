"""JSON-only producer/status CLI. Unknown and expired IDs both remain PENDING."""
import argparse
import json
import time
from uuid import UUID

from app.config import Settings
from app.services.worker_cleanup import enqueue_best_effort, validate_limit


def create_worker(settings):
    from app.worker import create_worker as factory
    return factory(settings)


class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise ValueError('invalid_worker_command')


def main(argv=None):
    parser = Parser()
    commands = parser.add_subparsers(dest='command', required=True)
    cleanup = commands.add_parser('cleanup')
    cleanup.add_argument('--limit', type=int, default=100)
    status = commands.add_parser('status')
    status.add_argument('task_id')
    status.add_argument('--wait', type=int, default=0)
    try:
        args = parser.parse_args(argv)
        if args.command == 'cleanup':
            validate_limit(args.limit)
        else:
            if str(UUID(args.task_id)) != args.task_id.lower() or not 0 <= args.wait <= 60:
                raise ValueError
    except ValueError:
        print(json.dumps({'error': 'invalid_worker_command'}))
        return 2
    try:
        settings = Settings()
        if args.command == 'cleanup':
            tid = enqueue_best_effort(settings, args.limit)
            if tid is None:
                raise RuntimeError
            payload = {'task_id': tid, 'state': 'QUEUED'}
        else:
            worker = create_worker(settings)
            try:
                result = worker.AsyncResult(args.task_id)
                deadline = time.monotonic() + args.wait
                while True:
                    state = result.state
                    if state in {'SUCCESS', 'FAILURE', 'REVOKED'} or time.monotonic() >= deadline:
                        break
                    time.sleep(min(0.25, max(0, deadline - time.monotonic())))
                payload = {'task_id': args.task_id, 'state': state if state in {'PENDING', 'STARTED', 'RETRY', 'SUCCESS', 'FAILURE', 'REVOKED'} else 'PENDING'}
                if state == 'SUCCESS':
                    data = result.result
                    if not isinstance(data, dict) or any(type(data.get(k)) is not int or not 0 <= data[k] <= 100 for k in ('processed', 'completed', 'pending')) or type(data.get('queue_empty')) is not bool:
                        raise RuntimeError
                    payload['result'] = {k: data[k] for k in ('processed', 'completed', 'pending', 'queue_empty')}
                elif state == 'FAILURE':
                    payload['error'] = 'cleanup_failed'
            finally:
                worker.close()
        print(json.dumps(payload))
        return 0
    except Exception:
        print(json.dumps({'error': 'worker_unavailable'}))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
