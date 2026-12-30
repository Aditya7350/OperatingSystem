import asyncio
import os

from dotenv import load_dotenv

load_dotenv()
os.environ["DEMO_MODE"] = "true"
os.environ["AUTO_SEND"] = "false"

from src.config.db import create_pool, close_pool
from src.services.acquisition_service import upsert_demo_cycle


async def main():
    await create_pool()
    try:
        summary = await upsert_demo_cycle()
        print(
            "142 found -> 96 checked -> 64 sent -> "
            f"{summary['replied_positive']} replied -> {summary['booked']} booked"
        )
    finally:
        await close_pool()


if __name__ == "__main__":
    asyncio.run(main())
