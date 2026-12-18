FROM node:24-alpine

WORKDIR /app

COPY . .

ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/var/data/bein-cash.db

RUN mkdir -p /var/data

EXPOSE 3000

CMD ["node", "server/src/server.js"]
