import time
from contextlib import contextmanager

from langgraph.config import get_stream_writer
from loguru import logger


# Shown in the UI while the node runs.
STARTED_MESSAGES = {
    "parse_resume": "Reading your resume…",
    "extract_job_page": "Reading job page…",
    "parse_job": "Parsing job description…",
    "match_resume": "Matching your resume to the job…",
    "tailor_resume": "Tailoring your resume…",
    "generate_cover_letter": "Writing cover letter…",
}


def _stream_writer():
    """LangGraph's writer; a no-op when not inside a graph run (e.g. a node called directly).

    Inside a run without stream_mode="custom", LangGraph already hands out a no-op writer.
    """
    try:
        return get_stream_writer()
    except RuntimeError:
        return lambda _event: None


@contextmanager
def trace_node(node: str):
    """
    Time a graph node and build its trace event.

    The node fills in event["message"] (and optionally "data" / "status")
    and returns {"trace": [event]}. Each event is also streamed live:
    a "started" event on entry (streamed only, never in the state), then
    the final event, or an "error" event before the exception is re-raised.
    """
    write = _stream_writer()
    write({
        "node": node,
        "status": "started",
        "message": STARTED_MESSAGES.get(node, "Working…"),
        "duration_ms": 0,
        "data": None,
    })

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
        write(dict(event))
        raise

    event["duration_ms"] = int((time.perf_counter() - start) * 1000)
    log = logger.warning if event["status"] == "retry" else logger.info
    log("[{}] {} ({} ms)", node, event["message"], event["duration_ms"])
    write(dict(event))
