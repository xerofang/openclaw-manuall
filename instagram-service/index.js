import { promises as fs } from 'fs';
import path from 'path';
import axios from 'axios';
import cron from 'node-cron';

const QUEUE = process.env.APPROVAL_QUEUE_PATH || '/data/queue';
const MAX_POSTS = parseInt(process.env.MAX_POSTS_PER_DAY || '10');

let dailyCount = 0;
let lastReset = new Date().toDateString();
let lastHealth = Date.now();

// Health tracking
setInterval(async () => {
  await fs.writeFile('/tmp/health', String(lastHealth)).catch(() => {});
}, 10000);

// Post to Instagram via Graph API
async function postToInstagram(imageUrl, caption) {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  const accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

  if (!token || !accountId) {
    throw new Error('Instagram credentials not configured');
  }

  const baseUrl = 'https://graph.facebook.com/v18.0';

  // Create media container
  console.log('Creating media container...');
  const containerRes = await axios.post(`${baseUrl}/${accountId}/media`, {
    image_url: imageUrl,
    caption: caption,
    access_token: token
  });

  const containerId = containerRes.data.id;
  console.log(`Container created: ${containerId}`);

  // Wait for processing
  await new Promise(r => setTimeout(r, 5000));

  // Publish
  console.log('Publishing...');
  const publishRes = await axios.post(`${baseUrl}/${accountId}/media_publish`, {
    creation_id: containerId,
    access_token: token
  });

  console.log(`Published: ${publishRes.data.id}`);
  return publishRes.data.id;
}

// Process approved posts
async function processQueue() {
  lastHealth = Date.now();

  // Reset daily counter
  const today = new Date().toDateString();
  if (today !== lastReset) {
    dailyCount = 0;
    lastReset = today;
    console.log('Daily counter reset');
  }

  if (dailyCount >= MAX_POSTS) {
    console.log('Daily limit reached');
    return;
  }

  const processedDir = path.join(QUEUE, 'processed');

  try {
    await fs.mkdir(processedDir, { recursive: true });
    const files = (await fs.readdir(processedDir)).filter(f => f.endsWith('.json'));

    for (const file of files) {
      if (dailyCount >= MAX_POSTS) break;

      const filePath = path.join(processedDir, file);
      const item = JSON.parse(await fs.readFile(filePath, 'utf8'));

      // Skip if not approved or already posted
      if (item.status !== 'approved' || item.posted) continue;

      console.log(`Processing: ${item.id}`);

      try {
        if (item.imagePath) {
          await postToInstagram(item.imagePath, item.content || item.description);
          item.posted = true;
          item.postedAt = new Date().toISOString();
          dailyCount++;
          console.log(`✅ Posted: ${item.id}`);
        } else {
          console.log(`⚠️ No image for: ${item.id}`);
          item.postError = 'No image URL';
        }
      } catch (e) {
        console.error(`❌ Failed: ${item.id}`, e.message);
        item.postError = e.message;
      }

      await fs.writeFile(filePath, JSON.stringify(item, null, 2));
    }
  } catch (e) {
    console.error('Queue processing error:', e.message);
  }
}

// Run every 5 minutes
cron.schedule('*/5 * * * *', () => {
  console.log('Running scheduled queue check...');
  processQueue();
});

// Initial run
console.log('Instagram service started');
console.log(`Max posts per day: ${MAX_POSTS}`);
processQueue();
