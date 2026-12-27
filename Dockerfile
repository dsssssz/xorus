FROM oven/bun:1-slim
WORKDIR /app
RUN groupadd --system xorus && useradd --system --gid xorus --no-create-home xorus \
    && mkdir /data /backups && chown xorus:xorus /data /backups && chmod 700 /data /backups
COPY package.json tsconfig.json ./
COPY worker/ worker/
COPY shared/ shared/
COPY server/ server/
ENV XORUS_DATA_DIR=/data XORUS_BACKUP_DIR=/backups HOST=0.0.0.0 PORT=8787
USER xorus
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["bun","-e","const r=await fetch('http://127.0.0.1:8787/api/health');if(!r.ok||!(await r.json()).ok)process.exit(1)"]
CMD ["bun", "run", "server/rf-server.ts"]
