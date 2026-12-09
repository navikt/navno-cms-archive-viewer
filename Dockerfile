FROM europe-north1-docker.pkg.dev/cgr-nav/pull-through/nav.no/node:26-slim

ENV NODE_ENV=production

WORKDIR /app

# build/ is everything the app needs: adapter-node bundles the packages in devDependencies, and the app has no others
COPY build ./build

# adapter-node listens on PORT, which is 3000 when it is not set. ORIGIN is set in .nais/config.yml
EXPOSE 3000
ENTRYPOINT ["node"]
CMD ["build"]
