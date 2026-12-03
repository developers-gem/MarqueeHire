# Backup runner: mongodump/mongorestore (from the official MongoDB image) + rclone (any S3-compatible / cloud storage).
FROM mongo:8.0
RUN apt-get update && apt-get install -y --no-install-recommends rclone ca-certificates && rm -rf /var/lib/apt/lists/* && touch /etc/rclone.conf
# remotes are configured with RCLONE_CONFIG_<NAME>_* variables; an empty config file avoids "config not found" noise
ENV RCLONE_CONFIG=/etc/rclone.conf
COPY backup.sh restore.sh backup-loop.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/backup-loop.sh
ENTRYPOINT ["/usr/local/bin/backup-loop.sh"]
