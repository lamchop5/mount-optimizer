#!/usr/bin/env python3
"""
Example Discord.py Bot entrypoint that loads MountOptimizerCog.

Setup:
    pip install -r requirements.txt
    export DISCORD_BOT_TOKEN="your-bot-token"
    cp inventory.example.json inventory.json
    python3 discord_bot.py
"""

from __future__ import annotations

import os
from pathlib import Path

import discord
from discord.ext import commands

BASE_DIR = Path(__file__).resolve().parent


def load_dotenv_file(dotenv_path: Path) -> None:
    if not dotenv_path.is_file():
        return
    for line in dotenv_path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


class MountOptimizerBot(commands.Bot):
    def __init__(self) -> None:
        super().__init__(command_prefix="!", intents=discord.Intents.default())

    async def setup_hook(self) -> None:
        await self.load_extension("mount_optimizer_cog")
        guild_id = os.environ.get("DISCORD_GUILD_ID", "").strip()
        if guild_id.isdigit():
            guild = discord.Object(id=int(guild_id))
            self.tree.copy_global_to(guild=guild)
            await self.tree.sync(guild=guild)
        else:
            await self.tree.sync()


bot = MountOptimizerBot()


@bot.event
async def on_ready() -> None:
    if bot.user:
        print(f"Logged in as {bot.user} (ID: {bot.user.id})")


def main() -> None:
    load_dotenv_file(BASE_DIR / ".env")
    token = os.environ.get("DISCORD_BOT_TOKEN", "").strip()
    if not token:
        raise SystemExit(
            "Missing DISCORD_BOT_TOKEN. Set it in your environment or .env before starting discord_bot.py."
        )
    bot.run(token)


if __name__ == "__main__":
    main()
