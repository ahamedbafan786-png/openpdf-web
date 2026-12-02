# Stage 1: Build Frontend (if present)
FROM node:20-bookworm-slim AS frontend-builder
WORKDIR /build
COPY . .
RUN if [ -f frontend/package.json ]; then \
      cd frontend && npm ci && npm run build; \
    else \
      mkdir -p frontend/dist; \
    fi

# Stage 2: Runtime with Python, LibreOffice, Ghostscript, qpdf, mupdf-tools, Tesseract, OCRmyPDF, Chromium
FROM python:3.12-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright

RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice \
    fonts-dejavu-core \
    fonts-liberation \
    ghostscript \
    qpdf \
    mupdf-tools \
    tesseract-ocr \
    tesseract-ocr-eng \
    unpaper \
    pngquant \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --upgrade pip && \
    pip install -r /app/backend/requirements.txt && \
    playwright install chromium --with-deps && \
    rm -rf /var/lib/apt/lists/*

COPY backend /app/backend
COPY --from=frontend-builder /build/frontend/dist /app/frontend/dist

WORKDIR /app/backend
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:8000/api/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
