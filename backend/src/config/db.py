# ============================================================
# Database pool — SYNC psycopg wrapped in threads
# Bypasses Windows ProactorEventLoop issue entirely
# ============================================================
import os
import asyncio
from psycopg_pool import ConnectionPool
from psycopg.rows import dict_row
from src.config.logger import logger

_pool: ConnectionPool | None = None


# async def create_pool():
#     """Create the SYNC connection pool at startup (runs in thread)."""
#     global _pool
#     database_url = os.getenv("DATABASE_URL")
#     if not database_url:
#         logger.error("❌ DATABASE_URL not set in .env")
#         raise RuntimeError("DATABASE_URL not set in .env")

#     logger.info("Connecting to database...")

#     def _create():
#         pool = ConnectionPool(
#             conninfo=database_url,
#             min_size=2,
#             max_size=10,
#             kwargs={"row_factory": dict_row},
#             open=True,
#         )
#         return pool

#     try:
#         _pool = await asyncio.to_thread(_create)
#         logger.info("✅ PostgreSQL pool created (sync psycopg, thread-wrapped)")
#     except Exception as e:
#         logger.error(f"❌ Database connection failed: {e}")
#         _pool = None
#         raise
async def create_pool():
    """Create the async connection pool at startup."""
    global _pool

    if _pool is not None:
        logger.info("PostgreSQL pool already initialized")
        return

    database_url = os.getenv("DATABASE_URL")

    if not database_url:
        logger.error("❌ DATABASE_URL not set in .env")
        raise RuntimeError("DATABASE_URL not set in .env")

    logger.info("Connecting to database...")

    try:
        _pool = ConnectionPool(
            conninfo=database_url,
            min_size=2,
            max_size=10,
            open=False,
            kwargs={"row_factory": dict_row},
        )

        _pool.open(wait=True)

        logger.info("✅ PostgreSQL pool created (psycopg3)")

    except Exception as e:
        logger.error(f"❌ Database connection failed: {e}")
        _pool = None
        raise

async def close_pool():
    """Close pool on shutdown."""
    global _pool
    if _pool:
        await asyncio.to_thread(_pool.close)
        _pool = None
        logger.info("PostgreSQL pool closed")


def get_pool() -> ConnectionPool:
    if _pool is None:
        raise RuntimeError("Database pool not initialized")
    return _pool


def _run_query(query: str, args: tuple, fetch: str):
    """Runs in a worker thread — fully synchronous."""
    pool = get_pool()
    converted = _convert_params(query)
    with pool.connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(converted, args if args else None)
            if fetch == "one":
                return cur.fetchone()
            elif fetch == "all":
                return cur.fetchall()
            else:
                conn.commit()
                return None


async def fetch_one(query: str, *args):
    """Fetch a single row. Returns dict or None."""
    return await asyncio.to_thread(_run_query, query, args, "one")


async def fetch_all(query: str, *args):
    """Fetch multiple rows. Returns list of dicts."""
    result = await asyncio.to_thread(_run_query, query, args, "all")
    return result or []


async def execute(query: str, *args):
    """Execute a write query."""
    await asyncio.to_thread(_run_query, query, args, "none")


def _convert_params(query: str) -> str:
    """Convert $1, $2 style params to %s for psycopg3."""
    import re
    params_found = set(re.findall(r'\$(\d+)', query))
    if not params_found:
        return query
    result = query
    for n in sorted(params_found, key=int, reverse=True):
        result = result.replace(f'${n}', '%s')
    return result