import time
from contextlib import contextmanager

from loguru import logger


@contextmanager
def trace_node(node: str):
    """
    Time a graph node and build its trace event.

    The node fills in event["message"] (and optionally "data" / "status")
    and returns {"trace": [event]}. If the node raises, the error is logged
    and re-raised; the graph stops, so that event never reaches the state.
    """
    event = {
        "node": node,
        "status": "done",
        "message": "",
        "duration_ms": 0,
        "data": None,
    }
    start = time.perf_counter()

    try:
        yield event
    except Exception as e:
        event["status"] = "error"
        event["message"] = str(e)
        event["duration_ms"] = int((time.perf_counter() - start) * 1000)
        logger.error("[{}] failed after {} ms: {}", node, event["duration_ms"], e)
        raise

    event["duration_ms"] = int((time.perf_counter() - start) * 1000)
    log = logger.warning if event["status"] == "retry" else logger.info
    log("[{}] {} ({} ms)", node, event["message"], event["duration_ms"])
