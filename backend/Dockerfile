FROM node:20-alpine

WORKDIR /app

COPY backend/package*.json ./backend/
RUN cd backend && npm install --omit=dev

COPY backend/src ./backend/src
COPY frontend ./frontend

ENV NODE_ENV=production
ENV PORT=3001
ENV DATA_DIR=/data
ENV SERVE_FRONTEND=true

RUN mkdir -p /data/images

EXPOSE 3001
CMD ["node", "backend/src/server.js"]
