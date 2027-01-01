# The API plus the browser version of the app. No npm packages to install.
FROM node:24-slim
ENV NODE_ENV=production TRUST_PROXY=1 DB_PATH=/data/groupup.db WEB_ROOT=/app/web PORT=3000
WORKDIR /app
COPY server/package.json ./
COPY server/src ./src
COPY mobile/Resources/Raw/wwwroot ./web
RUN mkdir /data && chown node:node /data
EXPOSE 3000
HEALTHCHECK CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Many hosts attach the disk owned by root. Hand it to the "node" user, then run as that user, not as root.
CMD ["sh", "-c", "if [ $(id -u) = 0 ]; then chown -R node:node /data && exec setpriv --reuid=node --regid=node --init-groups node src/index.js; fi; exec node src/index.js"]
