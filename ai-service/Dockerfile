# ─── Stage 1: Builder ─────────────────────────
FROM python:3.11-slim AS builder
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends gcc && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --user --no-cache-dir -r requirements.txt

# ─── Stage 2: Runtime ─────────────────────────
FROM python:3.11-slim AS runtime
WORKDIR /app
RUN addgroup --system cdss && adduser --system --group cdss
COPY --from=builder /root/.local /home/cdss/.local
COPY . .
RUN mkdir -p models && chown -R cdss:cdss /app
USER cdss
ENV PATH=/home/cdss/.local/bin:$PATH
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s \
  CMD python -c "import httpx; httpx.get('http://localhost:8000/health').raise_for_status()"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
