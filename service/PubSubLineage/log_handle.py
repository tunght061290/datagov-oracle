import os
import logging
from datetime import datetime
from concurrent_log_handler import ConcurrentRotatingFileHandler
def make_logger(log_dir):
    os.makedirs(log_dir, exist_ok=True)
    date_str = datetime.now().strftime("%Y-%m-%d")
    log_filename = os.path.join(log_dir, f"app_{date_str}.log")

    # Create logger
    logger = logging.getLogger("app-log")
    logger.setLevel(logging.DEBUG)

    # Create handler with both size limit and backups
    handler = ConcurrentRotatingFileHandler(
        log_filename,
        maxBytes=1 * 1024 * 1024 * 1024,  # 1 GB
        backupCount=7,  # keep last 7 files
        use_gzip=True  # compress old logs (optional)
    )

    # Formatter
    formatter = logging.Formatter("%(asctime)s - %(levelname)s - %(message)s")
    handler.setFormatter(formatter)
    logger.addHandler(handler)
    return logger

class LogHandle:
    def __init__(self, log_dir):
        self.log_dir = log_dir
        self.logger = make_logger(log_dir)
    def info(self, msg):
        self.logger.info(msg)
    def error(self, msg):
        self.logger.error(msg)
    def warning(self, msg):
        self.logger.warning(msg)
    def exception(self, msg):
        self.logger.exception(msg)

