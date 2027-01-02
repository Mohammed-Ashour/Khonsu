# Khonsu web app in a container.
#
#   docker build -t khonsu .
#   docker run --rm -p 127.0.0.1:8080:8080 -v khonsu-cache:/cache khonsu
#
# The server has no authentication. Publishing the port on 127.0.0.1 keeps it
# on this machine; see docs/web-app.md#docker before exposing it further.

FROM golang:1.26.12-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
ARG VERSION=dev
# CGO is off, so the binary is static and runs on a distroless base.
RUN CGO_ENABLED=0 go build -trimpath \
      -ldflags "-s -w -X github.com/Mohammed-Ashour/khonsu/cmd.Version=${VERSION}" \
      -o /out/khonsu . \
 && mkdir -p /out/cache /out/config

# distroless/static has CA certificates and time zones, no shell, and a
# non-root user (65532).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/khonsu /usr/local/bin/khonsu
COPY --from=build --chown=65532:65532 /out/cache /cache
COPY --from=build --chown=65532:65532 /out/config /config
COPY --from=build /src/LICENSE.md /src/THIRD_PARTY_NOTICES.md /usr/share/doc/khonsu/
# The element and provider caches live in /cache; keep it on a volume so
# restarts do not download everything again from CelesTrak and the others.
ENV XDG_CACHE_HOME=/cache XDG_CONFIG_HOME=/config
VOLUME ["/cache"]
USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/khonsu"]
CMD ["web", "--no-open", "--addr", "0.0.0.0:8080"]
