FROM node:22-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    DATABASE_PATH=/data/wieder-dran.sqlite3 STATIC_DIR=/app/static \
    APP_TIMEZONE=Europe/Berlin TZ=Europe/Berlin
WORKDIR /app
COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt \
    && groupadd --gid 10001 wieder \
    && useradd --uid 10001 --gid wieder --no-create-home wieder \
    && mkdir -p /data \
    && chown wieder:wieder /data
COPY --chown=wieder:wieder backend/app /app/app
COPY --chown=wieder:wieder scripts/backup.py /app/backup.py
COPY --from=frontend --chown=wieder:wieder /build/dist /app/static
USER 10001:10001
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-proxy-headers", "--timeout-keep-alive", "5", "--limit-concurrency", "100"]
