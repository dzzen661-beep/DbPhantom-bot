// ============================================================================
// SERVEUR BOT DISCORD (PRÉSENCE TEMPS RÉEL) POUR DBZ PHANTOM MARKET
// Dépendances : npm install express discord.js cors dotenv
// ============================================================================

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Client, GatewayIntentBits } = require('discord.js');

const app = express();
const PORT = process.env.PORT || 3000;
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = process.env.GUILD_ID || '';

// Autorise ton site HTML (GitHub Pages, localhost, etc.) à appeler cette API
app.use(cors());
app.use(express.json());

if (!DISCORD_TOKEN) {
    console.error("Erreur : variable d'environnement DISCORD_TOKEN manquante.");
    process.exit(1);
}

// Initialisation du bot avec GuildPresences pour lire le statut en temps réel
// IMPORTANT : Active "Presence Intent" dans Discord Developer Portal > Bot !
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildPresences
    ]
});

// Cache en mémoire : { [userId]: 'online' | 'idle' | 'dnd' | 'offline' }
const presenceCache = new Map();

function extractStatusFromPresence(presence) {
    if (!presence || !presence.status) return 'offline';
    const s = String(presence.status).toLowerCase();
    if (s === 'online' || s === 'idle' || s === 'dnd') return s;
    return 'offline';
}

function refreshGuildPresences(guild) {
    if (!guild || !guild.presences || !guild.presences.cache) return;
    guild.presences.cache.forEach((presence, userId) => {
        presenceCache.set(String(userId), extractStatusFromPresence(presence));
    });
}

client.once('ready', async () => {
    console.log(`Bot Discord connecté en tant que ${client.user.tag}`);

    try {
        if (GUILD_ID) {
            const guild = await client.guilds.fetch(GUILD_ID);
            if (guild) {
                await guild.members.fetch({ withPresences: true });
                refreshGuildPresences(guild);
                console.log(`Présences chargées pour le serveur "${guild.name}" (${presenceCache.size} membres).`);
            }
        } else {
            for (const [, guild] of client.guilds.cache) {
                try {
                    await guild.members.fetch({ withPresences: true });
                    refreshGuildPresences(guild);
                } catch (err) {
                    console.warn(`Impossible de charger les membres du serveur ${guild.id} :`, err.message);
                }
            }
            console.log(`Présences initialisées sur ${client.guilds.cache.size} serveur(s).`);
        }
    } catch (err) {
        console.warn("Avertissement lors du chargement initial des présences :", err.message);
    }
});

// Écoute chaque changement de statut (en ligne, inactif, ne pas déranger, hors ligne)
client.on('presenceUpdate', (oldPresence, newPresence) => {
    const target = newPresence || oldPresence;
    if (!target || !target.userId) return;
    if (GUILD_ID && target.guild && String(target.guild.id) !== String(GUILD_ID)) return;

    const status = extractStatusFromPresence(newPresence);
    presenceCache.set(String(target.userId), status);
});

// Route de santé pour vérifier que le serveur tourne bien
app.get('/', (req, res) => {
    res.json({
        ok: true,
        service: 'DBZ Phantom Discord Presence API',
        botReady: client.isReady(),
        cachedUsers: presenceCache.size
    });
});

// Route interrogée par index.html : GET /presences?ids=123456,789012
app.get('/presences', (req, res) => {
    const rawIds = String(req.query.ids || '').trim();
    const requestedIds = rawIds
        ? rawIds.split(',').map(id => id.trim()).filter(Boolean)
        : Array.from(presenceCache.keys());

    const presences = {};
    for (const userId of requestedIds) {
        presences[userId] = presenceCache.get(userId) || 'offline';
    }

    res.json({ presences });
});

client.login(DISCORD_TOKEN).catch(err => {
    console.error("Échec de connexion du bot Discord :", err);
    process.exit(1);
});

app.listen(PORT, () => {
    console.log(`API Présence Discord en écoute sur le port ${PORT}`);
});