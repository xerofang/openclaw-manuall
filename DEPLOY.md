# OpenClaw - Coolify Manual Deployment Guide

## Quick Start

### Step 1: Upload Files to Your Server

Upload the entire `openclaw-coolify-manual` folder to your VPS:

```bash
scp -r openclaw-coolify-manual/ root@your-vps:/opt/openclaw/
```

Or use Git:
```bash
# On your VPS
cd /opt
git clone https://github.com/yourusername/openclaw-coolify-manual.git openclaw
```

### Step 2: Deploy in Coolify

1. Open Coolify dashboard (http://your-vps:8000)
2. Click **+ New** → **Application**
3. Select **Docker Compose**
4. Choose **File System** as source
5. Enter path: `/opt/openclaw`
6. Coolify will detect `docker-compose.yml`

### Step 3: Configure Environment Variables

In Coolify, go to **Environment Variables** and add:

| Variable | Required | Description |
|----------|----------|-------------|
| `TELEGRAM_BOT_TOKEN` | ✅ | From @BotFather |
| `TELEGRAM_ADMIN_ID` | ✅ | Your Telegram user ID |
| `ANTHROPIC_API_KEY` | ✅ | Claude API key |
| `INSTAGRAM_ACCESS_TOKEN` | Optional | For Instagram posting |
| `INSTAGRAM_BUSINESS_ACCOUNT_ID` | Optional | Instagram account ID |
| `FREEPIK_API_KEY` | Optional | For image generation |
| `DASHBOARD_AUTH_TOKEN` | Optional | Dashboard password |
| `MAX_POSTS_PER_DAY` | Optional | Default: 10 |

### Step 4: Deploy

Click **Deploy** and wait for all services to start.

---

## Getting API Keys

### Telegram Bot Token
1. Open Telegram, find @BotFather
2. Send `/newbot`
3. Follow prompts, copy the token

### Telegram Admin ID
1. Find @userinfobot on Telegram
2. Send any message
3. Copy your user ID number

### Claude API Key
1. Go to https://console.anthropic.com/
2. Create account or login
3. Go to API Keys → Create Key
4. Copy the key (starts with `sk-ant-`)

### Instagram (Optional)
See Facebook Developer docs for Graph API setup.

### Dashboard Auth Token
Generate a random token:
```bash
openssl rand -hex 32
```

---

## Telegram Bot Commands

| Command | Description |
|---------|-------------|
| `/start` | Show welcome message |
| `/research <topic>` | Research any topic using Claude |
| `/market <query>` | Get market analysis |
| `/create <description>` | Create Instagram post caption |
| `/pending` | View posts awaiting approval |
| `/status` | Check system status |

---

## Troubleshooting

### Bot not responding
- Check `TELEGRAM_BOT_TOKEN` is correct
- View logs in Coolify: Services → telegram-bot → Logs

### "Unauthorized" in bot
- Verify `TELEGRAM_ADMIN_ID` matches your Telegram user ID

### Research/Market commands fail
- Check `ANTHROPIC_API_KEY` is valid
- View logs for error details

### Dashboard shows 401
- Add `?token=YOUR_TOKEN` to URL
- Or set `DASHBOARD_AUTH_TOKEN` to empty string to disable auth

---

## File Structure

```
openclaw-coolify-manual/
├── docker-compose.yml      # Main orchestration
├── telegram-bot/
│   ├── Dockerfile
│   ├── package.json
│   ├── index.js            # Bot logic
│   └── healthcheck.js
├── instagram-service/
│   ├── Dockerfile
│   ├── package.json
│   ├── index.js            # Instagram posting
│   └── healthcheck.js
└── dashboard/
    ├── Dockerfile
    ├── package.json
    └── server.js           # Web dashboard
```
