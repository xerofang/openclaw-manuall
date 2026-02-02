import express from 'express';
import { promises as fs } from 'fs';
import path from 'path';

const app = express();
const PORT = process.env.PORT || 3000;
const AUTH_TOKEN = process.env.DASHBOARD_AUTH_TOKEN;
const QUEUE = process.env.APPROVAL_QUEUE_PATH || '/data/queue';

// Auth middleware
const auth = (req, res, next) => {
  if (!AUTH_TOKEN) return next();
  const token = req.headers.authorization?.replace('Bearer ', '') || req.query.token;
  if (token !== AUTH_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
};

// Health check (no auth)
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Apply auth to other routes
app.use(auth);

// Dashboard HTML
app.get('/', (req, res) => {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>OpenClaw Dashboard</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      color: #eee;
      min-height: 100vh;
      padding: 20px;
    }
    .container { max-width: 1000px; margin: 0 auto; }
    h1 { color: #00d4ff; margin-bottom: 30px; font-size: 28px; }
    .card {
      background: rgba(255,255,255,0.05);
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 20px;
      backdrop-filter: blur(10px);
      border: 1px solid rgba(255,255,255,0.1);
    }
    .card h2 {
      color: #888;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 16px;
    }
    .stats {
      display: flex;
      gap: 40px;
      flex-wrap: wrap;
    }
    .stat-value {
      font-size: 48px;
      font-weight: 700;
      color: #00d4ff;
    }
    .stat-label { color: #888; font-size: 14px; }
    .item {
      background: rgba(255,255,255,0.03);
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 12px;
      border-left: 4px solid #00d4ff;
    }
    .item.approved { border-left-color: #00ff88; }
    .item.rejected { border-left-color: #ff4444; }
    .item-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    .item-id { font-family: monospace; color: #00d4ff; }
    .badge {
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
    }
    .badge.pending { background: #ff9800; color: #000; }
    .badge.approved { background: #00ff88; color: #000; }
    .badge.rejected { background: #ff4444; color: #fff; }
    .item-content { color: #aaa; font-size: 14px; line-height: 1.5; }
    .refresh-btn {
      background: #00d4ff;
      color: #000;
      border: none;
      padding: 10px 24px;
      border-radius: 8px;
      cursor: pointer;
      font-weight: 600;
      margin-bottom: 20px;
    }
    .refresh-btn:hover { background: #00b8e6; }
    .empty { color: #666; text-align: center; padding: 40px; }
  </style>
</head>
<body>
  <div class="container">
    <h1>🤖 OpenClaw Dashboard</h1>

    <div class="card">
      <h2>Statistics</h2>
      <div class="stats" id="stats">
        <div>
          <div class="stat-value" id="pending">-</div>
          <div class="stat-label">Pending</div>
        </div>
        <div>
          <div class="stat-value" id="approved">-</div>
          <div class="stat-label">Approved</div>
        </div>
        <div>
          <div class="stat-value" id="rejected">-</div>
          <div class="stat-label">Rejected</div>
        </div>
      </div>
    </div>

    <div class="card">
      <h2>Approval Queue</h2>
      <button class="refresh-btn" onclick="loadData()">↻ Refresh</button>
      <div id="queue"></div>
    </div>
  </div>

  <script>
    const token = new URLSearchParams(location.search).get('token') || '';

    async function loadData() {
      try {
        // Load stats
        const statsRes = await fetch('/api/stats?token=' + token);
        const stats = await statsRes.json();
        document.getElementById('pending').textContent = stats.pending;
        document.getElementById('approved').textContent = stats.approved;
        document.getElementById('rejected').textContent = stats.rejected;

        // Load queue
        const queueRes = await fetch('/api/queue?token=' + token);
        const items = await queueRes.json();

        const queueEl = document.getElementById('queue');
        if (items.length === 0) {
          queueEl.innerHTML = '<div class="empty">No items in queue</div>';
          return;
        }

        queueEl.innerHTML = items.map(item => \`
          <div class="item \${item.status}">
            <div class="item-header">
              <span class="item-id">\${item.id}</span>
              <span class="badge \${item.status}">\${item.status}</span>
            </div>
            <div class="item-content">
              <strong>\${item.description || 'No description'}</strong><br>
              \${item.content ? item.content.substring(0, 200) + '...' : ''}<br>
              <small style="color:#666">Created: \${new Date(item.createdAt).toLocaleString()}</small>
            </div>
          </div>
        \`).join('');
      } catch (e) {
        console.error('Error:', e);
      }
    }

    loadData();
    setInterval(loadData, 30000);
  </script>
</body>
</html>`;
  res.send(html);
});

// API: Get stats
app.get('/api/stats', async (req, res) => {
  let pending = 0, approved = 0, rejected = 0;

  try {
    const pendingDir = path.join(QUEUE, 'pending');
    const files = await fs.readdir(pendingDir).catch(() => []);
    pending = files.filter(f => f.endsWith('.json')).length;
  } catch {}

  try {
    const processedDir = path.join(QUEUE, 'processed');
    const files = await fs.readdir(processedDir).catch(() => []);
    for (const file of files.filter(f => f.endsWith('.json'))) {
      const data = JSON.parse(await fs.readFile(path.join(processedDir, file), 'utf8'));
      if (data.status === 'approved') approved++;
      if (data.status === 'rejected') rejected++;
    }
  } catch {}

  res.json({ pending, approved, rejected });
});

// API: Get queue items
app.get('/api/queue', async (req, res) => {
  const items = [];

  for (const dir of ['pending', 'processed']) {
    try {
      const dirPath = path.join(QUEUE, dir);
      const files = await fs.readdir(dirPath).catch(() => []);
      for (const file of files.filter(f => f.endsWith('.json'))) {
        const data = JSON.parse(await fs.readFile(path.join(dirPath, file), 'utf8'));
        items.push(data);
      }
    } catch {}
  }

  // Sort by date, newest first
  items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json(items.slice(0, 50));
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(\`Dashboard running on port \${PORT}\`);
});
