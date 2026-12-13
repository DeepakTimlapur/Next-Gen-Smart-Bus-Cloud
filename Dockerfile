FROM node:24-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --include=dev

COPY . .

ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build


FROM node:24-bookworm-slim AS runner

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-venv \
    libgomp1 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/venv

COPY requirements-cloud.txt /tmp/requirements-cloud.txt

RUN /opt/venv/bin/pip install --no-cache-dir \
    -r /tmp/requirements-cloud.txt

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=10000
ENV SMARTBUS_PROJECT_ROOT=/app
ENV SMARTBUS_INTERNAL_URL=http://127.0.0.1:10000
ENV FACE_ALIGNMENT_PYTHON=/opt/venv/bin/python
ENV FACE_MODEL_PATH=/app/raspberry_pi/models/face_embedding.onnx
ENV PYTHONUTF8=1
ENV PYTHONIOENCODING=utf-8

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/raspberry_pi ./raspberry_pi

USER node

EXPOSE 10000

CMD ["node", "server.js"]
