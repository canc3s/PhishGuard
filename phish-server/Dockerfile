FROM python:3.11-slim

WORKDIR /app

RUN sed -i \
        -e 's|http://deb.debian.org|http://mirrors.aliyun.com|g' \
        -e 's|http://security.debian.org|http://mirrors.aliyun.com|g' \
        /etc/apt/sources.list.d/debian.sources \
    && pip config set global.index-url https://mirrors.aliyun.com/pypi/simple/ \
    && pip config set global.trusted-host mirrors.aliyun.com

RUN apt-get update && apt-get install -y --no-install-recommends gcc libpq-dev && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

CMD ["uvicorn", "app.main:app", \
     "--host", "0.0.0.0", "--port", "8080", \
     "--workers", "2", \
     "--limit-concurrency", "500", \
     "--backlog", "512", \
     "--timeout-keep-alive", "5"]
