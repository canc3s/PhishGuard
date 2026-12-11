"""
Install theHarvester dependencies at image build time.
theHarvester itself is volume-mounted at runtime.
"""
import subprocess
import sys

deps = [
    "aiodns==4.0.0",
    "aiofiles==25.1.0",
    "aiohttp==3.13.5",
    "aiohttp-socks==0.11.0",
    "aiomultiprocess==0.9.1",
    "aiosqlite==0.22.1",
    "beautifulsoup4==4.14.3",
    "censys==2.2.19",
    "certifi==2026.4.22",
    "dnspython==2.8.0",
    "fastapi==0.136.1",
    "lxml==6.1.0",
    "netaddr==1.3.0",
    "playwright==1.59.0",
    "PyYAML==6.0.3",
    "python-dateutil==2.9.0.post0",
    "httpx==0.28.1",
    "retrying==1.4.2",
    "shodan==1.31.0",
    "slowapi==0.1.9",
    "ujson==5.12.1",
    "uvicorn==0.46.0",
    "uvloop==0.22.1",
]

subprocess.check_call([sys.executable, "-m", "pip", "install", "--no-cache-dir"] + deps)
