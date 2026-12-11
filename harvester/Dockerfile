FROM python:3.12-slim

WORKDIR /app

RUN sed -i \
        -e 's|http://deb.debian.org|http://mirrors.aliyun.com|g' \
        -e 's|http://security.debian.org|http://mirrors.aliyun.com|g' \
        /etc/apt/sources.list.d/debian.sources \
    && pip config set global.index-url https://mirrors.aliyun.com/pypi/simple/ \
    && pip config set global.trusted-host mirrors.aliyun.com

RUN apt-get update && apt-get install -y --no-install-recommends \
    git dnsutils && rm -rf /var/lib/apt/lists/*

# Copy theHarvester at build time so ALL deps can be installed from pyproject.toml.
# The volume mount at runtime will overlay /app/theHarvester with the live version.
COPY theHarvester /app/theHarvester
RUN pip install --no-cache-dir /app/theHarvester

COPY harvester/start.sh /app/start.sh
RUN chmod +x /app/start.sh

EXPOSE 5000
CMD ["/app/start.sh"]
