# ============================================================
# Logger — replaces Winston/config/logger.js
# ============================================================

import logging
import sys

# Create logger
logger = logging.getLogger("ai_business_os")
logger.setLevel(logging.DEBUG)

# Console handler with formatting
if not logger.handlers:
    handler = logging.StreamHandler()
    # handler.setLevel(logging.DEBUG)

    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)-7s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    handler.setFormatter(formatter)
    logger.addHandler(handler)

# Prevent duplicate logs
logger.propagate = False