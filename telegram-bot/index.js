import { Telegraf, Markup } from 'telegraf';
import { promises as fs } from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import axios from 'axios';

// Configuration
const bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);
const ADMIN_ID = parseInt(process.env.TELEGRAM_ADMIN_ID);
const QUEUE = process.env.APPROVAL_QUEUE_PATH || '/data/queue';

// Health tracking
let lastHealth = Date.now();
const updateHealth = () => { lastHealth = Date.now(); };
setInterval(async () => {
  await fs.writeFile('/tmp/health', String(lastHealth)).catch(() => {});
}, 10000);

// Auth middleware
bot.use((ctx, next) => {
  if (ctx.from?.id !== ADMIN_ID) {
    return ctx.reply('⛔ Unauthorized');
  }
  updateHealth();
  return next();
});

// Commands
bot.start((ctx) => ctx.reply(
  `🤖 *OpenClaw Bot*\n\n` +
  `Commands:\n` +
  `/research <topic> - Research a topic\n` +
  `/market <query> - Market analysis\n` +
  `/create <description> - Create Instagram post\n` +
  `/pending - View approval queue\n` +
  `/status - System status`,
  { parse_mode: 'Markdown' }
));

bot.command('status', async (ctx) => {
  const mem = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
  const up = Math.floor(process.uptime() / 60);
  await ctx.reply(
    `✅ *System Status*\n\n` +
    `Uptime: ${up} minutes\n` +
    `Memory: ${mem}MB\n` +
    `Claude API: ${process.env.ANTHROPIC_API_KEY ? '✅' : '❌'}\n` +
    `Freepik API: ${process.env.FREEPIK_API_KEY ? '✅' : '⚠️'}`,
    { parse_mode: 'Markdown' }
  );
});

bot.command('research', async (ctx) => {
  const topic = ctx.message.text.replace('/research', '').trim();
  if (!topic) return ctx.reply('Usage: /research <topic>');

  await ctx.reply(`🔍 Researching: *${topic}*...`, { parse_mode: 'Markdown' });

  try {
    const result = await callClaude(`Research this topic thoroughly and provide key insights: ${topic}`);
    await ctx.reply(`📊 *Research Results*\n\n${result.substring(0, 4000)}`, { parse_mode: 'Markdown' });
  } catch (e) {
    console.error('Research error:', e.message);
    await ctx.reply('❌ Research failed. Check API key.');
  }
});

bot.command('market', async (ctx) => {
  const query = ctx.message.text.replace('/market', '').trim();
  if (!query) return ctx.reply('Usage: /market <query>');

  await ctx.reply(`📈 Analyzing market: *${query}*...`, { parse_mode: 'Markdown' });

  try {
    const result = await callClaude(`Provide market analysis for: ${query}. Include trends, opportunities, and insights.`);
    await ctx.reply(`📊 *Market Analysis*\n\n${result.substring(0, 4000)}`, { parse_mode: 'Markdown' });
  } catch (e) {
    console.error('Market error:', e.message);
    await ctx.reply('❌ Analysis failed.');
  }
});

bot.command('create', async (ctx) => {
  const desc = ctx.message.text.replace('/create', '').trim();
  if (!desc) return ctx.reply('Usage: /create <description for Instagram post>');

  await ctx.reply(`🎨 Creating post: *${desc}*...`, { parse_mode: 'Markdown' });

  try {
    const content = await callClaude(
      `Create an engaging Instagram post caption for: ${desc}. ` +
      `Include relevant hashtags. Keep it under 2000 characters.`
    );

    const id = uuidv4().substring(0, 8);
    const item = {
      id,
      description: desc,
      content,
      status: 'pending',
      createdAt: new Date().toISOString(),
      createdBy: ctx.from.id
    };

    await fs.mkdir(path.join(QUEUE, 'pending'), { recursive: true });
    await fs.writeFile(
      path.join(QUEUE, 'pending', `${id}.json`),
      JSON.stringify(item, null, 2)
    );

    await ctx.reply(
      `✅ *Post Created*\n\n` +
      `ID: \`${id}\`\n\n` +
      `*Caption:*\n${content.substring(0, 800)}...\n\n` +
      `Use /pending to review and approve.`,
      { parse_mode: 'Markdown' }
    );
  } catch (e) {
    console.error('Create error:', e.message);
    await ctx.reply('❌ Creation failed.');
  }
});

bot.command('pending', async (ctx) => {
  try {
    const dir = path.join(QUEUE, 'pending');
    await fs.mkdir(dir, { recursive: true });

    const files = (await fs.readdir(dir)).filter(f => f.endsWith('.json'));

    if (files.length === 0) {
      return ctx.reply('✅ No pending items.');
    }

    for (const file of files.slice(0, 5)) {
      const data = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8'));
      await ctx.reply(
        `📋 *Pending: ${data.id}*\n\n` +
        `${data.content?.substring(0, 500) || data.description}...`,
        {
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback('✅ Approve', `approve:${data.id}`),
              Markup.button.callback('❌ Reject', `reject:${data.id}`)
            ]
          ])
        }
      );
    }

    if (files.length > 5) {
      await ctx.reply(`...and ${files.length - 5} more items.`);
    }
  } catch (e) {
    console.error('Pending error:', e.message);
    await ctx.reply('❌ Error loading queue.');
  }
});

// Button handlers
bot.action(/^approve:(.+)$/, async (ctx) => {
  const id = ctx.match[1];
  try {
    await moveItem(id, 'approved');
    await ctx.answerCbQuery('✅ Approved!');
    await ctx.editMessageText(`✅ *Approved:* \`${id}\``, { parse_mode: 'Markdown' });
  } catch (e) {
    await ctx.answerCbQuery('❌ Error');
  }
});

bot.action(/^reject:(.+)$/, async (ctx) => {
  const id = ctx.match[1];
  try {
    await moveItem(id, 'rejected');
    await ctx.answerCbQuery('❌ Rejected');
    await ctx.editMessageText(`❌ *Rejected:* \`${id}\``, { parse_mode: 'Markdown' });
  } catch (e) {
    await ctx.answerCbQuery('❌ Error');
  }
});

// Helper: Call Claude API
async function callClaude(prompt) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('No ANTHROPIC_API_KEY');

  const res = await axios.post(
    'https://api.anthropic.com/v1/messages',
    {
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1500,
      messages: [{ role: 'user', content: prompt }]
    },
    {
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01'
      }
    }
  );

  return res.data.content[0].text;
}

// Helper: Move item between queues
async function moveItem(id, status) {
  const src = path.join(QUEUE, 'pending', `${id}.json`);
  const dst = path.join(QUEUE, 'processed', `${id}.json`);

  const data = JSON.parse(await fs.readFile(src, 'utf8'));
  data.status = status;
  data.processedAt = new Date().toISOString();

  await fs.mkdir(path.join(QUEUE, 'processed'), { recursive: true });
  await fs.writeFile(dst, JSON.stringify(data, null, 2));
  await fs.unlink(src);
}

// Error handling
bot.catch((err) => console.error('Bot error:', err));

// Graceful shutdown
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

// Start
console.log('Starting Telegram bot...');
bot.launch().then(() => console.log('✅ Bot is running'));
