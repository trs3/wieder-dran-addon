FROM node:22-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim-bookworm
ARG BUILD_ARCH
ARG BUILD_VERSION=1.1.0
LABEL io.hass.name="Wieder dran!" io.hass.description="Wiederkehrende Haushaltsaufgaben" io.hass.type="addon" io.hass.arch="${BUILD_ARCH}" io.hass.version="${BUILD_VERSION}"
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    DATABASE_PATH=/data/wieder-dran.sqlite3 STATIC_DIR=/app/static
WORKDIR /app
COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt \
    && groupadd --gid 10001 wieder \
    && useradd --uid 10001 --gid wieder --no-create-home wieder
COPY backend/app /app/app
COPY scripts/backup.py /app/backup.py
COPY --from=frontend /build/dist /app/static
COPY run.py /app/run.py
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)"
CMD ["python", "/app/run.py"]
