"status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "practice_puzzles": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("created_at", ASCENDING)], name="ttl_created", expireAfterSeconds=60 * 60 * 24 * 30),
    ],