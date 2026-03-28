FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y \
    curl wget git build-essential python3 python3-pip \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js LTS
RUN NODE_MAJOR=$(curl -fsSL https://nodejs.org/dist/index.json \
    | python3 -c "import sys,json; d=json.load(sys.stdin); \
      print(next(v['version'].lstrip('v').split('.')[0] \
      for v in d if v.get('lts')))") \
    && curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - \
    && apt-get install -y nodejs

RUN npm install -g pm2
RUN npm install -g @anthropic-ai/claude-code

# Non-root user — required for Claude Code to run correctly
RUN useradd -m -s /bin/bash gybot

WORKDIR /opt/gybot

COPY package*.json ./
RUN npm install

COPY . .
RUN chown -R gybot:gybot /opt/gybot /home/gybot

# Copy .claude.json to gybot home directory — this is where Claude Code reads MCP config
COPY .claude.json /home/gybot/.claude.json

RUN chown -R gybot:gybot /opt/gybot /home/gybot

USER gybot

# Install uv + uvx via pip (faster than shell installer)
RUN pip3 install uv && \
    mkdir -p /home/gybot/.local/bin && \
    ln -sf $(which uvx) /home/gybot/.local/bin/uvx && \
    chown -R gybot:gybot /home/gybot/.local

ENV PATH="/home/gybot/.local/bin:${PATH}"

# Git identity for commits
RUN git config --global user.email "gybot@yourcompany.com" && \
    git config --global user.name "GyBot" && \
    git config --global credential.helper store

EXPOSE 3000
CMD ["pm2-runtime", "ecosystem.config.js"]