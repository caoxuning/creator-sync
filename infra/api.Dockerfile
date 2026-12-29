FROM python:3.12-slim-bookworm AS dependencies
ENV PIP_DISABLE_PIP_VERSION_CHECK=1 PIP_NO_CACHE_DIR=1
COPY apps/api/requirements.lock /tmp/requirements.lock
# No dependency resolution: a missing Linux dependency must fail pip check.
RUN python -m venv /opt/venv && /opt/venv/bin/pip install --no-deps -r /tmp/requirements.lock && /opt/venv/bin/pip check

FROM python:3.12-slim-bookworm AS runtime
ENV PATH=/opt/venv/bin:$PATH PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN groupadd --gid 10001 bcp && useradd --uid 10001 --gid 10001 --no-create-home bcp && mkdir -p /data/catalog-media && chown -R 10001:10001 /data
COPY --from=dependencies /opt/venv /opt/venv
WORKDIR /app/apps/api
COPY apps/api/alembic.ini ./alembic.ini
COPY apps/api/migrations ./migrations
COPY apps/api/app ./app
# Normalize host checkout modes (some checkouts are 0600) so the non-root runtime can read code/config.
RUN chmod -R a+rX /app/apps/api
USER 10001:10001
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
