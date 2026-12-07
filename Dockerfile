# MESA: one container. FastAPI serves the API, uploaded media and the built React app.

FROM node:24-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MESA_ENVIRONMENT=production \
    MESA_FRONTEND_DIST=/app/frontend/dist \
    MESA_COOKIE_SECURE=true \
    PORT=8000
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt
COPY backend/ ./
COPY --from=web /web/dist /app/frontend/dist
COPY deploy/entrypoint.sh /app/entrypoint.sh
RUN useradd --create-home --uid 10001 mesa \
    && chmod +x /app/entrypoint.sh \
    && chown -R mesa /app/backend/media
USER mesa
EXPOSE 8000
CMD ["/app/entrypoint.sh"]
