// ============================================================================
// SERVEUR BOT DISCORD (PRÉSENCE TEMPS RÉEL) POUR DBZ PHANTOM MARKET
// ============================================================================

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Client, GatewayIntentBits } = require('discord.js');

const app = express();
const PORT = process.env.PORT || 3000;
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = (process.env.GUILD_ID || '').trim();

app.use(cors());
app.use(express.json());

if (!DISCORD_TOKEN) {
    console.error("Erreur : variable d'environnement DISCORD_TOKEN manquante.");
    process.exit(1);
}

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildPresences
    ]
});

const presenceCache = new Map();

function normalizeStatus(rawStatus) {
    const s = String(rawStatus || '').toLowerCase();
    if (s === 'online' || s === 'idle' || s === 'dnd') return s;
    return 'offline';
}

function scanAllGuildsIntoCache() {
    for (const [, guild] of client.guilds.cache) {
        if (GUILD_ID && String(guild.id) !== GUILD_ID) continue;

        if (guild.members && guild.members.cache) {
            guild.members.cache.forEach((member, userId) => {
                const status = member.presence ? member.presence.status : 'offline';
                presenceCache.set(String(userId), normalizeStatus(status));
            });
        }

        if (guild.presences && guild.presences.cache) {
            guild.presences.cache.forEach((presence, userId) => {
                presenceCache.set(String(userId), normalizeStatus(presence && presence.status));
            });
        }
    }
}

async function fetchFreshGuildData() {
    for (const [, guild] of client.guilds.cache) {
        if (GUILD_ID && String(guild.id) !== GUILD_ID) continue;
        try {
            await guild.members.fetch({ withPresences: true });
        } catch (err) {
            // Fallback silencieux si Discord limite le fetch des membres
        }
    }
    scanAllGuildsIntoCache();
}

client.once('ready', async () => {
    console.log(`Bot connecté : ${client.user.tag}`);
    await fetchFreshGuildData();
    console.log(`Présences initialisées (${presenceCache.size} membres).`);
});

client.on('presenceUpdate', (oldPresence, newPresence) => {
    const target = newPresence || oldPresence;
    if (!target || !target.userId) return;
    if (GUILD_ID && target.guild && String(target.guild.id) !== GUILD_ID) return;

    const status = newPresence ? newPresence.status : 'offline';
    presenceCache.set(String(target.userId), normalizeStatus(status));
});

setInterval(() => {
    if (client.isReady()) {
        fetchFreshGuildData().catch(() => {});
    }
}, 15000);

app.get('/', (req, res) => {
    res.json({
        ok: true,
        botReady: client.isReady(),
        trackedUsers: presenceCache.size
    });
});

app.get('/presences', async (req, res) => {
    const rawIds = String(req.query.ids || '').trim();
    const requestedIds = rawIds
        ? rawIds.split(',').map(id => id.trim()).filter(Boolean)
        : Array.from(presenceCache.keys());

    for (const userId of requestedIds) {
        if (!presenceCache.has(userId)) {
            for (const [, guild] of client.guilds.cache) {
                if (GUILD_ID && String(guild.id) !== GUILD_ID) continue;
                try {
                    const member = await guild.members.fetch({ user: userId, withPresences: true });
                    if (member) {
                        const st = member.presence ? member.presence.status : 'offline';
                        presenceCache.set(userId, normalizeStatus(st));
                        break;
                    }
                } catch (_) {
                    // Membre absent de ce serveur
                }
            }
        }
    }

    const presences = {};
    for (const userId of requestedIds) {
        presences[userId] = presenceCache.get(userId) || 'offline';
    }

    res.json({ presences });
});

client.login(DISCORD_TOKEN).catch(err => {
    console.error("Erreur de connexion Discord :", err);
    process.exit(1);
});

app.listen(PORT, () => {
    console.log(`Serveur démarré sur le port ${PORT}`);
});